// backfill-razorpay-fees — one-off/on-demand ADMIN tooling.
//
// Reconciles the ACTUAL Razorpay gateway fee for captured payments that
// predate Phase 14 (payments.razorpay_fee_amount IS NULL). It fetches each
// payment from Razorpay (server truth, fee + tax in paise) and writes it
// through the same idempotent `record_payment_gateway_fee` RPC the live
// webhook/verify paths use — so a rerun is safe and never overwrites a value
// recorded since the run started.
//
// Security posture:
//   - Not exposed in the app UI. Triggered only with the secret header.
//   - Requires BACKFILL_FEES_SECRET env (Admin Settings -> Edge Functions).
//   - Runs with the service-role client (edge runtime default).
//   - Touches ONLY payments.razorpay_fee_amount; no buyer/creator rows.
//
// Usage:
//   curl -s https://<project-ref>.supabase.co/functions/v1/backfill-razorpay-fees \
//     -H "Authorization: Bearer <anon key>" \
//     -H "x-backfill-secret: <BACKFILL_FEES_SECRET>" | jq

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, json, logError, requestIdFor, serve } from '../_shared/http.ts'
import { gatewayFeeInr, razorpayRequest, type RazorpayPayment } from '../_shared/razorpay.ts'

const PAGE_SIZE = 100
const BATCH_LIMIT = 2000 // hard safety cap per invocation; rerun to continue.

// Constant-time secret comparison so a response-timing oracle cannot be used to
// recover BACKFILL_FEES_SECRET byte by byte.
function secretEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

interface BackfillRow {
  id: string
  razorpay_payment_id: string | null
  amount: number
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const rid = requestIdFor(req)
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405)

  const secret = Deno.env.get('BACKFILL_FEES_SECRET') ?? ''
  const provided = req.headers.get('x-backfill-secret') ?? ''
  if (!secret || provided.length < 16 || !secretEquals(provided, secret)) {
    return json({ ok: false, error: 'Forbidden' }, 403)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const keyId = Deno.env.get('RAZORPAY_KEY_ID') ?? ''
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? ''
  if (!supabaseUrl || !serviceKey || !keyId || !keySecret) {
    return json({ ok: false, error: 'Server misconfigured' }, 500)
  }

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  const stats = { scanned: 0, updated: 0, skipped: 0, not_found: 0, failed: 0, errors: [] as string[] }
  let cursor = 0
  let done = false

  while (!done && stats.scanned < BATCH_LIMIT) {
    const { data: rows, error: listError } = await service
      .from('payments')
      .select('id, razorpay_payment_id, amount')
      .eq('status', 'captured')
      .is('razorpay_fee_amount', null)
      .not('razorpay_payment_id', 'is', null)
      .order('id', { ascending: true })
      .range(cursor, cursor + PAGE_SIZE - 1)
    if (listError) throw new Error(`list failed: ${listError.message}`)

    const page = (rows ?? []) as BackfillRow[]
    stats.scanned += page.length
    if (page.length < PAGE_SIZE) done = true

    for (const row of page) {
      if (!row.razorpay_payment_id) continue
      let gateway: RazorpayPayment
      try {
        gateway = await razorpayRequest<RazorpayPayment>(`/payments/${row.razorpay_payment_id}`, {
          keyId,
          keySecret,
        })
      } catch (error) {
        const msg = `#${row.razorpay_payment_id}: ${(error as Error).message}`
        stats.failed += 1
        if (stats.errors.length < 50) stats.errors.push(msg)
        logError(rid, 'backfill-razorpay-fees', 'fee_fetch_failed', { error: msg })
        continue
      }

      const feeInr = gatewayFeeInr(gateway.fee ?? null, gateway.tax ?? null)
      if (feeInr <= 0) {
        stats.skipped += 1
        continue
      }

      const { error } = await service.rpc('record_payment_gateway_fee', {
        p_payment_id: row.id,
        p_fee_inr: feeInr,
      })
      if (error) {
        stats.failed += 1
        if (stats.errors.length < 50) stats.errors.push(`write ${row.id}: ${error.message}`)
        continue
      }
      stats.updated += 1
    }

    cursor += PAGE_SIZE
  }

  return json({ ok: true, stats })
})