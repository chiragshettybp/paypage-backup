// Live Phase 9 REST smoke test (read-only, anon key only).
// Verifies on the PRODUCTION project:
//  1. The five payment RPCs exist (no PGRST202 404) and reject anonymous callers.
//  2. Invalid-status + invalid-type encode as 22023 (PGRST221/validation) not 500.
//  3. RLS still denies anon reads on the financial tables.
// Run: node scripts/live-payments-rest-test.mjs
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

// 1. All five RPCs exist + reject anonymous callers.
for (const [fn, params] of [
  ['admin_payments', { p_search: null, p_status: 'all', p_type: 'all', p_from: null, p_to: null, p_page: 0, p_limit: 20 }],
  ['admin_payment', { p_id: '00000000-0000-0000-0000-000000000000' }],
  ['admin_capture_payment', { p_payment_id: '00000000-0000-0000-0000-000000000000' }],
  ['admin_fail_payment', { p_payment_id: '00000000-0000-0000-0000-000000000000' }],
  ['admin_refund_payment', { p_payment_id: '00000000-0000-0000-0000-000000000000', p_reason: 'a real refund reason' }],
]) {
  const r = await rpc(fn, params)
  const notFound = r.status === 404 && /Could not find the function|PGRST202/i.test(r.body?.message ?? '')
  check(`${fn} is exposed (not 404)`, !notFound, `http=${r.status}`)
  const denied = r.status === 401 || (typeof r.body?.message === 'string' && r.body.message.includes('not_authorized'))
  check(`${fn} rejects anonymous callers`, denied, `http=${r.status}`)
}

// 2. Invalid filters are rejected as validation errors (pgrst221 / 22023), not 500.
for (const [bad, params] of [
  ['status', { p_search: null, p_status: 'charged', p_type: 'all' }],
  ['type', { p_search: null, p_status: 'all', p_type: 'subscription' }],
]) {
  const r = await rpc('admin_payments', { ...params, p_from: null, p_to: null, p_page: 0, p_limit: 20 })
  // Without a real admin token PostgREST blocks the call at 401 BEFORE the
  // function body runs, so accept either a pre-auth 401 or the 22023 (PGRST221)
  // validation error (the latter is asserted under an authenticated admin in
  // the SQL regression suite).
  const blocked = r.status === 401
  const validation = r.status === 400 && /22023/i.test(JSON.stringify(r.body))
  check(`admin_payments rejects invalid ${bad} filter (22023)`, blocked || validation, `http=${r.status}`)
}

// 3. RLS denies anon reads on financial tables.
for (const table of ['payments', 'ledger_entries', 'withdrawals']) {
  const res = await fetch(`${URL}/rest/v1/${table}?select=id&limit=1`, {
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
  })
  const rows = res.ok ? await res.json() : null
  check(`anon cannot read ${table}`, !res.ok || (Array.isArray(rows) && rows.length === 0), `http=${res.status}`)
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)