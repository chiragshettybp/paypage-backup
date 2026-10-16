# IDOR test matrix

Every object-id-bearing entry point, how ownership is enforced, and its
verification status. "DB test" = SQL regression coverage; "unit" = Vitest;
"manual" = code-verified, not executed here.

| Entry point | Identifier | Ownership check | PII exposed | Status |
|---|---|---|---|---|
| `get-delivery` (mode 1) | `payment_id` | payment → reference; anonymous | none (buyer_email withheld) | manual + unit (types) |
| `get-delivery` (mode 2) | `payment_id` + JWT | payment owner = `auth.uid()` | buyer_email (owner only) | manual |
| `verify-payment` | `payment_id` | payment id is the capability; no PII returned | none | manual + unit |
| `create-checkout-intent` | product/session id (public) | price re-resolved server-side | n/a | manual |
| `complete-free-purchase` | product/session id (public) | server-side, tiered price = 0 | n/a | manual |
| `create-withdrawal` | creator id from JWT | `auth.uid()` balance | n/a | DB test |
| `save-storefront` / `save-page-customization` | none (own row) | JWT owner + role | n/a | manual |
| Creator reads (ledger, earnings, clips) | own rows | RLS `owner = auth.uid()` | own PII | DB test |
| Admin reads/writes | target id | `is_admin()` + `admin_token_valid()` | scoped | DB test |
| Booking/slot reads | slot id | public availability, no buyer PII | none | manual |

## Positive/negative expectations

- **Anonymous** must never receive buyer PII → asserts `buyer_email === null`
  from `verify-payment` and `get-delivery` mode 1.
- **Cross-tenant**: creator A requesting creator B's ledger/withdrawal/config
  returns empty/403 (RLS), never B's rows.
- **Admin** without a valid token returns 401/403 before any write; with a valid
  token the action is audited in the same transaction.

## NOT VERIFIED here

Authenticated cross-tenant and admin-token cases are covered by the SQL
regression suites, which require Supabase credentials and were not run in this
environment.
