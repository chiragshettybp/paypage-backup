// get-delivery — returns a short-lived signed download URL for a captured
// product order, or the confirmed booking details for a session.
//
// Two access modes:
//   1. payment_id only — guarded by the (unguessable) payment id + captured
//      status, so the anonymous buyer's success page works without an account.
//   2. reference_type + reference_id with a Bearer token — the logged-in buyer
//      (or seller/admin) re-downloads from their Orders tab. Ownership is
//      verified server-side before any signed URL is issued.
//
// Public file URLs are never exposed.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, isRecord, json, serve, logError, requestIdFor } from '../_shared/http.ts'
import { enforceRateLimit } from '../_shared/ratelimit.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SIGNED_URL_TTL = 300

type Service = ReturnType<typeof createClient>

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const rid = requestIdFor(req)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ ok: false, error: 'Server misconfigured' }, 500)
  }

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }
  if (!isRecord(body)) return json({ ok: false, error: 'Request body must be an object' }, 400)

  const paymentId = typeof body.payment_id === 'string' ? body.payment_id.trim() : ''
  const referenceType = typeof body.reference_type === 'string' ? body.reference_type.trim() : ''
  const referenceId = typeof body.reference_id === 'string' ? body.reference_id.trim() : ''

  // --- Mode 2: authenticated ownership by reference -------------------------
  if (!paymentId) {
    if (referenceType !== 'order' && referenceType !== 'booking') {
      return json({ ok: false, error: 'Invalid reference type' }, 400)
    }
    if (!UUID_RE.test(referenceId)) return json({ ok: false, error: 'Invalid reference id' }, 400)

    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
    if (!token) return json({ ok: false, error: 'Sign in to view this download.' }, 401)

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    })
    const { data: userData } = await caller.auth.getUser()
    const user = userData?.user
    if (!user) return json({ ok: false, error: 'Sign in to view this download.' }, 401)

    const limited = await enforceRateLimit(service, 'delivery_auth', `user:${user.id}`, 60, 60)
    if (limited) return limited

    if (referenceType === 'order') {
      const { data: order } = await service
        .from('orders')
        .select('id, seller_creator_id, buyer_creator_id, status')
        .eq('id', referenceId)
        .maybeSingle()
      if (!order) return json({ ok: false, error: 'Order not found' }, 404)

      const owns = order.seller_creator_id === user.id || order.buyer_creator_id === user.id
      if (!owns && !(await isAdmin(service, user.id))) {
        return json({ ok: false, error: 'You do not have access to this order.' }, 403)
      }
      if (order.status !== 'paid') {
        return json({ ok: false, error: 'This order is not available for download.' }, 409)
      }
      return json({ ok: true, data: await orderDelivery(service, referenceId, true) })
    }

    const { data: booking } = await service
      .from('bookings')
      .select('id, seller_creator_id, buyer_creator_id, status')
      .eq('id', referenceId)
      .maybeSingle()
    if (!booking) return json({ ok: false, error: 'Booking not found' }, 404)

    const owns = booking.seller_creator_id === user.id || booking.buyer_creator_id === user.id
    if (!owns && !(await isAdmin(service, user.id))) {
      return json({ ok: false, error: 'You do not have access to this booking.' }, 403)
    }
    if (booking.status !== 'confirmed' && booking.status !== 'completed') {
      return json({ ok: false, error: 'This booking is no longer active.' }, 409)
    }
    return json({ ok: true, data: await bookingDelivery(service, referenceId, true) })
  }

  // --- Mode 1: unguessable payment id (anonymous success page) --------------
  if (!UUID_RE.test(paymentId)) return json({ ok: false, error: 'Invalid payment id' }, 400)

  const limited = await enforceRateLimit(service, 'delivery_anon', `payment:${paymentId}`, 60, 60)
  if (limited) return limited

  const { data: payment } = await service
    .from('payments')
    .select('id, reference_type, reference_id, status')
    .eq('id', paymentId)
    .maybeSingle()

  if (!payment) return json({ ok: false, error: 'Payment not found' }, 404)
  if (payment.status !== 'captured') {
    return json({ ok: false, error: 'This payment has not been confirmed yet.' }, 409)
  }

  // C9/C2: anonymous mode is keyed only by the payment id, so the PII field
  // (buyer_email) is withheld. An authenticated owner gets it via mode 2.
  if (payment.reference_type === 'order') {
    return json({ ok: true, data: await orderDelivery(service, payment.reference_id, false) })
  }
  return json({ ok: true, data: await bookingDelivery(service, payment.reference_id, false) })
})

async function isAdmin(service: Service, userId: string): Promise<boolean> {
  const { data } = await service.from('profiles').select('role').eq('id', userId).maybeSingle()
  return data?.role === 'admin'
}

async function orderDelivery(service: Service, orderId: string, includeBuyerEmail: boolean) {
  const { data: access } = await service
    .from('product_access')
    .select('product_id, buyer_email, file_path')
    .eq('order_id', orderId)
    .maybeSingle()

  const { data: order } = await service
    .from('orders')
    .select('product_id, buyer_email')
    .eq('id', orderId)
    .maybeSingle()

  const productId = access?.product_id ?? order?.product_id ?? null
  let title: string | null = null
  if (productId) {
    const { data: product } = await service
      .from('products')
      .select('title')
      .eq('id', productId)
      .maybeSingle()
    title = product?.title ?? null
  }

  const filePath = access?.file_path ?? null
  let downloadUrl: string | null = null
  let expiresAt: string | null = null
  let fileUnavailable = false

  if (filePath) {
    const { data: signed, error } = await service.storage
      .from('product-files')
      .createSignedUrl(filePath, SIGNED_URL_TTL)
    if (error || !signed?.signedUrl) {
      logError(rid, 'get-delivery', 'signed_url_failed', { error: error?.message })
      fileUnavailable = true
    } else {
      downloadUrl = signed.signedUrl
      expiresAt = new Date(Date.now() + SIGNED_URL_TTL * 1000).toISOString()
    }
  } else {
    fileUnavailable = true
  }

  return {
    type: 'order' as const,
    item_title: title,
    buyer_email: includeBuyerEmail ? (access?.buyer_email ?? order?.buyer_email ?? null) : null,
    download_url: downloadUrl,
    expires_at: expiresAt,
    file_unavailable: fileUnavailable,
  }
}

async function bookingDelivery(service: Service, bookingId: string, includeBuyerEmail: boolean) {
  const { data: booking } = await service
    .from('bookings')
    .select('id, session_id, slot_id, buyer_email, status')
    .eq('id', bookingId)
    .maybeSingle()

  let title: string | null = null
  let durationMinutes: number | null = null
  if (booking?.session_id) {
    const { data: session } = await service
      .from('sessions')
      .select('title, duration_minutes')
      .eq('id', booking.session_id)
      .maybeSingle()
    title = session?.title ?? null
    durationMinutes = session?.duration_minutes ?? null
  }

  let slot: { start_time: string; end_time: string } | null = null
  if (booking?.slot_id) {
    const { data: slotRow } = await service
      .from('session_slots')
      .select('start_time, end_time')
      .eq('id', booking.slot_id)
      .maybeSingle()
    slot = slotRow ?? null
  }

  return {
    type: 'booking' as const,
    item_title: title,
    buyer_email: includeBuyerEmail ? (booking?.buyer_email ?? null) : null,
    duration_minutes: durationMinutes,
    booking_status: booking?.status ?? null,
    booking: slot,
  }
}
