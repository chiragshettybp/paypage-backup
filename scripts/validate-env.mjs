#!/usr/bin/env node
/**
 * Required-environment-variable preflight (deploy gate, never CI's unit job).
 *
 * The default CI build deliberately runs without secrets (a missing public var
 * does not fail `vite build`), so this is not part of the ordinary test job.
 * It is the check a *deployment* runs before shipping, and it is safe to run
 * locally: it tests only for presence and never prints a value.
 *
 * Usage:
 *   node scripts/validate-env.mjs --mode=build
 *   node scripts/validate-env.mjs --mode=edge
 *   node scripts/validate-env.mjs --mode=smoke
 *   node scripts/validate-env.mjs --mode=build --file=.env   # local preflight
 *   node scripts/validate-env.mjs --mode=edge --file=.env.local
 *
 * Modes:
 *   build  frontend bundle env (Vite inlines these at build time)
 *   edge   Supabase Edge Function secrets (set via `supabase secrets set`)
 *   smoke  post-deploy smoke target URL
 *
 * Exit 0 = all present. Exit 1 = missing (names printed). Exit 2 = bad usage.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const REQUIRED = {
  build: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_RAZORPAY_KEY_ID'],
  edge: [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'SUPABASE_SERVICE_ROLE_KEY',
  ],
  smoke: ['SMOKE_BASE_URL'],
}

const OPTIONAL = {
  build: ['VITE_SITE_URL', 'VITE_TURNSTILE_SITE_KEY', 'VITE_TELEMETRY_ENDPOINT'],
  edge: ['SITE_URL', 'ALLOWED_ORIGINS', 'TURNSTILE_SECRET_KEY', 'BACKFILL_FEES_SECRET'],
  smoke: [],
}

const args = process.argv.slice(2)
const modeArg = args.find((a) => a.startsWith('--mode='))
const fileArg = args.find((a) => a.startsWith('--file='))
const mode = modeArg?.slice('--mode='.length)

if (!mode || !(mode in REQUIRED)) {
  console.error(`Usage: node scripts/validate-env.mjs --mode=${Object.keys(REQUIRED).join('|')} [--file=.env]`)
  process.exit(2)
}

// Optional local .env loading (values are read but never echoed).
const lookup = { ...process.env }
if (fileArg) {
  const path = join(process.cwd(), fileArg.slice('--file='.length))
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (error) {
    console.error(`Cannot read ${fileArg.slice('--file='.length)}: ${error.message}`)
    process.exit(2)
  }
  for (const line of raw.split('\n')) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    const [, key, value] = match
    if (lookup[key] === undefined) lookup[key] = value.trim().replace(/^["']|["']$/g, '')
  }
}

const present = (name) => typeof lookup[name] === 'string' && lookup[name].trim().length > 0

const missing = REQUIRED[mode].filter((name) => !present(name))
const optionalPresent = OPTIONAL[mode].filter(present)

for (const name of REQUIRED[mode]) console.log(`  ${present(name) ? 'set    ' : 'MISSING'}  ${name}`)
const optionalMissing = OPTIONAL[mode].filter((name) => !present(name))
if (optionalPresent.length || optionalMissing.length) {
  console.log(`  optional set:     ${optionalPresent.join(', ') || '(none)'}`)
  console.log(`  optional unset:   ${optionalMissing.join(', ') || '(none)'}`)
}

if (missing.length > 0) {
  console.error(`\nEnv validation failed for mode "${mode}": ${missing.length} required variable(s) missing.`)
  process.exit(1)
}

console.log(`\nEnv validation passed for mode "${mode}" (${REQUIRED[mode].length} required present).`)
