// Live auth-posture smoke test (read-only, anon key only).
// Verifies on the PRODUCTION project:
//  1. New admin RPCs exist and reject anonymous callers.
//  2. Dropped payout RPCs are gone (PostgREST 404, not 500/permission).
//  3. RLS still denies anon reads on financial tables.
// Run: node scripts/live-auth-posture-test.mjs
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync('.env', 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=')
      return [l.slice(0, i), l.slice(i + 1)]
    }),
)

const URL = env.VITE_SUPABASE_URL
const ANON = env.VITE_SUPABASE_ANON_KEY
if (!URL || !ANON) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env')
  process.exit(2)
}

let pass = 0
let fail = 0
function check(name, ok, detail = '') {
  if (ok) pass++
  else fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ` — ${detail}` : ''}`)
}

async function rpc(fn, params) {
  const res = await fetch(`${URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  const text = await res.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  return { status: res.status, body }
}

// 1. Admin RPCs exist + reject anon (42501 not_authorized / 401).
for (const [fn, params] of [
  ['review_withdrawal', { p_withdrawal_id: '00000000-0000-0000-0000-000000000000', p_action: 'approve' }],
  ['complete_withdrawal', { p_withdrawal_id: '00000000-0000-0000-0000-000000000000', p_reference_id: 'TEST1234' }],
  ['admin_withdrawals', { p_status: 'pending', p_limit: 1, p_offset: 0 }],
]) {
  const r = await rpc(fn, params)
  const denied = r.status === 401 || (typeof r.body?.message === 'string' && r.body.message.includes('not_authorized'))
  check(`${fn} rejects anonymous callers`, denied, `http=${r.status}`)
}

// 2. Dropped payout RPCs are gone (PostgREST: function not found).
for (const [fn, params] of [
  ['handle_payout_event', { p_razorpay_payout_id: 'x', p_status: 'failed' }],
  ['check_payout_status', { p_razorpay_payout_id: 'x' }],
]) {
  const r = await rpc(fn, params)
  const gone =
    r.status === 404 ||
    (typeof r.body?.message === 'string' && r.body.message.includes('Could not find the function'));
  check(`${fn} no longer exists`, gone, `http=${r.status}`)
}

// 3. RLS denies anon reads on financial tables.
for (const table of ['withdrawals', 'ledger_entries', 'payments']) {
  const res = await fetch(`${URL}/rest/v1/${table}?select=id&limit=1`, {
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
  })
  const rows = res.ok ? await res.json() : null
  check(`anon cannot read ${table}`, !res.ok || (Array.isArray(rows) && rows.length === 0), `http=${res.status}`)
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
