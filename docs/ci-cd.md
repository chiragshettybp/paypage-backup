# PayPage — CI/CD, Quality Gates & Change Reliability

This document is the operational reference for how a change travels from a
developer's machine to production: which gates run where, how to run them
locally, how migrations move, and how a release is rehearsed, gated and
verified. It complements `docs/release.md` (the Phase 17 ship record) and
`docs/regressiontest.md` (the live SQL suites).

The goal is that an automated agent or a human cannot ship a change that would
have been caught by a gate a machine can run.

## 1. Gate map

`npm run verify` runs every web gate locally in one shot:

```
typecheck · lint · test · build · check:edge · check:migrations ·
check:env-example · check:bundle-secrets
```

| Gate | Local command | CI job (`.github/workflows/ci.yml`) | Blocks what it catches |
|---|---|---|---|
| Types | `npm run typecheck` | `web` | TS errors before they reach Vite |
| Lint | `npm run lint` | `web` | unused code, hook/rule violations |
| Migrations valid/ordered/non-destructive | `npm run check:migrations` | `web` | duplicate/out-of-order versions, empty files, merge markers, `DROP DATABASE`/`DROP SCHEMA`/bare `TRUNCATE` |
| `.env.example` parity | `npm run check:env-example` | `web` | a var the code reads but the template never documents |
| Unit/component tests | `npm test` | `web` | regressions in pure logic and components |
| Build | `npm run build` | `web` | bundling/type failures Vite surfaces only at build |
| No server-only secret in bundle | `npm run check:bundle-secrets` | `web` | `service_role` or a private key reaching `dist/` |
| Edge functions parse + logging policy | `npm run check:edge` | `edge` | syntax errors and missing structured logging |
| Credential-free e2e | `npx playwright test e2e/smoke.spec.ts e2e/seo-a11y.spec.ts` | `e2e` | blank auth pages, dead error routes, broken SEO/landmarks |
| Prod dependency audit | `npm audit --omit=dev --audit-level=high` | `deps` | high/critical advisories in shipped deps |

CI runs on every push and pull request. `concurrency` cancels superseded runs.

## 2. The check scripts (`scripts/`)

| Script | What it does | Exit codes |
|---|---|---|
| `validate-migrations.mjs` | Every `supabase/migrations/*.sql` matches `YYYYMMDDHHMMSS_snake_name.sql`, versions are unique and sort in filename order, files are non-empty, no unresolved merge-conflict markers, and no statement-level destructive op (`DROP DATABASE`, `DROP SCHEMA`, bare `TRUNCATE`). Routine schema edits (`drop column`, `drop constraint`, `drop policy`) are allowed — they are reviewed, data-preserving forward migrations. | `0` ok, `1` findings |
| `check-env-example.mjs` | Scans the code for `import.meta.env.VITE_*` and Edge `Deno.env.get(...)` reads and asserts each is documented in `.env.example`. | `0` ok, `1` undocumented |
| `validate-env.mjs` | Deploy preflight. `--mode=build` (frontend), `--mode=edge` (functions), `--mode=smoke` (post-deploy). Reads a `--file=.env` or the process env; **never prints values**, only `set`/`MISSING`. | `0` ok, `1` missing, `2` bad usage |
| `scan-bundle-secrets.mjs` | Recursively scans built `dist/` text assets for server-only secret indicators (`service_role`, private-key headers). Deliberately does **not** flag the Supabase anon key — it is a public JWT by design. Requires a prior `build`. | `0` clean, `1` leak, `2` no dist |
| `post-deploy-smoke.mjs` | Hits the deployed origin: 8 SPA routes return 200, `robots.txt`/`sitemap.xml` are served, and security headers from `vercel.json` are present. Reads `SMOKE_BASE_URL` (or `E2E_BASE_URL`). | `0` pass, `1` failure, `2` no base URL |
| `run-sql-regression.mjs` | Runs every `supabase/tests/*.sql` suite (optional `SUITE_FILTER`/filename substring) against `SUPABASE_PROJECT_REF` via the management API and exits non-zero if any assertion fails. Token from `SUPABASE_MANAGEMENT_TOKEN` or the local temp-file bootstrap. Never prints the token; never defaults to production. | `0` all pass, `1` a suite failed, `2` setup error |
| `write-build-env.mjs` | Release-only helper: writes a `.env` from the Vite build vars present in the process environment (values never printed). | `0` |

`validate-env.mjs` is a **deploy** gate, not a CI gate: CI builds with inert
placeholder env on purpose (no secrets in the push path).

## 3. Environment variables

- `.env.example` is the committed template and the single source of truth for
  the frontend (`VITE_*`) and Edge (`SUPABASE_*`, `RAZORPAY_*`, …) variables.
  `npm run check:env-example` fails if code reads a var the template omits.
- Real values live in `.env` (gitignored) locally, and in the host's
  environment settings (Vercel) or Supabase function secrets in a deployment.
- `check:bundle-secrets` guarantees no server-only secret is ever baked into the
  client bundle. Server secrets (`RAZORPAY_KEY_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`,
  `RAZORPAY_WEBHOOK_SECRET`, `BACKFILL_FEES_SECRET`, `TURNSTILE_SECRET_KEY`)
  must never be prefixed `VITE_`.

## 4. Migration workflow

Migrations are **append-only and forward-only**.

1. Create `supabase/migrations/YYYYMMDDHHMMSS_snake_name.sql` with the next
   timestamp. Never edit or renumber an applied migration.
2. No statement-level destructive op (`DROP DATABASE`, `DROP SCHEMA`, bare
   `TRUNCATE`) — `check:migrations` blocks those in routine CI. Removing a
   column/constraint is allowed but must be a *reviewed, data-preserving*
   forward migration (backfill → switch readers → drop), never a routine drive-by.
3. `npm run check:migrations` runs in CI on every push.
4. Apply to staging first: `supabase db push` against the staging ref
   (`scripts/deploy.ps1`), or reset a fresh staging project from `00000` and run
   the SQL suites (`docs/regressiontest.md`).
5. Apply to production only as a **reviewed, manual** step — never from CI, never
   automatically on merge. `release.yml` explicitly does not push migrations.

## 5. Release flow

Releases are manual and Environment-gated (`.github/workflows/release.yml`,
`workflow_dispatch` only). Bind the `staging` and `production` GitHub
Environments to required reviewers so production cannot ship unattended.

Jobs:

- **`verify`** — full build gates, `check:migrations`, `check:env-example`,
  `check:bundle-secrets`, then materialises `.env` from the Environment's
  secrets and runs `validate-env.mjs --mode=build` before building. Fails loudly
  if a required frontend var is missing for that Environment.
- **`deploy_frontend`** (opt-in, `deploy_frontend=true`) — `npx vercel deploy`
  via `VERCEL_TOKEN`; `--prod` for the `production` environment. The default
  path is Vercel's Git integration (preview on push, promote to production); the
  CLI path exists for an explicit, auditable deploy.
- **`deploy_backend`** (opt-in, `deploy_backend=true`) — deploys every
  `supabase/functions/*` except `_shared` via the Supabase CLI. Migrations are
  not applied here.
- **`smoke`** — runs `post-deploy-smoke.mjs` against `vars.RELEASE_BASE_URL`.

Required per-Environment configuration:

| Kind | Name | Used by |
|---|---|---|
| var | `RELEASE_BASE_URL` | `verify` (`VITE_SITE_URL`), `smoke` |
| secret | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_RAZORPAY_KEY_ID` | `verify` build |
| secret | `VITE_SITE_URL`, `VITE_TURNSTILE_SITE_KEY`, `VITE_TELEMETRY_ENDPOINT` (optional) | `verify` build |
| secret | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` | `deploy_backend` |
| secret | `VERCEL_TOKEN` (+ `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`) | `deploy_frontend` |

Staging rehearsal: dispatch `environment=staging` with `deploy_backend=true` and
`run_smoke=true`, apply pending migrations manually, then run the live SQL
suites (`sql-regression.yml`, target `staging`) and the credentialed Playwright
journeys against staging. Production promotion runs the same workflow with
`environment=production`.

## 6. Post-deploy smoke

`scripts/post-deploy-smoke.mjs` is the last line of defence: it asserts the
deployed origin serves the SPA shell on the eight public routes, that
`robots.txt`/`sitemap.xml` are reachable, and that `vercel.json`'s security
headers are actually present at the edge. Run it any time:

```powershell
$env:SMOKE_BASE_URL = "https://paypageapp.vercel.app"
npm run smoke
```

It never silently passes: with no base URL it exits `2` and tells you to set one.

## 7. Recovery and forward-fix

- **Bad frontend deploy:** promote the previous Vercel deployment (Vercel keeps
  immutable deployments); no database work needed.
- **Bad Edge Function:** redeploy the previous version of that function
  (`npx supabase functions deploy <fn> --project-ref <ref>` from the prior
  commit).
- **Bad migration:** there is no auto-rollback (migrations are forward-only).
  Revert with a **new** audited migration that undoes the change, after
  reconciling any rows it touched. This is why migrations are reviewed manually
  and never auto-applied.
- **Secret leak:** rotate the secret in the provider (Supabase/Razorpay), update
  the host's env, redeploy. `check:bundle-secrets` prevents the client-bundle
  class of leak on the next push.

## 8. What this pipeline does not cover

Honest gaps — these need a live environment and are **not** verified by CI:

- **SQL regression suites** (`supabase/tests/*.sql`) need
  `SUPABASE_PROJECT_REF` + a management token and hit a real project; run them
  via the manual `sql-regression.yml` workflow (target `staging`, then
  `production`) or `npm run regression:sql` locally. The developer runner
  `supabase/tests/run-regression.mjs` prints a `FAILS n` line but exits `0`;
  `scripts/run-sql-regression.mjs` is the gate that runs every suite and exits
  non-zero on failure.
- **Credentialed Playwright journeys** (checkout, delivery, withdrawals, admin
  PIN) are env-gated and skip without a provisioned user; a skip is not a pass.
- **Edge Function typechecking** — Deno is not on CI runners, so
  `check:edge` only parses and checks the logging contract.
- **Live payment/webhook/auth-posture scripts** require provider credentials.
- **Backups/PITR** are Supabase-platform settings, not code.
