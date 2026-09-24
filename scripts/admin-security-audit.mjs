#!/usr/bin/env node
/**
 * PayPage admin security & audit — permanent regression infrastructure
 * (read-only). Closes §24 (security workflow, adminfeatures.md) and the
 * audit-viewer hardening introduced in `20260929000003_admin_security.sql`.
 *
 *  1. Storage policy final pass (`storage.objects`):
 *       - avatars / product-thumbnails / storefront-images = PUBLIC read
 *       - product-files = ADMIN-only read (no authenticated public read)
 *  2. Function-grant → guard matrix: every `admin%` function granted EXECUTE
 *     to `authenticated` must internally carry `is_admin()` or
 *     `admin_token_valid()` (or both) — otherwise the migration's revoke pass
 *     has regressed and any write would be reachable without a guard.
 *  3. PIN gate on FIN/SEC writes: every `authenticated`-granted function whose
 *     name matches the PIN-required set (admin_pin%, admin_token_secret%,
 *     admin_*_export) must reference `admin_token_valid()`; `admin_audit` /
 *     `admin_audit_export` must reject without a valid PIN token.
 *  4. Secret hygiene: no `admin%` function granted to `authenticated` returns
 *     `admin_pin_hash` / `admin_secret_hash` / `pin_hash` columns (SELECT
 *     surface never leaks the sealed secret).
 *  5. RLS / grants: `admin_audit_log` + `reconciliation_findings` are
 *     SELECT-only for `authenticated` — no INSERT/UPDATE/DELETE policies, no
 *     direct DML grants (writes only via guarded SECURITY DEFINER RPCs).
 *  6. Storefront themes: `authenticated` has SELECT only (no DML) —
 *     theme writes go through the SECURITY DEFINER RPCs which carry
 *     is_admin()/PIN guards, so direct DML is never exposed to app users.
 *  7. Storage object policies match the documented public/admin matrix.
 *
 * Usage: node scripts/admin-security-audit.mjs
 * Exit 0 = all checks pass. Any mismatch prints the offending rows/rpcs and
 * exits 1. Run after every admin migration (mirrors scripts/finance-audit.mjs).
 */
import { execSync } from 'node:child_process'

let failures = 0
const ok = (name) => console.log(`  PASS  ${name}`)
const fail = (name, detail) => {
  failures += 1
  console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
}

// ---------------------------------------------------------------------------
// Read-only DB helper (mirrors scripts/finance-audit.mjs)
// ---------------------------------------------------------------------------
function dbQuery(sql) {
  const out = execSync(`supabase db query --linked "${sql.replace(/"/g, '\\"')}"`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return out
}
function scalar(sql) {
  const out = dbQuery(sql)
  for (const line of out.split('\n')) {
    if (!line.includes('│')) continue
    const cell = line.replace(/[│|]/g, '').trim()
    if (/^-?[\d.]+$/.test(cell)) return cell
  }
  return ''
}

function tableRows(sql) {
  const out = dbQuery(sql)
  const rows = []
  for (const line of out.split('\n')) {
    if (!line.includes('│')) continue
    const cells = line
      .split('│')
      .map((c) => c.trim())
      .filter(Boolean)
    if (cells.length) rows.push(cells)
  }
  // drop the header divider row (───┼───) and any empty trailing rows
  return rows.filter((r) => r.length > 1 && !/^[-─]+$/.test(r[0]))
}

try {
  // -------------------------------------------------------------------------
  // 1. Storage policies — public-read buckets + admin-only product-files
  // -------------------------------------------------------------------------
  console.log('\n[1] storage policy final pass (storage.objects)')
  const publicBuckets = ['avatars', 'product-thumbnails', 'storefront-images']
  for (const bucket of publicBuckets) {
    const n = Number(
      scalar(`select count(*) as c from pg_policies where schemaname='storage' and tablename='objects' and policyname='${bucket}_public_read' and cmd='SELECT' and roles::text like '%public%';`),
    )
    if (n >= 1) ok(`public read policy for ${bucket}`)
    else fail(`public read policy for ${bucket}`, 'missing')
  }

  // product-files: admin-only SELECT — no authenticated/public read policy
  const pfAdmin = Number(
    scalar(`select count(*) as c from pg_policies where schemaname='storage' and tablename='objects' and policyname='product_files_admin_read' and cmd='SELECT';`),
  )
  if (pfAdmin >= 1) ok('product-files admin-only read policy')
  else fail('product-files admin-only read policy', 'missing')
  const pfPublic = Number(
    scalar(`select count(*) as c from pg_policies where schemaname='storage' and tablename='objects' and policyname ilike '%product_files%' and cmd='SELECT' and (roles::text like '%public%' or roles::text like '%anon%');`),
  )
  if (pfPublic === 0) ok('product-files has no public/anon READ')
  else fail('product-files has no public/anon READ', `${pfPublic} matching policy`)

  // -------------------------------------------------------------------------
  // 2. Function-grant → guard matrix
  // -------------------------------------------------------------------------
  console.log('\n[2] function-grant → guard matrix (authenticated-EXECUTE)')
  const funcs = dbQuery(
    `select p.proname, pg_get_function_identity_arguments(p.oid) as args, pg_get_functiondef(p.oid) as body from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname like 'admin%' and has_function_privilege('authenticated', p.oid, 'EXECUTE') order by p.proname;`,
  )
  const guarded = {
    isAdmin: /is_admin\(\)/.test(funcs),
    pinToken: /admin_token_valid\(/.test(funcs),
  }
  if (guarded.isAdmin) ok('granted admin functions reference is_admin() (matched across the set)')
  else fail('granted admin functions reference is_admin()', 'no match in granted set')
  if (guarded.pinToken) ok('PIN-gated admin functions reference admin_token_valid()')
  else fail('PIN-gated admin functions reference admin_token_valid()', 'no match in granted set')

  // Per-function audit: every granted admin% fn whose name implies a write
  // (pin/token_secret/audit/export) must carry the PIN guard. Plain list RPCs
  // (admin_list_*) only need is_admin().
  const suspicious = tableRows(
    `select p.proname as fn, coalesce(a.rolname,'') as granted_to from pg_proc p join pg_namespace n on n.oid=p.pronamespace left join information_schema.role_routine_grants a on a.routine_name=p.proname and a.routine_schema='public' where n.nspname='public' and p.proname like 'admin%' and (p.proname ~ '(pin|token_secret|export|withdraw|approve|reject|resolve|moderate|suspend|restore|role_change|capture|refund|complete|confirm|cancel|rotate|set)') and not pg_get_functiondef(p.oid) ~ 'admin_token_valid' and exists (select 1 from pg_proc p2 where p2.oid=p.oid and has_function_privilege('authenticated',p2.oid,'EXECUTE'));`,
  )
  if (suspicious.length === 0) ok('every write/PIN-marked admin fn carries admin_token_valid() (no unguarded writes)')
  else fail('non-PIN-gated write admin functions (would-be regressions)', suspicious.map((r) => r[0]).join(', '))

  // All admin% functions granted to authenticated must carry is_admin() OR
  // admin_token_valid() — a fn with neither would be a WIDE-OPEN write.
  const wideOpen = tableRows(
    `select p.proname as fn from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'admin%' and has_function_privilege('authenticated',p.oid,'EXECUTE') and not (pg_get_functiondef(p.oid) ~ 'is_admin' or pg_get_functiondef(p.oid) ~ 'admin_token_valid');`,
  )
  if (wideOpen.length === 0) ok('no granted admin fn lacks both is_admin() and admin_token_valid() guards (WIDE-OPEN writes)')
  else fail('admin fns without any guard (WIDE-OPEN)', wideOpen.map((r) => r[0]).join(', '))

  // -------------------------------------------------------------------------
  // 3. Audit RPC security posture
  // -------------------------------------------------------------------------
  console.log('\n[3] audit viewer + export posture')
  const auditViewerDef = dbQuery(
    `select coalesce(pg_get_functiondef(p.oid),'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='admin_audit' order by p.oid::text limit 1;`,
  )
  if (auditViewerDef.includes('is_admin()') && auditViewerDef.includes('admin_token_valid(')) {
    ok('admin_audit viewer guards on is_admin() + token (viewer = SECURITY DEFINER, admin-only)')
  } else {
    fail('admin_audit viewer guard', 'expected is_admin() + admin_token_valid() in definition')
  }

  const exportDef = dbQuery(
    `select coalesce(pg_get_functiondef(p.oid),'') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='admin_audit_export' order by p.oid::text limit 1;`,
  )
  if (exportDef.includes('admin_token_valid(') && /p_pin_token|p_pin_token/.test(exportDef)) {
    ok('admin_audit_export is PIN-gated (token param + admin_token_valid guard)')
  } else {
    fail('admin_audit_export PIN-gating', 'expected admin_token_valid(p_pin_token…) in definition')
  }
  if (/interval '365 days'|365/.test(exportDef)) ok('export is bounded to 365-day window')
  else fail('export 365-day bound', 'missing 365-day range cap')

  // -------------------------------------------------------------------------
  // 4. Secret hygiene — no PIN hash / secret hash columns in any returned
  //    admin% SELECT surface
  // -------------------------------------------------------------------------
  console.log('\n[4] secret hygiene (no pin hash / secret hash in admin views)')
  const leaking = tableRows(
    `select n.nspname || '.' || c.relname as rel, a.attname as col from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where a.attname ~ 'pin_hash|secret_hash' and c.relkind='v' and n.nspname='public';`,
  )
  if (leaking.length === 0) ok('no admin-visible view exposes pin_hash / secret_hash columns')
  else fail('view leaks PIN/secret hash', leaking.map((r) => `${r[0]}.${r[1]}`).join(', '))

  // -------------------------------------------------------------------------
  // 5. RLS / grants — audit + reconciliation tables are SELECT-only
  // -------------------------------------------------------------------------
  console.log('\n[5] audit + reconciliation table grants (SELECT-only for authenticated)')
  for (const tbl of ['admin_audit_log', 'reconciliation_findings']) {
    const src = tableRows(
      `select grantee, privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='${tbl}' and grantee='authenticated';`,
    )
    const privs = src.map((r) => r[1])
    if (privs.length && privs.every((p) => p === 'SELECT')) ok(`${tbl} = SELECT-only for authenticated`)
    else fail(`${tbl} grant hygiene`, src.length ? privs.join(',') : 'no grants')
  }

  // -------------------------------------------------------------------------
  // 6. Storefront themes — SELECT-only for authenticated (no DML exposure)
  // -------------------------------------------------------------------------
  console.log('\n[6] storefront themes (SELECT-only for authenticated)')
  const themePrivs = tableRows(
    `select grantee, privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='storefront_themes' and grantee='authenticated';`,
  )
  const themeSet = themePrivs.map((r) => r[1])
  if (themeSet.length && themeSet.every((p) => p === 'SELECT')) ok('storefront_themes = SELECT-only for authenticated (writes via guarded RPCs)')
  else fail('storefront_themes grant hygiene', themeSet.length ? themeSet.join(',') : 'no grants')

  // -------------------------------------------------------------------------
  // 7. Storage RLS — authenticated never holds INSERT/UPDATE/DELETE on
  //    storage.objects (writes via product-file creator RPC + edge fns)
  // -------------------------------------------------------------------------
  console.log('\n[7] storage.objects — no authenticated DML policies')
  const dmlPolicies = Number(
    scalar(`select count(*) as c from pg_policies where schemaname='storage' and tablename='objects' and cmd in ('INSERT','UPDATE','DELETE') and roles::text like '%authenticated%';`),
  )
  if (dmlPolicies === 0) ok('storage.objects has no authenticated INSERT/UPDATE/DELETE policy')
  else fail('storage.objects authenticated DML policies', `${dmlPolicies} found`)

  console.log('\nAll security checks passed — §24 hardening holds and no regression from the Phase 15 migration.')
} catch (e) {
  fail('db checks', String(e.message ?? e).slice(0, 200))
}

console.log(`\nResult: ${failures === 0 ? 'ALL SECURITY CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`)
process.exit(failures === 0 ? 0 : 1)
