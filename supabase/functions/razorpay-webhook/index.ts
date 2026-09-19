// razorpay-webhook — the backup capture path (verify-payment is primary).
//
// Verifies X-Razorpay-Signature with RAZORPAY_WEBHOOK_SECRET, then routes
// captured / failed / refunded events into the same idempotent RPCs. Event ids
// are recorded in payment_events so replays can never double-credit.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/http.ts'
import { verifyHmacSha256 } from '../_shared/razorpay.ts'

Deno.serve(async (req) => {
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

  const rawBody = await req.text()
  const signature = req.headers.get('x-razorpay-signature') ?? ''
  const signatureValid = await verifyHmacSha256(webhookSecret, rawBody, signature)
  if (!signatureValid) return json({ ok: false, error: 'Invalid signature' }, 401)

  let event: Record<string, unknown>
  try {
    event = JSON.parse(rawBody)
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }

  const eventType = typeof event.event === 'string' ? event.event : ''
  const entity = (
    (event.payload as Record<string, unknown> | undefined)?.payment as
      | Record<string, unknown>
      | undefined
  )?.entity as Record<string, unknown> | undefined

  const headerEventId = req.headers.get('x-razorpay-event-id') ?? ''
  const eventId =
    headerEventId ||
    `${eventType}:${typeof entity?.id === 'string' ? entity.id : 'unknown'}:${
      typeof event.created_at === 'string' || typeof event.created_at === 'number'
        ? event.created_at
        : ''
    }`

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  // Claim the event id first; a conflict means we've already handled it.
  const { error: claimError } = await service
    .from('payment_events')
    .insert({ id: eventId, event_type: eventType })
  if (claimError) {
    if (claimError.code === '23505') return json({ ok: true, duplicate: true })
    console.error('payment_events insert failed:', claimError.message)
    return json({ ok: false, error: 'Could not record event' }, 500)
  }

  try {
    if (eventType === 'payment.captured') {
      await handleCaptured(service, entity)
    } else if (eventType === 'payment.failed') {
      await handleFailed(service, entity)
    } else if (eventType === 'payment.refunded') {
      await handleRefunded(service, entity)
    }
    return json({ ok: true })
  } catch (error) {
    console.error(`webhook ${eventType} failed:`, (error as Error).message)
    // Release the claim so Razorpay's retry can process it.
    await service.from('payment_events').delete().eq('id', eventId)
    return json({ ok: false, error: 'Processing failed' }, 500)
  }
})

async function handleCaptured(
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
    .select('id, amount')
    .or(`razorpay_order_id.eq.${razorpayOrderId},razorpay_payment_id.eq.${razorpayPaymentId}`)
    .maybeSingle()
  if (!payment) {
    console.warn('webhook capture: no payment for order', razorpayOrderId)
    return
  }

  const { error } = await service.rpc('confirm_payment_capture', {
    p_payment_id: payment.id,
    p_razorpay_payment_id: razorpayPaymentId,
    p_razorpay_order_id: razorpayOrderId || null,
  })
  if (error) throw new Error(error.message)
}

async function handleFailed(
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

async function handleRefunded(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const razorpayPaymentId = typeof entity.id === 'string' ? entity.id : ''
  if (!razorpayPaymentId) return

  const { error } = await service.rpc('refund_payment', {
    p_razorpay_payment_id: razorpayPaymentId,
  })
  if (error) throw new Error(error.message)
}
