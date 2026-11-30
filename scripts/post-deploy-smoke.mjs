#!/usr/bin/env node
/**
 * Post-deployment smoke test (release gate).
 *
 * After a build is promoted (staging or production) this hits the *deployed*
 * origin and asserts critical public routes respond, the SPA shell mounts, and
 * the security headers declared in vercel.json are actually being served. It is
 * credential-free and never mutates data, so it is safe against any environment.
 *
 * Usage:
 *   SMOKE_BASE_URL=https://staging.example.com node scripts/post-deploy-smoke.mjs
 *   # E2E_BASE_URL is accepted as a fallback.
 *
 * Exit 0 = healthy. Exit 1 = a check failed. Exit 2 = no base URL (this must
 * never be treated as a pass: a smoke run without a target is a broken run).
 */
const baseUrl = (process.env.SMOKE_BASE_URL || process.env.E2E_BASE_URL || '').replace(/\/$/, '')

if (!baseUrl) {
  console.error('Set SMOKE_BASE_URL (or E2E_BASE_URL) to the deployed origin to smoke-test.')
  process.exit(2)
}

let parsed
try {
  parsed = new URL(baseUrl)
} catch {
  console.error(`SMOKE_BASE_URL is not a valid URL: ${baseUrl}`)
  process.exit(2)
}

const failures = []
const checks = []

async function get(path) {
  const url = `${baseUrl}${path}`
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'user-agent': 'paypage-post-deploy-smoke' },
    signal: AbortSignal.timeout(15000),
  })
  return { url, res }
}

async function checkHtmlRoute(path, marker) {
  const { url, res } = await get(path)
  if (res.status !== 200) {
    failures.push(`${path} → HTTP ${res.status} (expected 200)`)
    return
  }
  const body = await res.text()
  if (marker && !body.includes(marker)) {
    failures.push(`${path} → body missing marker ${JSON.stringify(marker)}`)
    return
  }
  checks.push(`${path} → 200`)
}

async function checkTextRoute(path, includes) {
  const { res } = await get(path)
  if (res.status !== 200) {
    failures.push(`${path} → HTTP ${res.status} (expected 200)`)
    return
  }
  const body = await res.text()
  if (includes && !body.toLowerCase().includes(includes.toLowerCase())) {
    failures.push(`${path} → body missing ${JSON.stringify(includes)}`)
    return
  }
  checks.push(`${path} → 200`)
}

const SPA_ROUTES = [
  '/',
  '/login',
  '/signup',
  '/forgot-password',
  '/privacy',
  '/terms',
  '/help',
  '/status',
]

for (const route of SPA_ROUTES) await checkHtmlRoute(route, '<div id="root"')
await checkTextRoute('/robots.txt', 'sitemap')
await checkTextRoute('/sitemap.xml', '<urlset')

// Security headers declared in vercel.json — verify they survive deployment.
try {
  const { res } = await get('/')
  const requiredHeaders = ['x-frame-options', 'content-security-policy', 'x-content-type-options']
  const missing = requiredHeaders.filter((h) => !res.headers.get(h))
  if (missing.length > 0) failures.push(`/ → missing security headers: ${missing.join(', ')}`)
  else checks.push('/ → security headers present')
} catch (error) {
  failures.push(`/ → header check failed: ${error.message}`)
}

if (failures.length > 0) {
  console.error(`Post-deploy smoke FAILED against ${parsed.origin} (${failures.length}):`)
  for (const failure of failures) console.error(`  - ${failure}`)
  for (const pass of checks) console.error(`  pass: ${pass}`)
  process.exit(1)
}

console.log(`Post-deploy smoke PASSED against ${parsed.origin}:`)
for (const pass of checks) console.log(`  pass: ${pass}`)
