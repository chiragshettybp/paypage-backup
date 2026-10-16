# Secrets & configuration inventory

## Client (bundled) — public by design

| Name | Exposure | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | public | project URL |
| `VITE_SUPABASE_ANON_KEY` | public | RLS-guarded; safe to ship |
| `VITE_RAZORPAY_KEY_ID` | public | checkout key id |
| `VITE_SITE_URL` | public | auth redirect origin (prod) |
| `VITE_TURNSTILE_SITE_KEY` | public | planned C11 (not set yet) |

No server secret carries a `VITE_` prefix.

## Server-only (Edge Functions / `supabase secrets set`)

| Name | Used by | Exposure | Guard |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | all 9 functions | never client | env read, 500 if missing |
| `RAZORPAY_KEY_SECRET` | create-checkout-intent, verify-payment, backfill | never client | env read |
| `RAZORPAY_WEBHOOK_SECRET` | razorpay-webhook | never client | HMAC verify |
| `RAZORPAY_KEY_ID` | server-side order create | never client | env read |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | functions | platform-provided | env read |
| `ALLOWED_ORIGINS` / `SITE_URL` | CORS allowlist (C7) | server config | env read |
| `BACKFILL_FEES_SECRET` | backfill-razorpay-fees | server | env read |

## Hygiene

- `.env` and `.env.local` are gitignored; only `.env.example` is tracked and it
  documents every key with placeholders.
- Verified via `git ls-files` that no `.env` file is committed.
- No hardcoded secrets found in source.
- Edge Functions fail closed (`500 "Server misconfigured"`) when required env is
  absent.

## Action items

- Set production secrets per function (`supabase secrets set ...`).
- Set `ALLOWED_ORIGINS` (and/or `SITE_URL`) in production so CORS is explicit.
- Rotate `RAZORPAY_WEBHOOK_SECRET` / `SUPABASE_SERVICE_ROLE_KEY` on any suspected
  exposure.
