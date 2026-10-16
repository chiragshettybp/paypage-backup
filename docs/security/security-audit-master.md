# PayPage security audit — master (C1–C19)

Status legend: **Pass** (verified in the live tree), **Fixed** (gap found and
remediated this cycle), **Mitigated** (residual accepted with rationale),
**Open** (action needed, not fully verifiable from the repo), **NOT VERIFIED**
(could not be exercised in this environment).

Canonical control definitions live in `security-controls.md`. Findings with
evidence and remediation live in `findings.csv`.

Verification commands run this cycle:

```
npm run typecheck   # clean
npm run lint        # 0 errors (5 pre-existing react-refresh warnings)
npm run build       # success
npm test            # 102 files, 925 passed, 2 skipped
npm audit           # 0 vulnerabilities
npx vitest run src/test/edge-shared.test.ts src/lib/captcha.test.ts src/components/Turnstile.test.tsx
```

## Matrix

| ID | Control | Status | Evidence |
|----|---------|--------|----------|
| C1 | Row-Level Security | **Pass** | RLS enabled on all 41 public tables; no `GRANT ... TO PUBLIC`; `anon` grants are an explicit minimal allowlist; creator/admin policies verified. |
| C2 | Auth on every protected route | **Fixed** | Every Edge Function resolves the caller from the JWT (`auth.getUser`) or verifies the Razorpay signature; `get-delivery` anonymous mode is payment-id-scoped and PII-free (SEC-003). |
| C3 | Never trust the frontend | **Pass** | Pricing resolved server-side (`resolve_pricing_charge`); identity from JWT never the body; money computed in SQL. |
| C4 | Rate limiting | **Fixed** | `enforceRateLimit` present on config writes (SEC-004); auth endpoints rely on Supabase Auth limits; `razorpay-webhook` intentionally unlimited (provider-sourced, signature-verified). |
| C5 | Sanitize/validate input | **Fixed** | Server-side scheme allowlist for storefront links (SEC-002); page-customization `httpUrlOrNull` (http/https only); bounded string/collection validation throughout. |
| C6 | Parameterized queries | **Pass** | No string-built SQL in Edge Functions; all 238 `SECURITY DEFINER` functions set `search_path`; RPC args parameterized. |
| C7 | Lock down CORS | **Fixed** | No wildcard remains; per-request allowlisted `Access-Control-Allow-Origin` via `serve()` (SEC-001). |
| C8 | Enforce HTTPS | **Pass** | Vercel terminates TLS; `Strict-Transport-Security: max-age=63072000; includeSubDomains`; CSP `upgrade-insecure-requests`. |
| C9 | Prevent IDOR | **Fixed** | Anonymous edge modes no longer leak PII keyed by a URL id (SEC-003, SEC-005); ownership checked on authenticated modes; RLS enforces row ownership. |
| C10 | Disable debug in production | **Pass** | `build.sourcemap: false`; no dev-only routes exposed in prod (`import.meta.env.DEV` gated); no stack traces returned to clients. |
| C11 | CAPTCHA / equivalent | **Fixed (config-gated)** | Cloudflare Turnstile integrated on signup/login/forgot-password (Supabase Auth `captchaToken`) and guest checkout (server verify). Inert unless `VITE_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` are set, so equivalent protections (Supabase Auth limits + endpoint limits + email verification) still apply otherwise (SEC-007). |
| C12 | Log admin actions | **Pass** | Append-only `admin_audit_log` written via `SECURITY DEFINER admin_audit()`; admin writes PIN-gated + audited in the same transaction. |
| C13 | Protect private storage buckets | **Pass** | `product-files`/`support_attachments` private (signed URLs only); writes scoped to owner folders; public read limited to public assets. |
| C14 | Secure admin pages/routes | **Pass** | Admin auth: bcrypt-12, no password reuse, HMAC session tokens, DB-backed lockout; `admin_token_valid()` before any write; `is_admin(uuid)` ambiguity repaired. |
| C15 | Update vulnerable deps | **Fixed** | `react-router-dom` upgraded to ^7 (7.18.x); `npm audit` reports 0 vulnerabilities (SEC-006). |
| C16 | AI-assisted security review | **Pass** | This cycle: static review of DB/RLS/Edge Functions/Storage/deployment + targeted fixes with regression tests. |
| C17 | Security headers | **Pass** | CSP (`object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, no script `unsafe-inline`), HSTS, COOP, CORP, Referrer-Policy, Permissions-Policy (SEC-010); dynamic edge responses `Cache-Control: no-store` (SEC-009). |
| C18 | Verify Razorpay webhook signature | **Pass** | `razorpay-webhook` verifies HMAC over the raw body with `RAZORPAY_WEBHOOK_SECRET` before any mutation. |
| C19 | Protect secrets & config | **Open** | Only the anon key reaches the client; `.env` gitignored, `.env.example` complete; Edge Functions fail closed when secrets are missing. Remaining work is operational secret provisioning (SEC-008). |

## Changes made this cycle

- **C7** — rewrote `supabase/functions/_shared/http.ts` (no `*`, per-request
  allowlisted CORS, `serve()` wrapper, `Vary: Origin`), pure policy extracted to
  `_shared/corsPolicy.ts`; all 9 functions migrated from `Deno.serve` to `serve`.
- **C5** — pure `_shared/url.ts` `safeLinkOrNull`, applied in `save-storefront`.
- **C9/C2** — removed `buyer_email` from `verify-payment`; gated it in
  `get-delivery` to authenticated mode; UI made null-safe.
- **C4** — rate limits added to `save-storefront`, `save-page-customization`.
- **C9/C17** — `Cache-Control: no-store` on shared `json()`.
- **C15** — `react-router-dom` upgraded to ^7; 0 audit findings.
- **C11** — config-gated Cloudflare Turnstile: client `src/lib/captcha.ts` +
  `src/components/Turnstile.tsx` (wired into signup/login/forgot-password and
  guest checkout), server `_shared/turnstile.ts` (verified in
  `create-checkout-intent` + `complete-free-purchase`), CSP allowlisted.
- **Tests** — `src/test/edge-shared.test.ts` (C7 policy, C5 sanitizer),
  `src/lib/captcha.test.ts`, `src/components/Turnstile.test.tsx`.

## Not verifiable here (NOT VERIFIED)

- SQL regression suites (`supabase/tests/`) and Playwright E2E require Supabase
  credentials / a provisioned project and were not run.
- C11 Turnstile is implemented and unit-tested but a live solve/verify against
  Cloudflare needs real keys; C19 production secret provisioning is operational.
  Both are configured by setting the documented env/secret values.
