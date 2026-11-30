// complete-free-purchase — the ₹0 checkout path.
//
// Completes a free Digital Product or free 1:1 Session without touching any
// payment gateway. The browser cannot mark anything paid: this function
// re-resolves the price through the shared pricing resolver, requires the
// authoritative amount to be ₹0, writes the pending order/booking + payment, and
// then hands off to the `public.confirm_free_purchase` RPC, which performs the
// paid/confirmed transition, the atomic slot lock and the product-access grant.
//
// Guarantees:
//   * No Razorpay order is ever created and no Razorpay key is required.
//   * Idempotent per idempotency_key: a retry or double tap replays the original
//     result instead of allocating a second order, booking or access grant.
//   * A non-free item is rejected, so this can never be used to bypass payment.
//   * A free Session still goes through the same slot lock, so a slot can only
//     ever be taken once.
//
// Request:  { type:'product'|'session', id, slotId?, amount?, buyerName, buyerEmail, idempotencyKey }
// Response: 200 { ok:true, data: { ...CheckoutIntent, is_free:true, status:'captured' } }

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, clientKey, isRecord, isValidEmail, json, logError, logEvent, requestIdFor, serve } from '../_shared/http.ts'
import { enforceRateLimit } from '../_shared/ratelimit.ts'
import { verifyTurnstile } from '../_shared/turnstile.ts'
import {
  parseClientAmount,
  pricingErrorMessage,
  PRICING_COLUMNS,
  resolvePricingCharge,
  toPaise,
  type RawPricing,
} from '../_shared/pricing.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface IntentItem {
  title: string
  price: number
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const rid = requestIdFor(req)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ ok: false, error: 'Server misconfigured' }, 500)
  }

  // Deliberately no Razorpay keys: a free purchase must work on an instance
  // where payments have never been configured.
  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  // Optional caller identity — anonymous checkout is allowed.
  let buyerId: string | null = null
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (token) {
    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    })
    const { data } = await caller.auth.getUser()
    if (data?.user) buyerId = data.user.id
  }

  // The ₹0 path is anonymous and grants real access, so it gets the tightest
  // throttle: layered per-IP and per-account across instances.
  const limited = await enforceRateLimit(
    service,
    'free_purchase',
    `${clientKey(req)}|${buyerId ?? 'anon'}`,
    15,
    60,
  )
  if (limited) return limited

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }
  if (!isRecord(body)) return json({ ok: false, error: 'Request body must be an object' }, 400)

  // C11: verify the CAPTCHA only when the deployment has configured it.
  const captcha = await verifyTurnstile(
    typeof body.captcha_token === 'string' ? body.captcha_token : null,
    clientKey(req),
  )
  if (!captcha.ok) {
    return json(
      { ok: false, error: 'CAPTCHA verification failed. Please try again.', code: 'captcha_failed' },
      400,
    )
  }

  const type = body.type
  const id = typeof body.id === 'string' ? body.id.trim() : ''
  const slotId = typeof body.slotId === 'string' ? body.slotId.trim() : ''
  const buyerName = typeof body.buyerName === 'string' ? body.buyerName.trim().slice(0, 120) : ''
  const buyerEmail = typeof body.buyerEmail === 'string' ? body.buyerEmail.trim().toLowerCase() : ''
  const idempotencyKey =
    typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 120) : ''

  if (type !== 'product' && type !== 'session') {
    return json({ ok: false, error: 'type must be product or session' }, 400)
  }
  if (!UUID_RE.test(id)) return json({ ok: false, error: 'Invalid item id' }, 400)
  if (!buyerName) return json({ ok: false, error: 'Please enter your name.' }, 400)
  if (!isValidEmail(buyerEmail)) {
    return json({ ok: false, error: 'Please enter a valid email address.' }, 400)
  }
  if (idempotencyKey.length < 8) return json({ ok: false, error: 'Missing idempotency key' }, 400)

  // The customer's chosen contribution. Required (as ₹0) only when the item is
  // pay-what-you-like; for a fixed ₹0 item it is ignored.
  let requestedAmount: number | null = null
  if (body.amount !== undefined && body.amount !== null) {
    requestedAmount = parseClientAmount(body.amount)
    if (requestedAmount === null) {
      return json({ ok: false, error: 'That amount is not valid.' }, 400)
    }
  }

  const referenceType: 'order' | 'booking' = type === 'product' ? 'order' : 'booking'

  let sellerId: string
  let item: IntentItem

  if (type === 'product') {
    const { data: product } = await service
      .from('products')
      .select(`id, creator_id, title, status, ${PRICING_COLUMNS}`)
      .eq('id', id)
      .maybeSingle()
    if (!product || product.status !== 'published') {
      return json({ ok: false, error: 'This product is no longer available.' }, 404)
    }
    sellerId = product.creator_id
    const resolution = await resolvePricingCharge(service, product as unknown as RawPricing, requestedAmount, undefined, rid)
    if (!resolution.ok) {
      return json(
        {
          ok: false,
          error: pricingErrorMessage(resolution.error ?? 'invalid_pricing', resolution.minimum_amount),
          code: resolution.error,
        },
        resolution.error === 'pricing_unavailable' ? 500 : 400,
      )
    }
    if (!resolution.is_free) {
      return json({ ok: false, error: 'This item is not free.', code: 'not_free' }, 400)
    }
    item = { title: product.title, price: 0 }
  } else {
    const { data: session } = await service
      .from('sessions')
      .select(`id, creator_id, title, status, ${PRICING_COLUMNS}`)
      .eq('id', id)
      .maybeSingle()
    if (!session || session.status !== 'active') {
      return json({ ok: false, error: 'This session is no longer available.' }, 404)
    }
    if (!UUID_RE.test(slotId)) return json({ ok: false, error: 'Please choose a time slot.' }, 400)

    const { data: slot } = await service
      .from('session_slots')
      .select('id, session_id, status, start_time')
      .eq('id', slotId)
      .maybeSingle()
    if (!slot || slot.session_id !== session.id) {
      return json({ ok: false, error: 'That time slot is no longer available.' }, 404)
    }
    if (slot.status !== 'available') {
      return json({ ok: false, error: 'That time slot was just booked. Please choose another.' }, 409)
    }
    if (new Date(slot.start_time).getTime() <= Date.now()) {
      return json({ ok: false, error: 'That time slot has already passed.' }, 409)
    }

    sellerId = session.creator_id
    const resolution = await resolvePricingCharge(service, session as unknown as RawPricing, requestedAmount, undefined, rid)
    if (!resolution.ok) {
      return json(
        {
          ok: false,
          error: pricingErrorMessage(resolution.error ?? 'invalid_pricing', resolution.minimum_amount),
          code: resolution.error,
        },
        resolution.error === 'pricing_unavailable' ? 500 : 400,
      )
    }
    if (!resolution.is_free) {
      return json({ ok: false, error: 'This session is not free.', code: 'not_free' }, 400)
    }
    item = { title: session.title, price: 0 }
  }

  const { data: creator } = await service
    .from('profiles')
    .select('id, role, is_suspended, storefront_visible')
    .eq('id', sellerId)
    .maybeSingle()
  if (!creator || creator.role !== 'creator' || creator.is_suspended || !creator.storefront_visible) {
    return json({ ok: false, error: 'This item is not available.' }, 403)
  }
  if (buyerId && buyerId === sellerId) {
    return json({ ok: false, error: 'You cannot purchase your own item.' }, 403)
  }

  // Replay protection: the same idempotency key always resolves to the same
  // outcome, so a retry can never allocate a second order/booking/access grant.
  const { data: existing } = await service
    .from('payments')
    .select('*')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle()

  if (existing) {
    if (existing.status === 'captured') {
      return json({ ok: true, data: await replayResult(service, referenceType, existing) })
    }
    if (existing.status === 'failed') {
      return json({ ok: false, error: 'That attempt failed. Please try again.' }, 409)
    }
    // A half-created attempt (payment exists but was never completed) is rolled
    // forward rather than duplicated.
    const rolled = await service.rpc('confirm_free_purchase', { p_payment_id: existing.id })
    if (rolled.error) {
      logError(rid, 'complete-free-purchase', 'confirm_rollback_failed', { error: rolled.error.message })
      return json({ ok: false, error: 'Could not complete the purchase. Please retry.' }, 500)
    }
    const result = rolled.data as Record<string, unknown> | null
    if (!result || result.ok !== true) {
      const code = (result?.error as string) ?? 'unknown'
      if (code === 'slot_unavailable') {
        return json({ ok: false, error: 'That time slot was just booked. Please choose another.' }, 409)
      }
      return json({ ok: false, error: 'Could not complete the purchase. Please retry.' }, 409)
    }
    return json({ ok: true, data: await replayResult(service, referenceType, existing) })
  }

  let referenceId: string
  if (type === 'product') {
    const { data: order, error } = await service
      .from('orders')
      .insert({
        product_id: id,
        seller_creator_id: sellerId,
        buyer_creator_id: buyerId,
        buyer_name: buyerName,
        buyer_email: buyerEmail,
        gross_amount: 0,
        status: 'pending',
      })
      .select('id')
      .single()
    if (error || !order) {
      logError(rid, 'complete-free-purchase', 'order_insert_failed', { error: error?.message })
      return json({ ok: false, error: 'Could not start checkout. Please try again.' }, 500)
    }
    referenceId = order.id
  } else {
    const { data: booking, error } = await service
      .from('bookings')
      .insert({
        session_id: id,
        slot_id: slotId,
        seller_creator_id: sellerId,
        buyer_creator_id: buyerId,
        buyer_name: buyerName,
        buyer_email: buyerEmail,
        gross_amount: 0,
        status: 'pending',
      })
      .select('id')
      .single()
    if (error || !booking) {
      logError(rid, 'complete-free-purchase', 'booking_insert_failed', { error: error?.message })
      return json({ ok: false, error: 'Could not start checkout. Please try again.' }, 500)
    }
    referenceId = booking.id
  }

  // No razorpay_order_id: this payment never reaches a gateway.
  const { data: payment, error: paymentError } = await service
    .from('payments')
    .insert({
      reference_type: referenceType,
      reference_id: referenceId,
      seller_creator_id: sellerId,
      amount: 0,
      currency: 'INR',
      status: 'created',
      idempotency_key: idempotencyKey,
    })
    .select('id')
    .single()

  if (paymentError || !payment) {
    logError(rid, 'complete-free-purchase', 'payment_insert_failed', { error: paymentError?.message })
    await service
      .from(referenceType === 'order' ? 'orders' : 'bookings')
      .update({ status: 'failed' })
      .eq('id', referenceId)
    if (paymentError?.code === '23505') {
      const { data: raced } = await service
        .from('payments')
        .select('*')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()
      if (raced) {
        if (raced.status === 'captured') {
          return json({ ok: true, data: await replayResult(service, referenceType, raced) })
        }
        await service.rpc('confirm_free_purchase', { p_payment_id: raced.id })
        return json({ ok: true, data: await replayResult(service, referenceType, raced) })
      }
    }
    return json({ ok: false, error: 'Could not start checkout. Please try again.' }, 500)
  }

  const { data: result, error: rpcError } = await service.rpc('confirm_free_purchase', {
    p_payment_id: payment.id,
  })
  if (rpcError) {
    logError(rid, 'complete-free-purchase', 'confirm_free_purchase_failed', { error: rpcError.message })
    await failReference(service, referenceType, referenceId, payment.id)
    return json({ ok: false, error: 'Could not complete the purchase. Please retry.' }, 500)
  }

  const outcome = result as Record<string, unknown> | null
  if (!outcome || outcome.ok !== true) {
    const code = (outcome?.error as string) ?? 'unknown'
    logError(rid, 'complete-free-purchase', 'free_purchase_not_completed', { step: code })
    if (code === 'slot_unavailable') {
      return json(
        { ok: false, error: 'That time slot was just booked. Please choose another.', code },
        409,
      )
    }
    return json({ ok: false, error: 'Could not complete the purchase. Please retry.', code }, 409)
  }

  const { data: completed } = await service
    .from('payments')
    .select('*')
    .eq('id', payment.id)
    .maybeSingle()

  logEvent(rid, 'complete-free-purchase', 'free_purchase_completed', { ref: payment.id, step: referenceType })
  return json({
    ok: true,
    data: {
      ...(await intentPayload(service, referenceType, referenceId, item, completed ?? payment)),
      is_free: true,
      status: 'captured',
    },
  })
})

/** Same terminal shape a paid intent returns, so the checkout success page is shared. */
async function replayResult(
  service: ReturnType<typeof createClient>,
  referenceType: 'order' | 'booking',
  payment: { id: string; reference_id: string; currency: string },
) {
  const item = await loadItemSummary(service, referenceType, payment.reference_id)
  const payload = await intentPayload(service, referenceType, payment.reference_id, item, payment)
  return { ...payload, is_free: true, status: 'captured' }
}

async function intentPayload(
  service: ReturnType<typeof createClient>,
  referenceType: 'order' | 'booking',
  referenceId: string,
  item: IntentItem,
  payment: { id: string; currency: string },
) {
  return {
    payment_id: payment.id,
    order_id: referenceType === 'order' ? referenceId : null,
    booking_id: referenceType === 'booking' ? referenceId : null,
    razorpay_order_id: null,
    amount: toPaise(0),
    currency: payment.currency ?? 'INR',
    item,
    reference_type: referenceType,
    reference_id: referenceId,
  }
}

async function failReference(
  service: ReturnType<typeof createClient>,
  referenceType: 'order' | 'booking',
  referenceId: string,
  paymentId: string,
) {
  await service.from('payments').update({ status: 'failed' }).eq('id', paymentId)
  await service
    .from(referenceType === 'order' ? 'orders' : 'bookings')
    .update({ status: 'failed' })
    .eq('id', referenceId)
}

async function loadItemSummary(
  service: ReturnType<typeof createClient>,
  referenceType: 'order' | 'booking',
  referenceId: string,
): Promise<IntentItem> {
  if (referenceType === 'order') {
    const { data: order } = await service
      .from('orders')
      .select('product_id')
      .eq('id', referenceId)
      .maybeSingle()
    let title = 'Digital product'
    if (order?.product_id) {
      const { data: product } = await service
        .from('products')
        .select('title')
        .eq('id', order.product_id)
        .maybeSingle()
      if (product?.title) title = product.title
    }
    return { title, price: 0 }
  }

  const { data: booking } = await service
    .from('bookings')
    .select('session_id')
    .eq('id', referenceId)
    .maybeSingle()
  let title = '1:1 session'
  if (booking?.session_id) {
    const { data: session } = await service
      .from('sessions')
      .select('title')
      .eq('id', booking.session_id)
      .maybeSingle()
    if (session?.title) title = session.title
  }
  return { title, price: 0 }
}
