# PayPage — Analytics & Cost

Status: **audit record.** PayPage ships **no behavioural analytics** on purpose;
the only client telemetry is an opt-in error/health channel that is currently
**off**. Cost tooling is limited to correctness audits, not spend monitoring.

## 1. Analytics / telemetry

- **No analytics SDK** is declared or imported (no PostHog, Plausible, GA,
  Segment, Mixpanel, Sentry, Datadog). No analytics `<script>` in `index.html`.
- **Error/health only** — `src/lib/observability.ts`. Header verbatim: *"We
  deliberately do NOT ship an analytics SDK … this module is an error/health
  channel only."* It:
  - buffers up to 50 redacted records in memory,
  - mirrors to `console` only in `DEV`,
  - sends **nothing** unless `VITE_TELEMETRY_ENDPOINT` is set
    (`observability.ts:40-41,175-193`),
  - redacts emails, long digit runs (keeps last 4), JWTs/Supabase keys, Bearer
    tokens, `key=secret` pairs,
  - is installed at startup (`src/main.tsx`) and fed by `ErrorBoundary` and the
    React Query caches (`src/lib/queryClient.ts`).
- **Current setting**: `VITE_TELEMETRY_ENDPOINT` is **unset** (documented as
  commented-out in `.env.example`; not present in `.env`). So in production the
  app records **no** error telemetry anywhere — errors are only visible to the
  affected user (support ref in the error boundary).

**Gap A1**: production error visibility is off. Set `VITE_TELEMETRY_ENDPOINT`
to a collector to close it. Privacy note: enabling it sends redacted health
data only — keep the Privacy page's "error reporting identifier" wording
consistent.

## 2. Cost / correctness tooling

- **`scripts/finance-audit.mjs`** (read-only) — an independent integer-paise
  oracle for `platform_fee_split` plus live ledger-integrity SELECTs (ledger
  invariant, one sale credit per paid order, no orphan/duplicate credits,
  gateway fee parity, guard constraints). Exits non-zero on any failure. This
  is a **correctness** audit, not a spend report.
- **`src/features/admin/benchmark/pages/BenchmarkPage.tsx`** — **dev-only**
  latency harness (compiled out of production via `import.meta.env.DEV` in
  `AdminPage.tsx`). Times admin list RPCs against budgets mirroring
  `supabase/tests/admin_performance_regression.sql`. Not cost.
- **Admin `admin_profit`** (SQL, `20260929000001_fix_admin_profit.sql`) —
  platform economics: `profit = (commission + transaction_fee) − gateway_fee`,
  using the actual recorded Razorpay fee where available, else the configured
  default rate. Explicitly "DERIVED / estimate-labeled; never drives payouts."

## 3. Quotas / limits

### 3.1 Rate limiting (application-level, distributed)

`supabase/functions/_shared/ratelimit.ts` + `20261010000001_security_rate_limits.sql`:
a shared Postgres fixed-window counter (`security_rate_limits`) with SHA-256
keyed buckets; `SECURITY DEFINER`, granted to `service_role` only; returns a
429 with `Retry-After`.

| Edge function | Bucket key | Max / window |
|---|---|---|
| create-withdrawal | `user:<id>` | 5 / 600 s |
| verify-payment | `payment:<id>` | 120 / 60 s |
| get-delivery (auth) | `user:<id>` | 60 / 60 s |
| get-delivery (anon) | `payment:<id>` | 60 / 60 s |
| create-checkout-intent | client+buyer | 30 / 60 s |
| complete-free-purchase | client+buyer | 15 / 60 s |
| save-storefront | `user:<id>` | 60 / 60 s |
| save-page-customization | `user:<id>` | 60 / 60 s |

**Login / password-reset / email-verification** limits are **not** in app code
— they must be set in the Supabase dashboard (Auth → Rate Limits). This is
called out in the migration header and is `[ENV]` to verify.

### 3.2 Storage limits

Buckets and `file_size_limit`: `product-files` 100 MB (private); `avatars`,
`product-thumbnails`, `storefront-images`, `clip-banners`, `page-assets` 5 MB
(public); `support-attachments` 10 MB (private). Client mirrors the support
limit from settings.

### 3.3 Edge runtime

No `maxDuration`/memory/concurrency configured in code; `_shared/http.ts` only
wraps `Deno.serve` with CORS + request logging.

## 4. Cost configuration and gaps

- **Configured**: `platform_settings.commission_rate` default **8 %** and
  `razorpay_fee_rate` default **2.4 %** (fallback when the actual fee is not
  recorded).
- **Gaps**:
  - No Supabase/Vercel/Razorpay **spend caps or billing alarms** anywhere.
  - **No `npm audit` (or equivalent) gate** in CI
    (`.github/workflows/ci.yml` runs typecheck/lint/test/build/check:edge only).
  - No usage/cost dashboard beyond `admin_profit`.
  - `[ENV]` Supabase plan limits (DB size, bandwidth, Edge invocations,
    Realtime concurrent connections) and Razorpay pricing are external and must
    be reviewed in the dashboards.

## 5. Summary

| Area | State |
|---|---|
| Product analytics | None (intentional) |
| Error telemetry | Implemented but **disabled** (endpoint unset) — Gap A1 |
| Correctness audit | `finance-audit.mjs` (read-only) |
| Rate limiting | App-level yes; Auth-level dashboard-only `[ENV]` |
| Storage caps | Set per bucket |
| Spend controls | **None** — Gap A2 |
| Dependency audit gate | **None** — Gap A3 |
