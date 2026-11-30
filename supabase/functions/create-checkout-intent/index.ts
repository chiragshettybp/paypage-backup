// create-checkout-intent — validate an offering, create the PayPage order/
// booking + payment rows and a Razorpay order.
//
// The client never sends the charge it expects to pay: totals are recomputed from
// the catalog row through the shared pricing resolver. For a `customer_decides`
// item the client may send the amount it wants to contribute (`amount`), which is
// only a request — the server re-validates it against the configured minimum.
//
// Idempotent per idempotency_key so a retried/double-tapped checkout reuses the
// same Razorpay order instead of charging twice. If the amount for that key no
// longer matches the current pricing, the intent is reported as changed so the
// client can discard it and start a fresh one.
//
// Request:  { type:'product'|'session', id, slotId?, amount?, buyerName, buyerEmail, idempotencyKey }
// Response: 200 { ok:true, data: CheckoutIntent }

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, clientKey, isRecord, isValidEmail, json, logError, logEvent, requestIdFor, serve } from '../_shared/http.ts'
import { razorpayRequest, type RazorpayOrder } from '../_shared/razorpay.ts'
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
  const keyId = Deno.env.get('RAZORPAY_KEY_ID') ?? ''
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? ''
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ ok: false, error: 'Server misconfigured' }, 500)
  }
  if (!keyId || !keySecret) {
    return json({ ok: false, error: 'Payments are not configured yet.' }, 500)
  }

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

  // Rate limit checkout creation (distributed, layered per-IP and per-account).
  const limited = await enforceRateLimit(
    service,
    'checkout_intent',
    `${clientKey(req)}|${buyerId ?? 'anon'}`,
    30,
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

  // An amount is only ever a customer REQUEST to contribute. It is validated
  // server-side below and ignored completely for fixed-price items.
  let requestedAmount: number | null = null
  if (body.amount !== undefined && body.amount !== null) {
    requestedAmount = parseClientAmount(body.amount)
    if (requestedAmount === null) {
      return json({ ok: false, error: 'That amount is not valid.' }, 400)
    }
  }

  const referenceType: 'order' | 'booking' = type === 'product' ? 'order' : 'booking'

  // Load + validate the offering from the DB (never trust client amounts).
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
    if (resolution.is_free) {
      return json(
        { ok: false, error: 'This item is free.', code: 'free_checkout_required', is_free: true },
        400,
      )
    }
    item = { title: product.title, price: resolution.amount }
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
    if (resolution.is_free) {
      return json(
        { ok: false, error: 'This session is free.', code: 'free_checkout_required', is_free: true },
        400,
      )
    }
    item = { title: session.title, price: resolution.amount }
  }

  const { data: creator } = await service
    .from('profiles')
    .select('id, role, is_suspended, storefront_visible')
    .eq('id', sellerId)
    .maybeSingle()
  if (!creator || creator.role !== 'creator' || creator.is_suspended || !creator.storefront_visible) {
    return json({ ok: false, error: 'This item is not available for purchase.' }, 403)
  }

  if (buyerId && buyerId === sellerId) {
    return json({ ok: false, error: 'You cannot purchase your own item.' }, 403)
  }

  if (!(item.price > 0)) {
    return json({ ok: false, error: 'This item is not available for purchase.' }, 400)
  }

  // Reuse an existing intent for the same key (retry / double submit).
  const { data: existing } = await service
    .from('payments')
    .select('*')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle()

  if (existing) {
    if (existing.status === 'captured') {
      const capturedItem = await loadItemSummary(service, referenceType, existing.reference_id)
      logEvent(rid, 'create-checkout-intent', 'intent_reuse_captured', { ref: existing.id, step: 'captured' })
      return json({
        ok: true,
        data: {
          payment_id: existing.id,
          order_id: referenceType === 'order' ? existing.reference_id : null,
          booking_id: referenceType === 'booking' ? existing.reference_id : null,
          razorpay_order_id: existing.razorpay_order_id,
          amount: toPaise(Number(existing.amount)),
          currency: existing.currency,
          item: capturedItem,
          reference_type: referenceType,
          reference_id: existing.reference_id,
          status: 'captured',
        },
      })
    }
    if (existing.status === 'failed') {
      return json({ ok: false, error: 'That payment attempt failed. Please try again.' }, 409)
    }
    // The amount changed after this intent was created (pricing edited, or the
    // customer picked a different contribution). The stale intent must not be
    // reused: report the correct amount so the client can start a fresh one.
    if (Number(existing.amount) !== item.price) {
      return json(
        {
          ok: false,
          error: 'The amount for this checkout changed. Please review and continue.',
          code: 'pricing_changed',
          amount: toPaise(item.price),
        },
        409,
      )
    }
    if (existing.razorpay_order_id) {
      const item2 = await loadItemSummary(service, referenceType, existing.reference_id)
      logEvent(rid, 'create-checkout-intent', 'intent_reused', { ref: existing.id, rzp_order: existing.razorpay_order_id })
      return json({
        ok: true,
        data: {
          payment_id: existing.id,
          order_id: referenceType === 'order' ? existing.reference_id : null,
          booking_id: referenceType === 'booking' ? existing.reference_id : null,
          razorpay_order_id: existing.razorpay_order_id,
          amount: toPaise(Number(existing.amount)),
          currency: existing.currency,
          item: item2,
          reference_type: referenceType,
          reference_id: existing.reference_id,
        },
      })
    }
  }

  // Create the pending order/booking first, then the payment that references it.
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
        gross_amount: item.price,
        status: 'pending',
      })
      .select('id')
      .single()
    if (error || !order) {
      logError(rid, 'create-checkout-intent', 'order_insert_failed', { error: error?.message })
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
        gross_amount: item.price,
        status: 'pending',
      })
      .select('id')
      .single()
    if (error || !booking) {
      logError(rid, 'create-checkout-intent', 'booking_insert_failed', { error: error?.message })
      return json({ ok: false, error: 'Could not start checkout. Please try again.' }, 500)
    }
    referenceId = booking.id
  }

  const { data: payment, error: paymentError } = await service
    .from('payments')
    .insert({
      reference_type: referenceType,
      reference_id: referenceId,
      seller_creator_id: sellerId,
      amount: item.price,
      currency: 'INR',
      status: 'created',
      idempotency_key: idempotencyKey,
    })
    .select('*')
    .single()

  if (paymentError || !payment) {
    logError(rid, 'create-checkout-intent', 'payment_insert_failed', { error: paymentError?.message, step: paymentError?.code === '23505' ? 'idempotent_race' : 'insert' })
    await rollbackReference(service, referenceType, referenceId)
    if (paymentError?.code === '23505') {
      const { data: raced } = await service
        .from('payments')
        .select('*')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()
      if (raced?.razorpay_order_id) {
        return json({
          ok: true,
          data: {
            payment_id: raced.id,
            order_id: referenceType === 'order' ? raced.reference_id : null,
            booking_id: referenceType === 'booking' ? raced.reference_id : null,
            razorpay_order_id: raced.razorpay_order_id,
            amount: toPaise(Number(raced.amount)),
            currency: raced.currency,
            item,
            reference_type: referenceType,
            reference_id: raced.reference_id,
          },
        })
      }
    }
    return json({ ok: false, error: 'Could not start checkout. Please try again.' }, 500)
  }

  const amountPaise = toPaise(item.price)
  let razorpayOrder: RazorpayOrder
  try {
    razorpayOrder = await razorpayRequest<RazorpayOrder>('/orders', {
      method: 'POST',
      keyId,
      keySecret,
      body: {
        amount: amountPaise,
        currency: 'INR',
        receipt: payment.id,
        notes: {
          paypage_payment_id: payment.id,
          reference_type: referenceType,
          reference_id: referenceId,
        },
      },
    })
  } catch (error) {
    logError(rid, 'create-checkout-intent', 'razorpay_order_failed', { ref: payment.id, error: (error as Error).message })
    await service.from('payments').update({ status: 'failed' }).eq('id', payment.id)
    await rollbackReference(service, referenceType, referenceId)
    return json({ ok: false, error: 'Could not reach the payment provider. Please try again.' }, 502)
  }

  const { error: linkError } = await service
    .from('payments')
    .update({ razorpay_order_id: razorpayOrder.id })
    .eq('id', payment.id)
  if (linkError) {
    logError(rid, 'create-checkout-intent', 'payment_order_link_failed', { ref: payment.id, error: linkError.message })
    return json({ ok: false, error: 'Could not start checkout. Please try again.' }, 500)
  }

  logEvent(rid, 'create-checkout-intent', 'intent_created', {
    ref: payment.id,
    rzp_order: razorpayOrder.id,
    step: referenceType,
    amount: amountPaise,
  })
  return json({
    ok: true,
    data: {
      payment_id: payment.id,
      order_id: referenceType === 'order' ? referenceId : null,
      booking_id: referenceType === 'booking' ? referenceId : null,
      razorpay_order_id: razorpayOrder.id,
      amount: amountPaise,
      currency: razorpayOrder.currency,
      item,
      reference_type: referenceType,
      reference_id: referenceId,
    },
  })
})

async function rollbackReference(
  service: ReturnType<typeof createClient>,
  referenceType: 'order' | 'booking',
  referenceId: string,
) {
  const table = referenceType === 'order' ? 'orders' : 'bookings'
  await service.from(table).update({ status: 'failed' }).eq('id', referenceId)
}

async function loadItemSummary(
  service: ReturnType<typeof createClient>,
  referenceType: 'order' | 'booking',
  referenceId: string,
): Promise<IntentItem> {
  if (referenceType === 'order') {
    const { data: order } = await service
      .from('orders')
      .select('product_id, gross_amount')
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
    return { title, price: Number(order?.gross_amount ?? 0) }
  }

  const { data: booking } = await service
    .from('bookings')
    .select('session_id, gross_amount')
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
  return { title, price: Number(booking?.gross_amount ?? 0) }
}
