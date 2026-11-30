// verify-payment — server-side confirmation of a Razorpay checkout.
//
// Two modes:
//   1. With razorpay_* fields: verify the checkout signature, re-fetch the
//      payment from Razorpay, then atomically confirm via RPC (fee snapshot,
//      slot lock, NET ledger credit, access record).
//   2. With only payment_id: return the current DB state (pending polling).
//
// The frontend must never render success from the Razorpay popup callback.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, isRecord, json, logError, logEvent, logWarn, requestIdFor, serve } from '../_shared/http.ts'
import { enforceRateLimit } from '../_shared/ratelimit.ts'
import { razorpayRequest, gatewayFeeInr, verifyHmacSha256, type RazorpayPayment } from '../_shared/razorpay.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface PaymentRow {
  id: string
  reference_type: 'order' | 'booking'
  reference_id: string
  amount: number
  currency: string
  status: string
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const rid = requestIdFor(req)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const keyId = Deno.env.get('RAZORPAY_KEY_ID') ?? ''
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? ''
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'Server misconfigured' }, 500)

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }
  if (!isRecord(body)) return json({ ok: false, error: 'Request body must be an object' }, 400)

  const paymentId = typeof body.payment_id === 'string' ? body.payment_id.trim() : ''
  const razorpayOrderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : ''
  const razorpayPaymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : ''
  const razorpaySignature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : ''

  if (!UUID_RE.test(paymentId)) return json({ ok: false, error: 'Invalid payment id' }, 400)

  // Bound verification attempts per payment id (unguessable). Generous enough
  // for legitimate status polling; stops per-payment brute/signature guessing.
  const limited = await enforceRateLimit(service, 'verify_payment', `payment:${paymentId}`, 120, 60)
  if (limited) return limited

  const { data: payment } = await service
    .from('payments')
    .select('*')
    .eq('id', paymentId)
    .maybeSingle<PaymentRow>()
  if (!payment) return json({ ok: false, error: 'Payment not found' }, 404)

  // Idempotent / polling: already in a terminal state.
  if (payment.status === 'captured' || payment.status === 'refunded' || payment.status === 'failed') {
    logEvent(rid, 'verify-payment', 'already_terminal', {
      ref: paymentId,
      step: payment.status,
      rzp_order: payment.razorpay_order_id ?? undefined,
      rzp_payment: payment.razorpay_payment_id ?? undefined,
    })
    return json({ ok: true, data: await buildState(service, payment) })
  }

  // Polling mode without checkout credentials.
  if (!razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
    return json({ ok: true, data: await buildState(service, payment) })
  }

  if (!keyId || !keySecret) return json({ ok: false, error: 'Payments are not configured yet.' }, 500)

  if (!payment.razorpay_order_id || payment.razorpay_order_id !== razorpayOrderId) {
    logWarn(rid, 'verify-payment', 'order_mismatch', { ref: paymentId, rzp_order: razorpayOrderId })
    return json({ ok: false, error: 'Payment does not match this order.' }, 400)
  }

  // 1. Checkout signature check (HMAC of order_id|payment_id with key secret).
  const signatureValid = await verifyHmacSha256(
    keySecret,
    `${razorpayOrderId}|${razorpayPaymentId}`,
    razorpaySignature,
  )
  if (!signatureValid) {
    logWarn(rid, 'verify-payment', 'signature_failed', { ref: paymentId, rzp_order: razorpayOrderId })
    return json({ ok: false, error: 'Payment signature could not be verified.' }, 400)
  }

  // 2. Re-fetch from Razorpay — server truth, never the popup.
  let gateway: RazorpayPayment
  try {
    gateway = await razorpayRequest<RazorpayPayment>(`/payments/${razorpayPaymentId}`, { keyId, keySecret })
  } catch (error) {
    logError(rid, 'verify-payment', 'razorpay_fetch_failed', {
      ref: paymentId,
      rzp_order: razorpayOrderId,
      error: (error as Error).message,
    })
    return json({ ok: false, error: 'Could not confirm the payment yet. Please retry.' }, 502)
  }

  if (gateway.order_id !== razorpayOrderId) {
    logWarn(rid, 'verify-payment', 'gateway_order_mismatch', { ref: paymentId, rzp_order: razorpayOrderId })
    return json({ ok: false, error: 'Payment does not match this order.' }, 400)
  }
  if (gateway.amount !== Math.round(Number(payment.amount) * 100) || gateway.currency !== payment.currency) {
    logWarn(rid, 'verify-payment', 'amount_mismatch', { ref: paymentId, rzp_payment: razorpayPaymentId })
    return json({ ok: false, error: 'Payment amount could not be verified.' }, 400)
  }

  if (gateway.status === 'authorized' && !gateway.captured) {
    try {
      gateway = await razorpayRequest<RazorpayPayment>(`/payments/${razorpayPaymentId}/capture`, {
        method: 'POST',
        keyId,
        keySecret,
        body: { amount: Math.round(Number(payment.amount) * 100), currency: payment.currency },
      })
    } catch (error) {
      logError(rid, 'verify-payment', 'razorpay_capture_failed', {
        ref: paymentId,
        rzp_payment: razorpayPaymentId,
        error: (error as Error).message,
      })
      return json({ ok: false, error: 'Could not capture the payment yet. Please retry.' }, 502)
    }
  }

  if (gateway.status === 'failed') {
    await service.rpc('fail_payment', { p_payment_id: paymentId, p_razorpay_payment_id: razorpayPaymentId })
    logEvent(rid, 'verify-payment', 'gateway_failed', { ref: paymentId, rzp_payment: razorpayPaymentId })
    const { data: refreshed } = await service.from('payments').select('*').eq('id', paymentId).maybeSingle<PaymentRow>()
    return json({ ok: true, data: await buildState(service, refreshed ?? payment) })
  }

  if (gateway.status !== 'captured' && !gateway.captured) {
    // Still pending/created — let the client keep polling.
    logEvent(rid, 'verify-payment', 'polling', { ref: paymentId, step: gateway.status })
    return json({ ok: true, data: await buildState(service, payment) })
  }

  const { data: result, error: rpcError } = await service.rpc('confirm_payment_capture', {
    p_payment_id: paymentId,
    p_razorpay_payment_id: razorpayPaymentId,
    p_razorpay_order_id: razorpayOrderId,
  })
  if (rpcError) {
    logError(rid, 'verify-payment', 'confirm_capture_failed', { ref: paymentId, error: rpcError.message })
    return json({ ok: false, error: 'Could not confirm the payment yet. Please retry.' }, 500)
  }

  // Record the ACTUAL Razorpay gateway fee (fee + tax, paise) returned by the
  // payment fetch/capture above. Set-if-null RPC keeps verify vs webhook racy
  // captures idempotent — the first recorded value wins.
  const feeInr = gatewayFeeInr(gateway.fee ?? null, gateway.tax ?? null)
  if (feeInr > 0) {
    const { error: feeError } = await service.rpc('record_payment_gateway_fee', {
      p_payment_id: paymentId,
      p_fee_inr: feeInr,
    })
    if (feeError) logError(rid, 'verify-payment', 'record_fee_failed', { ref: paymentId, error: feeError.message })
  }

  const { data: final } = await service.from('payments').select('*').eq('id', paymentId).maybeSingle<PaymentRow>()
  const state = await buildState(service, final ?? payment)
  if (isRecord(result) && result.slot_unavailable === true) {
    logEvent(rid, 'verify-payment', 'captured_slot_unavailable', { ref: paymentId, rzp_payment: razorpayPaymentId })
    return json({ ok: true, data: { ...state, slot_unavailable: true, status: 'captured' } })
  }
  logEvent(rid, 'verify-payment', 'captured', {
    ref: paymentId,
    rzp_order: razorpayOrderId,
    rzp_payment: razorpayPaymentId,
  })
  return json({ ok: true, data: state })
})

export async function buildState(service: ReturnType<typeof createClient>, payment: PaymentRow) {
  const base = {
    status: payment.status,
    payment_id: payment.id,
    order_id: payment.reference_type === 'order' ? payment.reference_id : null,
    booking_id: payment.reference_type === 'booking' ? payment.reference_id : null,
    reference_type: payment.reference_type,
    reference_id: payment.reference_id,
    amount: Number(payment.amount),
    currency: payment.currency,
    // A ₹0 purchase completes without any gateway, so the client renders a
    // "Free" receipt instead of a payment summary.
    is_free: Number(payment.amount) === 0,
    item_title: null as string | null,
    // C9/C2: buyer_email is PII and this endpoint is reachable with only the
    // (URL-borne) payment id. It is never returned here; an authenticated owner
    // re-reads it through get-delivery's authenticated mode instead.
    buyer_email: null as string | null,
    product_id: null as string | null,
    booking: null as { start_time?: string; end_time?: string } | null,
  }

  if (payment.reference_type === 'order') {
    const { data: order } = await service
      .from('orders')
      .select('id, product_id')
      .eq('id', payment.reference_id)
      .maybeSingle()
    base.product_id = order?.product_id ?? null
    if (order?.product_id) {
      const { data: product } = await service
        .from('products')
        .select('title')
        .eq('id', order.product_id)
        .maybeSingle()
      base.item_title = product?.title ?? null
    }
  } else {
    const { data: booking } = await service
      .from('bookings')
      .select('id, session_id, slot_id')
      .eq('id', payment.reference_id)
      .maybeSingle()
    if (booking?.session_id) {
      const { data: session } = await service
        .from('sessions')
        .select('title')
        .eq('id', booking.session_id)
        .maybeSingle()
      base.item_title = session?.title ?? null
    }
    if (booking?.slot_id) {
      const { data: slot } = await service
        .from('session_slots')
        .select('start_time, end_time')
        .eq('id', booking.slot_id)
        .maybeSingle()
      base.booking = slot ? { start_time: slot.start_time, end_time: slot.end_time } : null
    }
  }

  return base
}
