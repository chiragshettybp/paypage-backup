#!/usr/bin/env node
/**
 * Edge Function sanity check (Workstream K).
 *
 * Deno is not installed in CI (and `deno check` needs the network to fetch
 * `npm:`/`jsr:` specifiers), so Edge Functions cannot be typechecked here.
 * What this script *does* guarantee on every push:
 *
 *   1. every `supabase/functions/<name>/index.ts` and `_shared/*.ts` file
 *      parses as TypeScript (catches syntax errors, stray merge markers and
 *      half-applied edits — the class of mistake a browser build never sees
 *      because these files are outside the Vite graph);
 *   2. every function directory has an `index.ts` and uses the shared
 *      `serve()` wrapper from `_shared/http.ts`, which is what installs the
 *      structured request logging / CORS / request-id behaviour;
 *   3. no function prints secrets with a bare `console.*` call — the shared
 *      redacting logger (`logEvent`/`logError`) is the only sanctioned path.
 *
 * It is deliberately NOT a typecheck. A missing Deno toolchain is a known,
 * documented gap (see docs/operations.md → "Edge Function verification").
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transform } from 'esbuild'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const FUNCTIONS_DIR = join(ROOT, 'supabase', 'functions')

const failures = []

const collectTsFiles = async (dir) => {
  const out = []
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await collectTsFiles(full)))
    } else if (entry.name.endsWith('.ts')) {
      out.push(full)
    }
  }
  return out
}

const rel = (p) => relative(ROOT, p).replace(/\\/g, '/')

// 1. Parse every TypeScript file in the functions tree.
const files = await collectTsFiles(FUNCTIONS_DIR)
if (files.length === 0) failures.push('no TypeScript files found under supabase/functions')

for (const file of files) {
  const source = await readFile(file, 'utf8')
  if (source.includes('<<<<<<<') || source.includes('>>>>>>>')) {
    failures.push(`${rel(file)}: contains unresolved merge conflict markers`)
    continue
  }
  try {
    await transform(source, { loader: 'ts', format: 'esm' })
  } catch (error) {
    failures.push(`${rel(file)}: ${error.message.split('\n')[0]}`)
  }
}

// 2. Every top-level function directory ships an index.ts that uses serve().
const entries = await readdir(FUNCTIONS_DIR, { withFileTypes: true })
const functionDirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('_'))

for (const dir of functionDirs) {
  const index = join(FUNCTIONS_DIR, dir.name, 'index.ts')
  const exists = await stat(index).then(
    () => true,
    () => false,
  )
  if (!exists) {
    failures.push(`supabase/functions/${dir.name}: missing index.ts`)
    continue
  }
  const source = await readFile(index, 'utf8')
  if (!/serve\(/.test(source) || !/_shared\/http\.ts/.test(source)) {
    failures.push(
      `supabase/functions/${dir.name}/index.ts: does not use the shared serve() wrapper from _shared/http.ts`,
    )
  }
}

// 3. No bare console logging in function code (the shared logger redacts).
const BARE_CONSOLE = /\bconsole\.(log|info|warn|error|debug)\s*\(/
for (const file of files) {
  if (file.includes(join('_shared', 'logging.ts'))) continue
  const source = await readFile(file, 'utf8')
  const lines = source.split('\n')
  lines.forEach((line, index) => {
    if (BARE_CONSOLE.test(line) && !line.trimStart().startsWith('//')) {
      failures.push(
        `${rel(file)}:${index + 1}: bare console call — use logEvent/logWarn/logError (redacted) instead`,
      )
    }
  })
}

if (failures.length > 0) {
  console.error(`Edge Function check failed (${failures.length}):`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

console.log(`Edge Function check passed: ${files.length} files, ${functionDirs.length} functions.`)
