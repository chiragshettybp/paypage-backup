// razorpay-webhook — payment-gateway webhook events ONLY.
//
// There is no payout automation in PayPage: no payout webhooks are
// configured, and any payout.* event received is acknowledged without
// effect so a misconfigured dashboard can never move money.
//
// Verifies X-Razorpay-Signature with RAZORPAY_WEBHOOK_SECRET over the RAW
// body, then routes events into the same idempotent RPCs the verify flow
// uses. Event ids are claimed in payment_events (unique on id) so replays
// can never double-credit; the claim is released when handling fails so
// Razorpay's exponential-backoff retry can process it.
//
// Payment events (per https://razorpay.com/docs/webhooks/all):
//   order.paid, payment.authorized, payment.captured,
//   payment.failed, refund.created, refund.processed
//
// Notes on ordering: Razorpay does not guarantee delivery order
// (e.g. payment.captured may arrive before payment.authorized). Every
// handler below is order-independent because the RPCs are state-checked
// and idempotent.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, json, serve } from '../_shared/http.ts'
import { gatewayFeeInr, verifyHmacSha256 } from '../_shared/razorpay.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? ''
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'Server misconfigured' }, 500)
  if (!webhookSecret) {
    console.error('RAZORPAY_WEBHOOK_SECRET is not set')
    return json({ ok: false, error: 'Webhook not configured' }, 500)
  }

  // Raw body: never parse or re-serialize before verifying (per docs).
  const rawBody = await req.text()
  const signature = req.headers.get('x-razorpay-signature') ?? ''
  const signatureValid = await verifyHmacSha256(webhookSecret, rawBody, signature)
  if (!signatureValid) {
    // Structured security signal with correlation time — no secret, token, or raw payload is logged.
    console.warn(JSON.stringify({ evt: 'razorpay.webhook.invalid_signature', at: new Date().toISOString() }))
    return json({ ok: false, error: 'Invalid signature' }, 401)
  }

  let event: Record<string, unknown>
  try {
    event = JSON.parse(rawBody)
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }

  const eventType = typeof event.event === 'string' ? event.event : ''
  const payload = (event.payload as Record<string, unknown> | undefined) ?? {}

  // Duplicate protection per docs: x-razorpay-event-id is unique per event.
  const headerEventId = req.headers.get('x-razorpay-event-id') ?? ''
  const entityId =
    typeof payload.payment?.entity?.id === 'string'
      ? payload.payment.entity.id
      : typeof payload.order?.entity?.id === 'string'
        ? payload.order.entity.id
        : typeof payload.refund?.entity?.id === 'string'
          ? payload.refund.entity.id
          : 'unknown'
  const eventId =
    headerEventId ||
    `${eventType}:${entityId}:${
      typeof event.created_at === 'string' || typeof event.created_at === 'number' ? event.created_at : ''
    }`

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  // Claim the event id first; a conflict means we've already handled it.
  const { error: claimError } = await service.from('payment_events').insert({ id: eventId, event_type: eventType })
  if (claimError) {
    if (claimError.code === '23505') return json({ ok: true, duplicate: true })
    console.error('payment_events insert failed:', claimError.message)
    return json({ ok: false, error: 'Could not record event' }, 500)
  }

  try {
    if (eventType === 'order.paid') {
      await handleOrderPaid(service, payload.order?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payment.authorized') {
      await handlePaymentAuthorized(service, payload.payment?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payment.captured') {
      await handlePaymentCaptured(service, payload.payment?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payment.failed') {
      await handlePaymentFailed(service, payload.payment?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'refund.created') {
      // Non-terminal: the refund exists but money has not moved yet.
      // Logged via the event claim; the terminal refund.processed applies it.
      console.log('webhook refund.created: awaiting refund.processed')
    } else if (eventType === 'refund.processed') {
      await handleRefundProcessed(service, payload.refund?.entity as Record<string, unknown> | undefined)
    } else if (eventType.startsWith('payout')) {
      // Payout automation was removed. Never act on these; acknowledge so a
      // stale dashboard configuration cannot error-loop or disable delivery.
      console.warn(`webhook ${eventType}: payout automation disabled, acknowledged without effect`)
    } else {
      // Unknown future events must still ack 200 (docs: non-2xx triggers
      // retries for 24h and can disable the webhook).
      console.log(`webhook ${eventType || '(missing type)'}: no handler, acknowledged`)
    }
    return json({ ok: true })
  } catch (error) {
    console.error(`webhook ${eventType} failed:`, (error as Error).message)
    // Release the claim so Razorpay's retry can process it.
    await service.from('payment_events').delete().eq('id', eventId)
    return json({ ok: false, error: 'Processing failed' }, 500)
  }
})

// --- Handlers (all order-independent; RPCs are state-checked + idempotent) ---

async function handleOrderPaid(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const razorpayOrderId = typeof entity.id === 'string' ? entity.id : ''
  if (!razorpayOrderId) return

  const { data: payment } = await service
    .from('payments')
    .select('id')
    .eq('razorpay_order_id', razorpayOrderId)
    .maybeSingle()
  if (!payment) {
    console.warn('webhook order.paid: no payment for order', razorpayOrderId)
    return
  }

  // The payment id may not be known yet; the authorized/captured event (or the
  // verify flow) completes the capture. Mark pending so polling reflects it.
  // Only advance from created — never regress authorized back to pending.
  const { data: current } = await service.from('payments').select('status').eq('id', payment.id).maybeSingle()
  if (current && current.status === 'created') {
    await service.from('payments').update({ status: 'pending' }).eq('id', payment.id)
  }
}

async function handlePaymentAuthorized(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const razorpayOrderId = typeof entity.order_id === 'string' ? entity.order_id : ''
  const razorpayPaymentId = typeof entity.id === 'string' ? entity.id : ''
  if (!razorpayOrderId && !razorpayPaymentId) return

  // Authorized but not captured: record the gateway payment id and mark
  // authorized so the success page can poll. Never credits the ledger.
  const filter = razorpayOrderId
    ? `razorpay_order_id.eq.${razorpayOrderId}`
    : `razorpay_payment_id.eq.${razorpayPaymentId}`
  const { data: payment } = await service.from('payments').select('id, status').or(filter).maybeSingle()
  if (!payment) return
  if (payment.status === 'created' || payment.status === 'pending') {
    await service
      .from('payments')
      .update({ status: 'authorized', razorpay_payment_id: razorpayPaymentId || null })
      .eq('id', payment.id)
  } else if (razorpayPaymentId) {
    await service
      .from('payments')
      .update({ razorpay_payment_id: razorpayPaymentId })
      .eq('id', payment.id)
      .is('razorpay_payment_id', null)
  }
}

async function handlePaymentCaptured(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const razorpayOrderId = typeof entity.order_id === 'string' ? entity.order_id : ''
  const razorpayPaymentId = typeof entity.id === 'string' ? entity.id : ''
  const status = typeof entity.status === 'string' ? entity.status : ''
  if (status !== 'captured' && entity.captured !== true) return
  if (!razorpayPaymentId) return

  const { data: payment } = await service
    .from('payments')
    .select('id, amount, currency')
    .or(
      razorpayOrderId
        ? `razorpay_order_id.eq.${razorpayOrderId},razorpay_payment_id.eq.${razorpayPaymentId}`
        : `razorpay_payment_id.eq.${razorpayPaymentId}`,
    )
    .maybeSingle()
  if (!payment) {
    console.warn('webhook capture: no payment for order', razorpayOrderId)
    return
  }

  // Defense-in-depth amount + currency verification. The browser-driven
  // verify-payment flow already re-checks these against Razorpay, but the
  // webhook is the ONLY credit path when the buyer closes the tab before the
  // success page runs — so never credit a capture whose provider amount or
  // currency disagrees with the server-authoritative payment row. A fixed
  // Razorpay order makes a mismatch effectively impossible, so this branch is
  // a guard, not an expected path: on mismatch we alert and DO NOT credit.
  const expectedPaise = Math.round(Number(payment.amount) * 100)
  const gatewayAmount = typeof entity.amount === 'number' ? entity.amount : null
  const gatewayCurrency = typeof entity.currency === 'string' ? entity.currency : null
  if (
    (gatewayAmount !== null && gatewayAmount !== expectedPaise) ||
    (gatewayCurrency !== null && gatewayCurrency.toUpperCase() !== String(payment.currency).toUpperCase())
  ) {
    console.error(
      JSON.stringify({
        evt: 'razorpay.webhook.capture_amount_mismatch',
        payment: payment.id,
        gateway_amount: gatewayAmount,
        expected_amount: expectedPaise,
        at: new Date().toISOString(),
      }),
    )
    return
  }

  const { error } = await service.rpc('confirm_payment_capture', {
    p_payment_id: payment.id,
    p_razorpay_payment_id: razorpayPaymentId,
    p_razorpay_order_id: razorpayOrderId || null,
  })
  if (error) throw new Error(error.message)

  // Record the ACTUAL Razorpay gateway fee (fee + tax, paise) from the capture
  // event so profit reports can subtract real numbers. Set-if-null RPC: a
  // replay here never overwrites a fee recorded by the verify flow.
  const feeInr = gatewayFeeInr(
    typeof entity.fee === 'number' ? entity.fee : null,
    typeof entity.tax === 'number' ? entity.tax : null,
  )
  if (feeInr > 0) {
    const { error: feeError } = await service.rpc('record_payment_gateway_fee', {
      p_payment_id: payment.id,
      p_fee_inr: feeInr,
    })
    if (feeError) console.error('webhook capture: record_payment_gateway_fee failed:', feeError.message)
  }
}

async function handlePaymentFailed(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const razorpayOrderId = typeof entity.order_id === 'string' ? entity.order_id : ''
  const razorpayPaymentId = typeof entity.id === 'string' ? entity.id : ''
  if (!razorpayOrderId && !razorpayPaymentId) return

  const filter = razorpayOrderId
    ? `razorpay_order_id.eq.${razorpayOrderId}`
    : `razorpay_payment_id.eq.${razorpayPaymentId}`
  const { data: payment } = await service.from('payments').select('id').or(filter).maybeSingle()
  if (!payment) return

  const { error } = await service.rpc('fail_payment', {
    p_payment_id: payment.id,
    p_razorpay_payment_id: razorpayPaymentId || null,
  })
  if (error) throw new Error(error.message)
}

async function handleRefundProcessed(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  // refund.processed payload nests the payment id (entity.payment_id).
  const razorpayPaymentId =
    typeof entity.payment_id === 'string'
      ? entity.payment_id
      : typeof entity.id === 'string'
        ? entity.id
        : ''
  if (!razorpayPaymentId) return

  const { error } = await service.rpc('refund_payment', {
    p_razorpay_payment_id: razorpayPaymentId,
  })
  if (error) throw new Error(error.message)
}
