#!/usr/bin/env node
/**
 * SQL regression gate (CI-grade wrapper around supabase/tests/*.sql).
 *
 * `supabase/tests/run-regression.mjs` is the developer runner: it reads the
 * management token from a local temp file, runs ONE suite, and only prints a
 * `FAILS n` line (it exits 0 even when assertions fail) — fine for a human
 * reading the output, useless as a gate. This wrapper runs every suite and
 * exits non-zero the moment any assertion fails, so a CI job can rely on it.
 *
 * It never prints the token. It refuses to run without an explicit project ref
 * so it can never silently target production.
 *
 * Usage:
 *   SUPABASE_PROJECT_REF=<ref> SUPABASE_MANAGEMENT_TOKEN=<token> \
 *     node scripts/run-sql-regression.mjs [filenameFilter]
 *
 * Token resolution order:
 *   1. SUPABASE_MANAGEMENT_TOKEN env var (CI)
 *   2. <os.tmpdir()>/supabase-cred.bin (the local bootstrap, see docs/release.md)
 *
 * Exit 0 = every suite passed. Exit 1 = a suite failed. Exit 2 = setup error.
 */
import { readdir, readFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const TESTS_DIR = join(ROOT, 'supabase', 'tests')

const projectRef = (process.env.SUPABASE_PROJECT_REF ?? '').trim()
if (!projectRef) {
  console.error('Set SUPABASE_PROJECT_REF to the project you intend to run regression SQL against. Refusing to default to production.')
  process.exit(2)
}

function resolveToken() {
  const fromEnv = (process.env.SUPABASE_MANAGEMENT_TOKEN ?? '').trim()
  if (fromEnv) return fromEnv
  const fallback = join(os.tmpdir(), 'supabase-cred.bin')
  if (existsSync(fallback)) return readFileSync(fallback, 'utf8').trim()
  return ''
}

const token = resolveToken()
if (!token) {
  console.error('No management token found. Set SUPABASE_MANAGEMENT_TOKEN, or run the local bootstrap (docs/release.md §3).')
  process.exit(2)
}

const filter = process.argv[2] ?? process.env.SUITE_FILTER ?? ''
const suites = (await readdir(TESTS_DIR))
  .filter((name) => name.endsWith('.sql') && name.includes(filter))
  .sort()

if (suites.length === 0) {
  console.error(`No SQL suites matched ${filter ? JSON.stringify(filter) : '(all)'} under supabase/tests.`)
  process.exit(2)
}

const URL = `https://api.supabase.com/v1/projects/${projectRef}/database/query`

let failedSuites = 0
let totalAssertions = 0
let totalFailures = 0

for (const suite of suites) {
  const sql = await readFile(join(TESTS_DIR, suite), 'utf8')
  let rows
  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: sql }),
      signal: AbortSignal.timeout(240000),
    })
    const text = await res.text()
    if (res.status < 200 || res.status >= 300) {
      console.error(`FAIL ${suite}: HTTP ${res.status}`)
      process.stderr.write(text.slice(0, 2000) + '\n')
      failedSuites += 1
      continue
    }
    const parsed = JSON.parse(text)
    rows = Array.isArray(parsed) ? parsed : (parsed.result ?? [])
  } catch (error) {
    console.error(`FAIL ${suite}: ${error.message}`)
    failedSuites += 1
    continue
  }

  const fails = rows.filter((row) => row.ok !== true)
  totalAssertions += rows.length
  totalFailures += fails.length
  if (fails.length > 0) {
    failedSuites += 1
    console.error(`FAIL ${suite} — ${fails.length}/${rows.length} assertion(s) failed`)
    for (const row of fails.slice(0, 20)) console.error(`  - ${row.n}: ${JSON.stringify(row)}`)
  } else {
    console.log(`PASS ${suite} — ${rows.length} assertion(s)`)
  }
}

console.log(`\nSQL regression: ${suites.length - failedSuites}/${suites.length} suites passed, ${totalAssertions - totalFailures}/${totalAssertions} assertions passed.`)

if (failedSuites > 0) process.exit(1)
