# PayPage threat model

Scope: the public site, auth/onboarding, creator dashboard, storefront builder,
checkout + payments, digital delivery, bookings, earnings/withdrawals, admin,
and the Supabase (Postgres/RLS/Edge Functions/Storage) backend.

## Assets

- Money records: `ledger_entries`, withdrawals, payouts, refunds.
- Buyer PII: buyer email, order/booking details.
- Creator accounts and storefronts.
- Admin capability and the admin audit log.
- Private product files and support attachments.
- Secrets: service role key, Razorpay key secret, webhook secret.

## Actors

- Anonymous visitor (public storefront, checkout, payment status).
- Authenticated creator (owner of their data).
- Admin (elevated, PIN-gated).
- External: Razorpay (webhooks), Supabase (platform).

## Trust boundaries & data flow

```
browser ──(JWT)──► Edge Function ──(service role)──► Postgres (RLS/RPC)
   │                     ▲
   │                     └── Razorpay webhook (HMAC)
   └──(anon)──► Postgres (RLS only) ; Storage (signed URLs)
```

## STRIDE-style threats and controls

| Threat | Vector | Control |
|---|---|---|
| Spoofing | forged JWT / client-supplied identity | JWT `auth.getUser`; identity never read from body (C2/C3) |
| Tampering | client-set price/amount/rate | server-side pricing + RPC args; no client amounts (C3/C6) |
| Repudiation | admin denies an action | append-only `admin_audit_log` in the same tx (C12) |
| Info disclosure | cross-origin read of JSON | allowlisted CORS, no wildcard (C7); PII-free anonymous modes (C9) |
| Info disclosure | private files leaked | private buckets + signed, expiring URLs (C13) |
| DoS / abuse | form/endpoint flooding | rate limits on auth + write endpoints (C4); CAPTCHA planned (C11) |
| Elevation of privilege | horizontal IDOR via guessed id | RLS ownership + `is_admin()`; anonymous modes PII-free (C1/C9) |
| Elevation of privilege | admin action without PIN | `is_admin()` then `admin_token_valid()`, PIN-gated (C14) |
| Injection | SQL/`search_path` hijack | parameterized RPCs, `search_path` pinned on all SECURITY DEFINER fns (C6) |
| Injection | stored XSS via user links | server-side scheme allowlist + render-side `safeUrl` (C5) |
| Replay | replayed payment webhook | HMAC signature verification (C18) |
| Secret leakage | keys in bundle/repo | only anon key client-side; `.env` gitignored (C19) |

## Residual risks

- No CAPTCHA on public forms (C11) — mitigated by layered rate limiting.
- `payment_id` appears in the `/payment/success` URL (SEC-005) — UUIDv4,
  PII-free responses, strict Referrer-Policy.
- Production secret provisioning is operational (SEC-008).
