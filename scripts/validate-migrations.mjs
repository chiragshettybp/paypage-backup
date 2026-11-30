#!/usr/bin/env node
/**
 * Migration validation (CI gate + local pre-flight).
 *
 * There is no committed Supabase CLI config (`supabase/config.toml`), so CI
 * cannot spin up a throwaway Postgres to actually apply the migrations. This
 * script is the strongest *offline* guarantee available: it validates the
 * migration set's structural contract without touching any database.
 *
 * It checks, across `supabase/migrations/*.sql`:
 *   1. every file matches `YYYYMMDDHHMMSS_snake_case.sql` (the repo convention);
 *   2. version prefixes are unique (a duplicate prefix silently splits the
 *      applied history — this exact collision was fixed once already, see
 *      docs/release.md §6 concurrency note);
 *   3. filenames sort in the same order as their numeric versions (so `db push`
 *      order == filename order, which is what reviewers read);
 *   4. no file is empty and none contain unresolved merge-conflict markers;
 *   5. no statement-level destructive operation (`DROP DATABASE`, `DROP SCHEMA`,
 *      or a bare `TRUNCATE`) — routine CI must never be destructive (the
 *      forward-fix/recovery policy is in docs/ci-cd.md).
 *
 * Real "does it apply cleanly" + schema-drift checks need the management token
 * and a staging project; those are documented, not faked, in docs/ci-cd.md.
 *
 * Exit 0 = valid. Exit 1 = violations (printed). Exit 2 = setup error.
 */
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations')
const NAME_RE = /^(\d{14})_[a-z0-9_]+\.sql$/

const failures = []
const warnings = []

let files
try {
  files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql'))
} catch (error) {
  console.error(`Cannot read ${MIGRATIONS_DIR}: ${error.message}`)
  process.exit(2)
}

if (files.length === 0) {
  console.error('No migrations found under supabase/migrations.')
  process.exit(2)
}

files.sort()

// (1) naming + (4) content — read every file once.
const contents = new Map()
for (const name of files) {
  const match = NAME_RE.exec(name)
  if (!match) {
    failures.push(
      `${name}: does not match YYYYMMDDHHMMSS_snake_case.sql (lowercase letters, digits, underscores only)`,
    )
    continue
  }
  const source = await readFile(join(MIGRATIONS_DIR, name), 'utf8')
  contents.set(name, source)
  if (source.trim().length === 0) failures.push(`${name}: file is empty`)
  if (source.includes('<<<<<<<') || source.includes('>>>>>>>')) {
    failures.push(`${name}: contains unresolved merge-conflict markers`)
  }
}

// (2) unique version prefixes.
const byVersion = new Map()
for (const name of files) {
  const match = NAME_RE.exec(name)
  if (!match) continue
  const version = match[1]
  if (!byVersion.has(version)) byVersion.set(version, [])
  byVersion.get(version).push(name)
}
for (const [version, names] of byVersion) {
  if (names.length > 1) {
    failures.push(`duplicate version ${version}: ${names.join(', ')} — versions must be unique`)
  }
}

// (3) filename order == numeric version order.
const parsed = files
  .map((name) => ({ name, version: NAME_RE.exec(name)?.[1] }))
  .filter((entry) => entry.version)
const expected = [...parsed].sort((a, b) => Number(a.version) - Number(b.version)).map((e) => e.name)
const actual = parsed.map((e) => e.name)
if (expected.join('|') !== actual.join('|')) {
  failures.push('file name order does not match numeric version order (check zero-padding/prefixes)')
}

// (5) destructive statement scan (statement-start only, so `revoke ... truncate`
// and comments are not false positives).
const DESTRUCTIVE = [
  { re: /^\s*drop\s+database\b/i, label: 'DROP DATABASE' },
  { re: /^\s*drop\s+schema\b/i, label: 'DROP SCHEMA' },
  { re: /^\s*truncate\b/i, label: 'TRUNCATE' },
]
for (const [name, source] of contents) {
  const lines = source.split('\n')
  lines.forEach((line, index) => {
    const code = line.replace(/^\s*--.*$/, '')
    if (!code.trim()) return
    for (const rule of DESTRUCTIVE) {
      if (rule.re.test(code)) {
        failures.push(
          `${name}:${index + 1}: destructive ${rule.label} — routine CI must never be destructive; use an audited forward-fix (docs/ci-cd.md)`,
        )
      }
    }
  })
}

if (warnings.length > 0) {
  for (const warning of warnings) console.warn(`  warn  ${warning}`)
}

if (failures.length > 0) {
  console.error(`Migration validation failed (${failures.length}):`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

console.log(`Migration validation passed: ${files.length} migrations, versions unique and ordered.`)
