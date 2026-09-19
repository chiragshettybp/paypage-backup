// check-payout-status — polling fallback to check withdrawal/payout status
// by Razorpay payout ID. Used when webhook is delayed or for manual refresh.
//
// Request:  { razorpay_payout_id }
// Response: 200 { ok: true, data: CheckPayoutStatusResult }

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, isRecord, json } from '../_shared/http.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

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

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }
  if (!isRecord(body)) return json({ ok: false, error: 'Request body must be an object' }, 400)

  const razorpayPayoutId = typeof body.razorpay_payout_id === 'string' ? body.razorpay_payout_id.trim() : ''
  if (!razorpayPayoutId) return json({ ok: false, error: 'Missing razorpay_payout_id.' }, 400)

  // Use the RPC to check status (handles authorization)
  const { data: result, error: rpcError } = await service.rpc('check_payout_status', {
    p_razorpay_payout_id: razorpayPayoutId,
  })

  if (rpcError) {
    console.error('check_payout_status failed:', rpcError.message)
    return json({ ok: false, error: 'Could not check payout status.' }, 500)
  }

  const data = result as { ok: boolean; error?: string; withdrawal_id?: string; status?: string; amount?: number; failure_reason?: string | null; payout_status_details?: Record<string, unknown> | null; created_at?: string; completed_at?: string | null }

  if (!data.ok) {
    return json({ ok: false, error: data.error ?? 'Payout not found.' }, 404)
  }

  return json({ ok: true, data })
})