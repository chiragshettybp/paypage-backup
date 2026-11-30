// create-withdrawal — validates a creator withdrawal REQUEST and reserves the
// amount through the ledger. Manual admin approval only: there is no payout
// API, no automatic processing. An admin reviews the pending request in
// Withdrawal Management and completes it with a manual transaction reference.
//
// Request:  { amount, idempotencyKey }
// Response: 200 { ok: true, data: { withdrawal_id, status: 'pending', amount } }
//           4xx/5xx on validation failure
//
// The client must never move money directly; only this server-side function
// (via the atomic reservation RPC) can debit the ledger.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, isRecord, json, logError, logEvent, requestIdFor, serve } from '../_shared/http.ts'
import { enforceRateLimit } from '../_shared/ratelimit.ts'

interface PayoutDetails {
  account_holder_name: string
  account_number: string
  ifsc_code: string
}

function parsePayoutDetails(value: Record<string, unknown> | null | undefined): PayoutDetails | null {
  if (!value) return null
  const account_holder_name = typeof value.account_holder_name === 'string' ? value.account_holder_name.trim() : ''
  const account_number = typeof value.account_number === 'string' ? value.account_number.replace(/\D/g, '') : ''
  const ifsc_code = typeof value.ifsc_code === 'string' ? value.ifsc_code.trim().toUpperCase() : ''
  if (!account_holder_name || !account_number || !ifsc_code) return null
  return { account_holder_name, account_number, ifsc_code }
}

function validatePayoutDetails(details: PayoutDetails): string | null {
  if (details.account_holder_name.length < 2) return 'Account holder name must be at least 2 characters.'
  if (details.account_holder_name.length > 60) return 'Account holder name must be 60 characters or fewer.'
  if (!/^\d{9,18}$/.test(details.account_number)) return 'Enter a valid account number (9–18 digits).'
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(details.ifsc_code)) return 'Enter a valid IFSC code (e.g. HDFC0001234).'
  return null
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

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  // Caller must be authenticated (creator)
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ ok: false, error: 'Authentication required.' }, 401)

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  })
  const { data: { user } } = await caller.auth.getUser()
  if (!user) return json({ ok: false, error: 'Invalid session.' }, 401)

  // Verify email is confirmed (required for withdrawals)
  if (!user.email_confirmed_at) {
    return json({ ok: false, error: 'Please verify your email before requesting a withdrawal.' }, 403)
  }

  // Withdrawals are money-moving and rare: tight per-account throttle on top of
  // the JWT/email gates (blocks brute submission / duplicate-request spam).
  const limited = await enforceRateLimit(service, 'withdrawal_create', `user:${user.id}`, 5, 600)
  if (limited) return limited

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }
  if (!isRecord(body)) return json({ ok: false, error: 'Request body must be an object' }, 400)

  const amount = typeof body.amount === 'number' ? body.amount : 0
  const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 120) : ''

  if (amount <= 0) return json({ ok: false, error: 'Enter a valid amount.' }, 400)
  if (idempotencyKey.length < 8) return json({ ok: false, error: 'Missing idempotency key.' }, 400)

  // Fetch creator profile with payout details
  const { data: profile, error: profileError } = await service
    .from('profiles')
    .select('id, payout_details')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError || !profile) {
    return json({ ok: false, error: 'Could not load your profile.' }, 500)
  }

  const payoutDetails = parsePayoutDetails(profile.payout_details as Record<string, unknown> | null)
  if (!payoutDetails) {
    return json({ ok: false, error: 'Please add your payout bank details in Settings before withdrawing.' }, 400)
  }

  const validationError = validatePayoutDetails(payoutDetails)
  if (validationError) {
    return json({ ok: false, error: validationError }, 400)
  }

  // Atomically create the withdrawal request + ledger debit via RPC.
  // The RPC re-validates amount/minimum/balance server-side and is
  // idempotent per idempotency key (double-submit safe).
  const { data: rpcResult, error: rpcError } = await service.rpc('create_withdrawal_reservation', {
    p_creator_id: user.id,
    p_amount: amount,
    p_idempotency_key: idempotencyKey,
  })

  if (rpcError) {
    logError(rid, 'create-withdrawal', 'reservation_rpc_failed', { error: rpcError.message })
    return json({ ok: false, error: 'Could not create withdrawal. Please try again.' }, 500)
  }

  const result = rpcResult as { ok: boolean; error?: string; already_exists?: boolean; withdrawal_id?: string; available?: number; locked_clips?: number; minimum?: number }

  if (!result.ok) {
    if (result.error === 'insufficient_balance') {
      // Phase 9: the RPC reports spendable (ledger - locked clipping rewards)
      // plus the locked floor. When locked money exists the message must name
      // it and the two actions that release it, because "insufficient
      // balance" with money visibly in the account is inexplicable. Both
      // figures are relayed structurally too, so a client never recomputes.
      const available = typeof result.available === 'number' ? result.available : 0
      const lockedClips = typeof result.locked_clips === 'number' ? result.locked_clips : 0
      const message =
        lockedClips > 0
          ? `₹${lockedClips.toFixed(2)} of your balance is locked in clipping campaigns. Stop the campaign or ask the admin to close it to make that money available.`
          : `Insufficient balance. Available: ₹${available.toFixed(2)}.`
      return json({ ok: false, error: message, available, locked_clips: lockedClips }, 409)
    }
    if (result.error === 'below_minimum') {
      return json({ ok: false, error: `Minimum withdrawal amount is ₹${result.minimum?.toFixed(0) ?? '100'}.` }, 400)
    }
    if (result.error === 'whole_rupee') {
      return json({ ok: false, error: 'Amount must be in whole rupees (no decimals).' }, 400)
    }
    if (result.error === 'amount_positive') {
      return json({ ok: false, error: 'Amount must be greater than zero.' }, 400)
    }
    return json({ ok: false, error: result.error ?? 'Could not create withdrawal.' }, 400)
  }

  const withdrawalId = result.withdrawal_id!
  if (!withdrawalId) {
    return json({ ok: false, error: 'Withdrawal created but ID missing.' }, 500)
  }

  // If already exists (idempotent replay), return it without changes.
  if (result.already_exists) {
    logEvent(rid, 'create-withdrawal', 'reservation_replay', { ref: withdrawalId, step: 'already_exists' })
    return json({ ok: true, data: { withdrawal_id: withdrawalId, status: 'pending', amount, already_exists: true } })
  }

  // Snapshot the validated bank details onto the request for the admin audit
  // trail. A later Settings change never rewrites what was requested.
  const { error: snapshotError } = await service
    .from('withdrawals')
    .update({
      account_holder_name: payoutDetails.account_holder_name,
      account_number: payoutDetails.account_number,
      ifsc_code: payoutDetails.ifsc_code,
      updated_at: new Date().toISOString(),
    })
    .eq('id', withdrawalId)

  if (snapshotError) {
    logError(rid, 'create-withdrawal', 'payout_snapshot_failed', { ref: withdrawalId, error: snapshotError.message })
    // Non-fatal: the reservation and ledger debit already succeeded atomically.
  }

  logEvent(rid, 'create-withdrawal', 'withdrawal_requested', { ref: withdrawalId, amount })
  return json({
    ok: true,
    data: {
      withdrawal_id: withdrawalId,
      status: 'pending',
      amount,
    },
  })
})
