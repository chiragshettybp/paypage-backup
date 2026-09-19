// razorpay-webhook — handles both payment and payout webhook events.
//
// Verifies X-Razorpay-Signature with RAZORPAY_WEBHOOK_SECRET, then routes
// events into the same idempotent RPCs. Event ids are recorded in payment_events
// so replays can never double-credit.
//
// Payment events: payment.captured, payment.failed, payment.refunded
// Payout events (per https://razorpay.com/docs/webhooks/payouts):
//   payout.pending, payout.rejected, payout.queued, payout.initiated,
//   payout.processed, payout.updated, payout.reversed, payout.failed,
//   payout.downtime.started, payout.downtime.resolved
//
// IMPORTANT: Payout webhooks must be configured in the RazorpayX Dashboard
// (https://x.razorpay.com), NOT the main Razorpay Payment Gateway dashboard.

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
  const payload = (event.payload as Record<string, unknown> | undefined) ?? {}

  const headerEventId = req.headers.get('x-razorpay-event-id') ?? ''
  const entityId = typeof payload.payment?.entity?.id === 'string' ? payload.payment.entity.id :
                   typeof payload.payout?.entity?.id === 'string' ? payload.payout.entity.id : 'unknown'
  const eventId =
    headerEventId ||
    `${eventType}:${entityId}:${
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
    // Payment events
    if (eventType === 'payment.captured') {
      await handlePaymentCaptured(service, payload.payment?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payment.failed') {
      await handlePaymentFailed(service, payload.payment?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payment.refunded') {
      await handlePaymentRefunded(service, payload.payment?.entity as Record<string, unknown> | undefined)
    }
    // Payout events (per https://razorpay.com/docs/webhooks/payouts)
    else if (eventType === 'payout.pending') {
      await handlePayoutPending(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.rejected') {
      await handlePayoutRejected(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.queued') {
      await handlePayoutQueued(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.initiated') {
      await handlePayoutInitiated(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.processed') {
      await handlePayoutProcessed(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.updated') {
      await handlePayoutUpdated(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.reversed') {
      await handlePayoutReversed(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.failed') {
      await handlePayoutFailed(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.downtime.started') {
      await handlePayoutDowntimeStarted(service, payload.payout?.entity as Record<string, unknown> | undefined)
    } else if (eventType === 'payout.downtime.resolved') {
      await handlePayoutDowntimeResolved(service, payload.payout?.entity as Record<string, unknown> | undefined)
    }
    return json({ ok: true })
  } catch (error) {
    console.error(`webhook ${eventType} failed:`, (error as Error).message)
    // Release the claim so Razorpay's retry can process it.
    await service.from('payment_events').delete().eq('id', eventId)
    return json({ ok: false, error: 'Processing failed' }, 500)
  }
})

// --- Payment handlers ---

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

async function handlePaymentRefunded(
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

// --- Payout handlers (per https://razorpay.com/docs/webhooks/payouts) ---

async function handlePayoutPending(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'pending',
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutRejected(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  const failureReason = typeof entity.failure_reason === 'string' ? entity.failure_reason : 'Payout rejected by team.'
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'rejected',
    p_failure_reason: failureReason,
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutQueued(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'queued',
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutInitiated(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'initiated',
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutProcessed(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'processed',
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutUpdated(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'updated',
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutReversed(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  const failureReason = typeof entity.failure_reason === 'string' ? entity.failure_reason : 'Payout reversed by Razorpay.'
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'reversed',
    p_failure_reason: failureReason,
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutFailed(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  const failureReason = typeof entity.failure_reason === 'string' ? entity.failure_reason : 'Payout failed at Razorpay.'
  if (!payoutId) return

  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'failed',
    p_failure_reason: failureReason,
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutDowntimeStarted(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  if (!payoutId) return

  // Informational: bank downtime started. We store status_details for audit.
  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'downtime_started',
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}

async function handlePayoutDowntimeResolved(
  service: ReturnType<typeof createClient>,
  entity: Record<string, unknown> | undefined,
) {
  if (!entity) return
  const payoutId = typeof entity.id === 'string' ? entity.id : ''
  const statusDetails = (entity.status_details as Record<string, unknown> | undefined) ?? null
  if (!payoutId) return

  // Informational: bank downtime resolved
  const { error } = await service.rpc('handle_payout_event', {
    p_razorpay_payout_id: payoutId,
    p_status: 'downtime_resolved',
    p_status_details: statusDetails,
  })
  if (error) throw new Error(error.message)
}