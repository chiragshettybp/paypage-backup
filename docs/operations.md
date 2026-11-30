# PayPage — Operations Runbook (Backups, DR, Incident Response, Release)

Status: **operational guidance, partially externally-verified.** Everything
marked `[ENV]` depends on the live Supabase/Vercel projects and cannot be
confirmed from this repository — confirm it in the dashboards before go-live.

Source-of-truth note: this document is written from the migrations and scripts
in the tree. Where behaviour is enforced by code it is cited; where it is a
platform capability it is marked `[ENV]`.

## 1. What the repo does and does not own

| Concern | Owner | Evidence |
|---|---|---|
| Database backups / PITR | Supabase platform `[ENV]` | No backup config exists in-repo; `grep` for `backup`/`restore`/`PITR` in `supabase/` finds only unrelated ledger "restore balance" comments and the one-off `20261011000000_dev_test_cleanup.sql` (dev test-data cleanup with a manual JSON snapshot noted at its line 22). |
| Scheduled DB jobs | `pg_cron` in the DB | Exactly one job exists today: `expire-stale-checkout` every 5 min (`supabase/migrations/20260919000015_expire_stale_checkout.sql:108`, `cron.schedule('expire-stale-checkout', '*/5 * * * *', …)`). It only flips in-flight payments/orders/bookings older than 30 min to `failed`. |
| App deploys | Vercel `[ENV]` | `vercel.json` (static SPA + security headers + SPA rewrite). |
| Migrations + Edge Functions | Supabase `[ENV]` | `scripts/deploy.ps1` runs `npx supabase db push`, then `npx supabase functions deploy <name>` for every directory under `supabase/functions/` except `_shared`. |
| Ledger integrity sweep | App (manual) | `admin_run_reconciliation()` RPC, triggered from the admin Reconciliation page. **Not scheduled.** |

## 2. Backups and disaster recovery

### 2.1 Current posture

- The database is the single money record (the ledger). There is **no
  repo-level backup job**; durability relies entirely on the Supabase plan.
  `[ENV]` confirm the project is on a plan with **daily automated backups** and,
  for a payments system, enable **Point-in-Time Recovery (PITR)**.
- Storage buckets (`product-files`, `avatars`, `storefront-images`,
  `clip-banners`, `page-assets`, `support-attachments`) are **not** covered by
  Postgres PITR. `[ENV]` decide and document a storage-copy policy if buyer
  deliverables (`product-files`) loss is unacceptable.

### 2.2 Targets to agree (fill in per environment)

| Metric | Proposed | Notes |
|---|---|---|
| RPO (max data loss) | ≤ 5 min with PITR; ≤ 24 h with daily-only `[ENV]` | The ledger is append-only, so PITR to a point before a bad migration/bug is the recovery primitive. |
| RTO (time to restore) | ≤ 1 h `[ENV]` | Restore = PITR + redeploy app + re-point Edge Functions. |
| Backup retention | ≥ 30 days `[ENV]` | The public Privacy page promises a "rolling 30 days" for backups (`src/features/legal/pages/PrivacyPage.tsx:277-291`). Keep this consistent. |

### 2.3 Restore drill (run at least quarterly, record the result)

1. `[ENV]` In the Supabase dashboard, restore the project (or clone to a
   scratch project) to a chosen timestamp.
2. Verify the ledger invariant on the restored copy — run the read-only
   financial audit against the restored DB:
   `node scripts/finance-audit.mjs` (asserts `balance_after = round(balance_before + amount, 2)`, one sale credit per paid order, no orphan/duplicate credits, and constraint presence).
3. `[ENV]` Run the regression suites against the restored project:
   `node supabase/tests/run-regression.mjs supabase/tests/financial_core_regression.sql`
   (plus the other `*_regression.sql`). They are single-transaction and end in
   `ROLLBACK`, so they are safe to run on a restored copy.
4. Run a reconciliation sweep (`admin_run_reconciliation()`) and confirm the
   findings match the expected set.
5. Record: timestamp restored to, wall-clock time to restore, findings, and any
   drift. Update RTO/RPO if reality differs.

> Verification gap: this drill has **not** been executed because the live
> project credentials are not available in this workspace. It is a required
> pre-go-live activity, not a completed one.

## 3. Monitoring and alerting

### 3.1 What exists in-app

- **Realtime invalidation registry** (admin): `ADMIN_REALTIME_WATCHED_TABLES`
  (18 tables) plus per-table notices (`src/features/admin/hooks/useAdminRealtime.ts`,
  `src/features/admin/lib/invalidation.ts`).
- **Creator realtime notices**: finance + clip tables (`src/features/finance/hooks/useCreatorRealtime.ts`, `src/features/finance/realtime.ts`).
- **Aged-item alerts** surfaced on the admin Overview: aged payment (24 h) and
  aged-approved-withdrawal (7 d) thresholds (`docs/release.md:92-93`).
- **Reconciliation page**: run a sweep; open findings by kind/severity are shown
  (`src/features/admin/reconciliation/pages/ReconciliationPage.tsx`).
- **Error/health channel**: `src/lib/observability.ts` buffers + redacts. It
  sends **nothing** unless the operator sets `VITE_TELEMETRY_ENDPOINT`
  (currently unset — see `docs/analytics.md`).

### 3.2 Recommended cadence (not yet automated)

- **Daily**: run `admin_run_reconciliation()` and review open findings. Today
  this is a manual admin action; consider a `pg_cron` job or an external
  scheduler that calls the RPC and alerts on non-empty findings.
- **Monthly**: `scripts/finance-audit.mjs` and `scripts/admin-security-audit.mjs`
  against production (read-only).
- **On every deploy**: the CI gates (`.github/workflows/ci.yml`) plus the
  pre-flight checklist in `docs/release.md:71-81`.

> Gap: reconciliation is **detection-only and manual**. Nothing alerts an
> operator that findings exist without a human opening the page.

## 4. Incident response

### 4.1 Severity

| Sev | Definition | Examples |
|---|---|---|
| SEV1 | Money is wrong or the site is down | ledger mismatch, duplicate debits/credits, checkout dead, payout double-send |
| SEV2 | A core flow is degraded | webhook failures, delivery links broken, reconciliation won't complete |
| SEV3 | Cosmetic / single-user | UI bug, one support ticket stuck |

### 4.2 First moves (any severity)

1. **Capture the correlation id.** Every request has one (`supabase/functions/_shared/logging.ts` — `x-request-id`), returned on responses and in each structured log line. A buyer can quote it; support can grep it.
2. **Do not hand-edit the ledger.** The ledger is append-only and reconciles
   from code. Corrections go through the audited tooling (§4.3).
3. **For SEV1 money**: freeze the affected action (e.g. temporarily raise the
   withdrawal rate limit to 0 to stop new reservations), then reconcile.

### 4.3 Correction tools (all PIN-gated + audited, atomic)

- **Reconciliation resolve**: `admin_resolve_reconciliation_finding` requires a
  ≥10-char reason + valid admin PIN; eligible kinds auto-restore through the
  existing guarded engines (capture_coverage → refund, orphan_payments → fail,
  fee_snapshot → recompute), everything else resolves as a manual note
  (`supabase/migrations/20260926000000_admin_reconciliation.sql`).
- **Admin refund**, **withdrawal reject** (appends `withdrawal_reversal`),
  **fee recompute** — each writes an `admin_audit_log` row in the same
  transaction.
- There is **no** free-form ledger-edit tool by design.

### 4.4 Rollback

- **App**: Vercel → promote the previous deployment (`[ENV]`).
- **DB**: migrations are forward-only in normal operation. Roll back by PITR
  (§2.3) to before the offending migration, then redeploy the matching app.
  Test any reverting migration on a clone first.

### 4.5 Communications

- Creator-facing status: the public Status page is a **static** route
  (`/status`, `src/features/legal/pages/StatusPage.tsx`) — it is not wired to
  live uptime. `[ENV]` if you need real status, point an external status
  service at the app.
- Support channel is in-app tickets (see `docs/support.md`) plus
  `paypageapp@yahoo.com` (per the legal pages).

## 5. Release checklist

The canonical, detailed checklist is `docs/release.md` (§6 "Migration and
pre-flight checklist before prod promotion"). The enforced gates are:

- `npm run typecheck` — clean
- `npm run lint` — 0 errors (5 known `react-refresh` warnings)
- `npm test` — Vitest green
- `npm run build` — green
- `npm run check:edge` — all Edge Functions parse + follow the shared
  `serve()` / structured-logging contract
- SQL regression suites for anything touching finance/clipping/reconciliation
  (`node supabase/tests/run-regression.mjs supabase/tests/<suite>.sql`)
- `scripts/admin-security-audit.mjs` and `scripts/finance-audit.mjs`

Deploy: `scripts/deploy.ps1` (or `-SkipMigrations` / `-SkipFunctions` to scope
it). Production deploys are **manual** by design — CI never deploys.

## 6. Secrets

- Frontend env in `.env` (gitignored): `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_ANON_KEY`, `VITE_RAZORPAY_KEY_ID` — all public-by-design.
- **Never** commit the service-role key or `RAZORPAY_KEY_SECRET`. Fetch the
  service role on demand (`supabase projects api-keys --project-ref <ref>`).
- Admin PIN is hashed (bcrypt cost 12) and gates all FIN/SEC writes; tokens
  expire per `admin_pin_expiry_minutes` (default 10 min).

## 7. Open operational gaps (track to close)

| # | Gap | Impact |
|---|---|---|
| O1 | No verified backup/PITR configuration `[ENV]` | Cannot guarantee RPO/RTO. |
| O2 | Restore drill never executed `[ENV]` | Recovery is untested. |
| O3 | Reconciliation is manual, not scheduled/alerts | Silent money drift possible between sweeps. |
| O4 | `audit_retention_days` stored but **not enforced** (`20260927000000_admin_settings.sql:42` — "Configured, not yet enforced.") | Audit log grows unbounded; the retention promise is not met by code. |
| O5 | No account-deletion/erasure implementation (see `docs/privacy.md`) | Privacy promises are not backed by code. |
| O6 | No storage-backup policy for buyer deliverables `[ENV]` | `product-files` loss is unrecoverable via DB PITR. |
| O7 | `VITE_TELEMETRY_ENDPOINT` unset | No error visibility in production (`docs/analytics.md`). |
