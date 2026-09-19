// create-withdrawal — validates available balance, creates withdrawal with
// ledger reservation (NET debit), and initiates Razorpay payout.
//
// Request:  { amount, idempotencyKey }
// Response: 200 { ok: true, data: { withdrawal_id, status, amount } }
//           4xx/5xx on validation or payout failure
//
// The client must never trigger payouts directly; only this server-side
// function can create a Razorpay payout using the creator's stored payout
// details (account holder name, account number, IFSC).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, isRecord, json } from '../_shared/http.ts'
import { razorpayRequest, razorpayBasicAuth, type RazorpayPayout } from '../_shared/razorpay.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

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

  // Step 1: Create withdrawal reservation + ledger debit via RPC
  const { data: rpcResult, error: rpcError } = await service.rpc('create_withdrawal_reservation', {
    p_creator_id: user.id,
    p_amount: amount,
    p_idempotency_key: idempotencyKey,
  })

  if (rpcError) {
    console.error('create_withdrawal_reservation failed:', rpcError.message)
    return json({ ok: false, error: 'Could not create withdrawal. Please try again.' }, 500)
  }

  const result = rpcResult as { ok: boolean; error?: string; already_exists?: boolean; withdrawal_id?: string; available?: number; minimum?: number }

  if (!result.ok) {
    if (result.error === 'insufficient_balance') {
      return json({ ok: false, error: `Insufficient balance. Available: ₹${result.available?.toFixed(2) ?? '0'}.` }, 409)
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

  // If already exists (idempotent), return it
  if (result.already_exists) {
    return json({ ok: true, data: { withdrawal_id: withdrawalId, status: 'pending', amount, already_exists: true } })
  }

  // Step 2: Create Razorpay fund account (if not exists) and initiate payout
  // We'll use Razorpay's payouts API: first create a contact, then a fund account, then a payout
  // For simplicity, we'll create the fund account inline. In production, you'd cache the fund_account_id.

  let fundAccountId: string

  try {
    // 2a. Create contact
    const contactResp = await razorpayRequest<{ id: string }>('/contacts', {
      method: 'POST',
      keyId,
      keySecret,
      body: {
        name: payoutDetails.account_holder_name,
        email: user.email,
        contact: user.phone ?? '',
        type: 'vendor',
        reference_id: user.id,
      },
    })
    const contactId = contactResp.id

    // 2b. Create fund account
    const fundAccountResp = await razorpayRequest<{ id: string }>('/fund_accounts', {
      method: 'POST',
      keyId,
      keySecret,
      body: {
        contact_id: contactId,
        account_type: 'bank_account',
        bank_account: {
          name: payoutDetails.account_holder_name,
          ifsc: payoutDetails.ifsc_code,
          account_number: payoutDetails.account_number,
        },
      },
    })
    fundAccountId = fundAccountResp.id

    // 2c. Validate fund account (optional but recommended)
    await razorpayRequest<{ id: string }>(`/fund_accounts/${fundAccountId}/validate`, {
      method: 'POST',
      keyId,
      keySecret,
      body: {},
    })

  } catch (error) {
    console.error('razorpay fund account creation failed:', (error as Error).message)
    // Mark withdrawal as failed and trigger reversal
    await service.rpc('handle_payout_event', {
      p_razorpay_payout_id: `local-${withdrawalId}`,
      p_status: 'failed',
      p_failure_reason: 'Could not create payout fund account. Please check your bank details.',
    })
    return json({ ok: false, error: 'Could not set up payout. Please verify your bank details.' }, 502)
  }

  // Step 3: Create Razorpay payout
  const amountPaise = Math.round(amount * 100)
  let payout: RazorpayPayout

  try {
    payout = await razorpayRequest<RazorpayPayout>('/payouts', {
      method: 'POST',
      keyId,
      keySecret,
      body: {
        account_number: fundAccountId, // This is actually the fund_account_id
        amount: amountPaise,
        currency: 'INR',
        mode: 'IMPS',
        purpose: 'payout',
        reference_id: withdrawalId,
        narration: 'PayPage withdrawal',
        notes: {
          paypage_withdrawal_id: withdrawalId,
          creator_id: user.id,
        },
      },
    })
  } catch (error) {
    console.error('razorpay payout failed:', (error as Error).message)
    // Mark withdrawal as failed and trigger reversal
    await service.rpc('handle_payout_event', {
      p_razorpay_payout_id: `local-${withdrawalId}`,
      p_status: 'failed',
      p_failure_reason: 'Payout initiation failed. Please try again or contact support.',
    })
    return json({ ok: false, error: 'Could not initiate payout. Please try again.' }, 502)
  }

  // Step 4: Update withdrawal with razorpay_payout_id and status = processing
  const { error: updateError } = await service
    .from('withdrawals')
    .update({
      razorpay_payout_id: payout.id,
      status: 'processing',
      updated_at: new Date().toISOString(),
    })
    .eq('id', withdrawalId)

  if (updateError) {
    console.error('withdrawal payout link failed:', updateError.message)
    // Note: payout was already created at Razorpay; we'll rely on webhook to reconcile
  }

  return json({
    ok: true,
    data: {
      withdrawal_id: withdrawalId,
      status: 'processing',
      amount,
      razorpay_payout_id: payout.id,
    },
  })
})