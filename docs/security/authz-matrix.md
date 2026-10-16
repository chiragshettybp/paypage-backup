# Authorization matrix

Roles: `anon` (no session), `creator` (authenticated owner), `admin` (elevated,
PIN-gated). "Enforced by" names the authoritative layer.

| Resource / action | anon | creator | admin | Enforced by |
|---|---|---|---|---|
| Read published storefront / product / booking page | ✅ | ✅ | ✅ | RLS public-read policies on published rows |
| Read own unpublished drafts | ❌ | ✅ | ✅ | RLS `owner = auth.uid()` |
| Write storefront / page config | ❌ | ✅ (own) | ❌ | `save-storefront`/`save-page-customization` (JWT + ownership+role) |
| Create checkout intent | ✅ | ✅ | ✅ | `create-checkout-intent` (server pricing) |
| Verify payment status | ✅ (payment id) | ✅ | ✅ | `verify-payment` (PII-free) |
| Fetch delivery (download/booking) | ✅ (payment id, PII-free) | ✅ (own, with PII) | ✅ | `get-delivery` mode 1 vs mode 2 |
| Complete ₹0 purchase | ✅ | ✅ | ✅ | `complete-free-purchase` (server-side) |
| Request withdrawal | ❌ | ✅ (own balance) | ❌ | `create-withdrawal` + `create_withdrawal_reservation` RPC |
| Read ledger / earnings | ❌ | ✅ (own) | ✅ | RLS on `ledger_entries` |
| Admin read (payments, creators, reconciliation) | ❌ | ❌ | ✅ | `is_admin()` + admin RPCs |
| Admin write (payout, campaign, adjustments) | ❌ | ❌ | ✅ | `is_admin()` then `admin_token_valid()`; PIN + audit in tx |
| Read admin audit log | ❌ | ❌ | ✅ | admin RPC |
| Read/write private storage objects | ❌ | ✅ (own folder) | ✅ | bucket policies + signed URLs |
| Read/write support tickets | ❌ (locked down) | ✅ (own) | ✅ | RLS + `support_anon_lockdown` |

## Guard ordering (admin, non-negotiable)

1. `is_admin()` (identity)
2. `admin_token_valid()` (session/PIN)
3. mutation + `admin_audit()` in the same transaction

## Notes

- Creator clipping flows add an inline role + `is_suspended = false` check before
  any write; lock order everywhere is `clip → participation → campaign`.
- No creator DML on clip tables (revoked grants + triggers); `anon` reads none.
