#!/usr/bin/env node
// Materialise a Vite `.env` from the process environment (release preflight).
//
// The release workflow passes the frontend build vars as `env:` from GitHub
// secrets; Vite only reads them from a file during `build`, so this writes the
// ones that are present (and non-empty) to `.env`. Values are never printed.
//
// Present-but-empty vars are skipped, so a missing secret surfaces later in
// `validate-env.mjs --mode build` as a clear MISSING line rather than a
// silently-blank build.

import { writeFileSync } from 'node:fs'

const KEYS = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'VITE_SITE_URL',
  'VITE_RAZORPAY_KEY_ID',
  'VITE_TURNSTILE_SITE_KEY',
  'VITE_TELEMETRY_ENDPOINT',
]

const lines = []
for (const key of KEYS) {
  const value = (process.env[key] ?? '').trim()
  if (value) lines.push(`${key}=${value}`)
}

writeFileSync('.env', lines.length ? `${lines.join('\n')}\n` : '', { encoding: 'utf8' })
console.log(`Wrote .env with ${lines.length} build variable(s).`)
