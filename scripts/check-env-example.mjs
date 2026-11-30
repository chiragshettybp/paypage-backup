#!/usr/bin/env node
/**
 * Environment-variable documentation parity check (CI gate).
 *
 * Catches configuration drift that neither the typechecker nor the build can
 * see: an env var that the code reads but `.env.example` never documents (so a
 * fresh clone/CI/deploy has no idea it is required), or one that is documented
 * but read nowhere (dead config). It never prints values — only names.
 *
 * Sources of truth scanned:
 *   - frontend: `import.meta.env.<NAME>` across `src/**`
 *   - edge:     `Deno.env.get('<NAME>')` across `supabase/functions/**`
 *   - docs:     `.env.example`, treating commented `# NAME=` lines as documented
 *               (the file intentionally comments out optional vars).
 *
 * Exit 0 = parity holds. Exit 1 = drift (printed). Exit 2 = setup error.
 */
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SRC_DIR = join(ROOT, 'src')
const FUNCTIONS_DIR = join(ROOT, 'supabase', 'functions')
const EXAMPLE = join(ROOT, '.env.example')

// Vite built-ins that are never listed in .env.example.
const FRONTEND_BUILTINS = new Set(['DEV', 'PROD', 'MODE', 'SSR', 'BASE_URL'])

async function collectFiles(dir, exts) {
  const out = []
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue
      out.push(...(await collectFiles(full, exts)))
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

const rel = (p) => relative(ROOT, p).replace(/\\/g, '/')

// --- Collect names used in code ---------------------------------------------
const frontendUsed = new Map() // name -> first file that reads it
const edgeUsed = new Map()

for (const file of await collectFiles(SRC_DIR, ['.ts', '.tsx'])) {
  const source = await readFile(file, 'utf8')
  for (const match of source.matchAll(/import\.meta\.env\.([A-Z0-9_]+)/g)) {
    const name = match[1]
    if (FRONTEND_BUILTINS.has(name)) continue
    if (!frontendUsed.has(name)) frontendUsed.set(name, rel(file))
  }
}

for (const file of await collectFiles(FUNCTIONS_DIR, ['.ts'])) {
  const source = await readFile(file, 'utf8')
  for (const match of source.matchAll(/Deno\.env\.get\(\s*['"]([A-Z0-9_]+)['"]/g)) {
    const name = match[1]
    if (!edgeUsed.has(name)) edgeUsed.set(name, rel(file))
  }
}

// --- Collect names documented in .env.example --------------------------------
let example
try {
  example = await readFile(EXAMPLE, 'utf8')
} catch (error) {
  console.error(`Cannot read .env.example: ${error.message}`)
  process.exit(2)
}
const documented = new Set()
for (const line of example.split('\n')) {
  const match = /^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/.exec(line)
  if (match) documented.add(match[1])
}

// --- Compare -----------------------------------------------------------------
const missing = []
for (const [name, file] of frontendUsed) {
  if (!documented.has(name)) missing.push(`${name} (read in ${file})`)
}
for (const [name, file] of edgeUsed) {
  if (!documented.has(name)) missing.push(`${name} (read in ${file})`)
}

const used = new Set([...frontendUsed.keys(), ...edgeUsed.keys()])
const unused = [...documented].filter((name) => !used.has(name))

if (missing.length > 0) {
  console.error(`Env parity failed (${missing.length} undocumented variable(s)):`)
  for (const item of missing) console.error(`  - ${item}`)
  console.error('Add the variable (assignment or commented) to .env.example.')
  process.exit(1)
}

if (unused.length > 0) {
  console.warn(`  warn  documented in .env.example but not read in code: ${unused.join(', ')}`)
}

console.log(
  `Env parity passed: ${frontendUsed.size} frontend + ${edgeUsed.size} edge vars all documented in .env.example.`,
)
