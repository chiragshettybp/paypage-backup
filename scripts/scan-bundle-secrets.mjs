#!/usr/bin/env node
/**
 * Post-build secret scan (CI gate).
 *
 * `service_role`, Razorpay secrets, the webhook secret, the backfill secret and
 * admin PIN hashes must never reach the browser bundle. This scans the built
 * `dist/` output for the *names* of server-only secrets (which only appear if a
 * value was inlined by mistake) and for PEM/bcrypt material.
 *
 * It deliberately does NOT flag JWTs: the Supabase anon key is a JWT and is
 * public by design (guarded by RLS), so matching `eyJ...` would be noise.
 *
 * Run after `npm run build`. Exit 0 = clean. Exit 1 = leak. Exit 2 = no dist.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DIST = join(ROOT, 'dist')

const TEXT_EXT = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.json',
  '.svg',
  '.txt',
  '.map',
  '.xml',
  '.webmanifest',
])

const RULES = [
  { label: 'service-role role string', re: /service_role/ },
  { label: 'RAZORPAY_KEY_SECRET name', re: /RAZORPAY_KEY_SECRET/ },
  { label: 'RAZORPAY_WEBHOOK_SECRET name', re: /RAZORPAY_WEBHOOK_SECRET/ },
  { label: 'BACKFILL_FEES_SECRET name', re: /BACKFILL_FEES_SECRET/ },
  { label: 'TURNSTILE_SECRET_KEY name', re: /TURNSTILE_SECRET_KEY/ },
  { label: 'SUPABASE_SERVICE_ROLE_KEY name', re: /SUPABASE_SERVICE_ROLE_KEY/ },
  { label: 'PEM private key', re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/ },
  { label: 'bcrypt hash', re: /\$2[aby]\$\d{2}\$/ },
]

const rel = (p) => relative(ROOT, p).replace(/\\/g, '/')

const distExists = await stat(DIST).then(() => true, () => false)
if (!distExists) {
  console.error('dist/ not found — run `npm run build` before the secret scan.')
  process.exit(2)
}

async function collectFiles(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await collectFiles(full)))
    else out.push(full)
  }
  return out
}

const findings = []
let scanned = 0
for (const file of await collectFiles(DIST)) {
  const ext = file.slice(file.lastIndexOf('.'))
  if (!TEXT_EXT.has(ext)) continue
  const source = await readFile(file, 'utf8')
  if (source.includes('\u0000')) continue
  scanned += 1
  const lines = source.split('\n')
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (rule.re.test(line)) findings.push(`${rel(file)}:${index + 1}: ${rule.label}`)
    }
  })
}

if (findings.length > 0) {
  console.error(`Bundle secret scan failed (${findings.length} finding(s)):`)
  for (const finding of findings) console.error(`  - ${finding}`)
  console.error('A server-only secret reached the browser bundle. Remove it from client code/env.')
  process.exit(1)
}

console.log(`Bundle secret scan passed: ${scanned} text asset(s) in dist/ clean.`)
