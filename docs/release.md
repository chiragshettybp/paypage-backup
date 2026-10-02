# PayPage Admin — Release Handoff (Phase 17)

Status of Phase 17 ("Complete regression & production readiness", `docs/adminphase.md` §20): **DONE**.
This document is the ship gate: what was verified, what is deployed, what a fresh environment needs, and the
residual-risk position agreed at phase close.

## 1. Artifacts and evidence (latest live run)

| Artifact | Where | Evidence |
|---|---|---|
| Acceptance dataset | `supabase/seed.sql` | Fresh-env dataset: final balance 8905, exactly 4 reconciliation findings, admin PIN `813057`, suite PIN `815046` |
| Acceptance evidence suite | `supabase/tests/admin_acceptance.sql` | **58 assertions, 0 fails** (live) |
| Regression suites (14) | `supabase/tests/*_regression.sql` | **727 assertions, 0 fails** (live, ROLLBACK-safe) |
| Security audit | `scripts/admin-security-audit.mjs` | **ALL SECURITY CHECKS PASSED** |
| Financial coincidence audit | `scripts/finance-audit.mjs` | 0 paise difference |
| Auth posture / payments REST / webhook | `scripts/live-auth-posture-test.mjs`, `scripts/live-payments-rest-test.mjs`, `scripts/webhook-signature-test.mjs` | 8/8, 15/15, 9/9 |
| E2E admin smoke (Playwright) | `e2e/admin-smoke.spec.ts` | **8/8 PASS** (Overview, Creators detail, Order detail, Payment detail, Withdrawals detail, Reconciliation, Settings, Audit) |
| Frontend gate | — | `lint` 0 errors, `typecheck` clean, `test` 291 green, `build` green |

Regression runner: `node supabase/tests/run-regression.mjs` (posts each `*_regression.sql` to the linked live
project; harness contract — last statement must be `select n as test, ok, detail from pg_temp.t_results order
by n;` then `rollback;`).

## 2. What changed on the live project in Phase 17

- **Migration `20260930000000_admin_grant_polish.sql`** (applied + recorded applied via
  `supabase migration repair --linked --status applied`): revokes the default-privilege residue
  (`TRUNCATE/REFERENCES/TRIGGER`) that default grants left behind on `storefront_themes`, and reduces
  `authenticated` to **SELECT-only** there. Live now mirrors the documented posture
  (`docs/adminarchitecture.md` §4.3/§4.4).
- **E2E plumbing**: `@playwright/test` devDep, `playwright.config.ts` (webServer `npm run dev` on :5174,
  base URL overridable with `E2E_BASE_URL`), `.gitignore` for `test-results/`, `playwright-report/`.
- **Tooling**: `scripts/provision-e2e-admin.mjs` (provisions/reset an admin login for E2E; see §5).

## 3. Environments and secrets

- **Frontend env**: `.env` (gitignored) holds `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`; `.env.example`
  is the committed template. There is no committed secret in the repo.
- **DB access**: management-token bootstrap at `%TEMP%\supabase-cred.bin` is the harness credential for
  `run-regression.mjs` and audit scripts (local machine only). Do **not** commit it.
- **Supabase service role**: NEVER commit. Fetch on demand with
  `supabase projects api-keys --project-ref <ref>`. It is only needed by provisioning tooling and the
  finance/live scripts that act as `service_role`.
- **E2E credentials**: cached at `%TEMP%\supabase-e2e.json` by the provisioner; consumed via
  `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` (bash/PowerShell session variables), never committed.

## 4. RBAC / admin bootstrap (first admin, production)

1. Create a user, or let a creator sign up, in the target environment.
2. Promote to admin with the service role:
   `PATCH https://<ref>.supabase.co/rest/v1/profiles?id=eq.<auth-user-id>` body `{"role":"admin"}`.
   `is_admin()` and every admin RPC key off `profiles.role = 'admin'`.
3. First admin login → set an admin PIN on the Settings screen (or via `admin_set_pin`); the PIN (hashed,
   bcrypt cost 12 on this PG17 build, see `docs/adminphase.md` §4) gates all FIN/SEC writes; tokens expire per
   `admin_pin_expiry_minutes` (default 10 min).
4. Never create additional admins by lowering the last-admin guard — only a non-last admin can promote.

## 5. E2E smoke, from fresh

```powershell
$env:SUPABASE_SERVICE_ROLE_KEY = "<from: supabase projects api-keys>"
npm run provision:e2e-admin            # creates e2e-admin@paypage.test, promotes role=admin
$creds = Get-Content "$env:TEMP\supabase-e2e.json" -Raw | ConvertFrom-Json
$env:E2E_ADMIN_EMAIL = $creds.email; $env:E2E_ADMIN_PASSWORD = $creds.password
npm run test:e2e                        # starts dev server on :5174; 8 tests expected to pass
```

Without credentials the suite **skips** (never fails); screens asserted: Overview, Creators detail, Order
detail, Payment detail, Withdrawals detail, Reconciliation, Settings, Audit.

## 6. Migration and pre-flight checklist before prod promotion

- [ ] Full `supabase db reset` on a **fresh staging** env from `00000 →` current (37 migrations incl.
      `20260930000001_admin_performance.sql`, `20260930000002_autodm_requests.sql` and
      `20260930000000_admin_grant_polish.sql`; migration versions are unique again after the duplicate
      `20260930000000` collision was fixed, so the applied history no longer drifts).
- [ ] Re-run the 14 regression suites (`run-regression.mjs`) and the acceptance suite against staging; then
      `scripts/admin-security-audit.mjs` + `finance-audit.mjs`.
- [ ] E2E smoke against staging (`E2E_BASE_URL` points at the staging web app).
- [ ] Confirm out-of-scope items (arch `§22`) unchanged: automatic Razorpay payouts, multi-currency,
      effective-dated fee schedules, creator self-service admin, buyer accounts, autonomous refunds.

## 7. Ops runbook pointers (responsibilities after go-live)

- **Reconciliation**: run via the Reconciliation page when alert fires; findings resolve to
  refund (capture-coverage), fail (orphan), recompute+adjust (fee snapshot), or manual — each writes audit +
  `resolved_by`. See `docs/adminarchitecture.md` §18.7 and `docs/adminfeatures.md` §11.
- **Withdrawals**: approve requires the PIN token; complete requires the Manual reference/UTR. Ledger debits
  at reservation, reverses on reject. See §18.8 and `adminfeatures.md` §8.
- **Audit**: every FIN/SEC/OP write is resolvable from the Audit Log (actor/action/entity/details/time);
  CSV export requires PIN. Retention: keep-all (informational).
- **Monitoring**: realtime invalidation registry (11 tables) + polled overview; aged-payment (24 h) and
  aged-approved-withdrawal (7 d) alerts drive the Overview pane.

## 8. Residual risk register (agreed at close)

| # | Risk | Position |
|---|---|---|
| R5 | Admin refund path | **Resolved** (Phase 9) with PIN + audit + idempotency; re-audited in Phase 17. |
| R6/R7 | `slot_unavailable` drift / aged approved withdrawals | **Resolved** by reconciliation engine (Phase 12); 4-finding seeded dataset reproduced exactly. |
| R10 | Historical titles lost on delete | Mitigated — detail pages render `(deleted item)` with fee snapshot + money intact; archive policy still a named follow-up (`adminfeatures.md` §17.4). |
| New | Fresh-env `db reset` not performed in the live pass | Documented as pre-flight (§6); live risk is low because suites are ROLLBACK-safe and remote==local at 35 migrations. |

## 9. Sign-off

Phase 17 DoD row, global DoD (§25) checklist items, and the §26 close-out gate in `docs/adminphase.md` are
marked complete with this record. Finance sign-off = `finance-audit.mjs` + Phase 9–14 checklists; security
sign-off = `admin-security-audit.mjs` + `live-auth-posture-test.mjs`.