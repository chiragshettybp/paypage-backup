# PayPage audit inventory

Asset and trust-boundary inventory verified against the live tree. This is the
Phase 0 baseline the C1–C19 audit is measured against.

## Stack

- React 19 + TypeScript + Vite 6 (SPA), Tailwind 4, HeroUI 3, TanStack Query 5.
- `react-router-dom` ^7 (upgraded this cycle).
- `@supabase/supabase-js` (Auth, Postgres, Storage, Realtime).
- Razorpay checkout.
- Deno Edge Functions (Supabase) for all trusted server work.
- Tests: Vitest (unit/component), Playwright (E2E, env-gated), SQL regression
  suites (single-transaction, self-seeded, `ROLLBACK`).

## Trust boundaries

| Boundary | Trusted side | Untrusted side | Enforcement |
|---|---|---|---|
| Browser → Postgres | RLS policies + `SECURITY DEFINER` RPCs | anon/authenticated JWT | `auth.uid()`, `is_admin()`, table RLS, function `search_path` |
| Browser → Edge Function | function (service role) | request body/headers | JWT `auth.getUser`, signature verify, server-side pricing |
| Razorpay → `razorpay-webhook` | function | webhook payload | HMAC over raw body |
| Browser → Storage | signed URLs / owner-folder policies | anon/authenticated | bucket policies, private buckets |
| Browser → Admin | admin RPCs | admin token | `is_admin()` then `admin_token_valid()`, PIN-gated, audited |

## Surface inventory

- **Public pages**: landing, `@username` storefront, product/booking pages,
  checkout, `/payment/success`, terms/privacy, 403/404/500.
- **Auth**: signup, login, email verification (no phone OTP), forgot/reset
  password (Supabase Auth).
- **Creator dashboard**: storefront builder, page customization, products,
  sessions/bookings, earnings, withdrawals, clipping.
- **Admin**: payments, payouts/withdrawals, creators, campaigns, reconciliation,
  support, audit log.
- **Edge Functions (9)**: `create-checkout-intent`, `verify-payment`,
  `get-delivery`, `complete-free-purchase`, `create-withdrawal`,
  `razorpay-webhook`, `save-storefront`, `save-page-customization`,
  `backfill-razorpay-fees`.
- **Database**: 41 public tables (RLS on all), 238 `SECURITY DEFINER` functions
  (all set `search_path`), ledger `ledger_entries` append-only.
- **Storage buckets**: `product-files` (private), `support_attachments`
  (private), public asset bucket(s).

## Verified baseline facts

- All 41 public tables have RLS enabled; no `GRANT` to `PUBLIC`; `anon` grants
  form an explicit minimal allowlist.
- All 238 `SECURITY DEFINER` functions set `search_path` (0 missing).
- No raw string-built SQL in Edge Functions.
- No dangerous DOM sinks (`dangerouslySetInnerHTML` / `eval` / `innerHTML =`)
  outside tests.
- No hardcoded secrets; only `VITE_*` public values in client code.
- `.env` / `.env.local` gitignored; only `.env.example` tracked (complete).
- `vercel.json` security headers present and strong.
- Admin auth mature (bcrypt-12, no reuse, HMAC tokens, lockout, audit log).
- Support tables locked down for `anon` (`20261014000001_support_anon_lockdown`).
- `is_admin(uuid)` ambiguity repaired (`20261014000002_is_admin_unambiguous`).

## Deliverables

- `security-controls.md` — canonical C1–C19 definitions + binding rules.
- `security-audit-master.md` — control-by-control status with evidence.
- `findings.csv` — findings register (id, control, severity, status, evidence,
  remediation).
- `threat-model.md`, `authz-matrix.md`, `idor-test-matrix.md`,
  `secrets-inventory.md` — Phase 2 artifacts.
