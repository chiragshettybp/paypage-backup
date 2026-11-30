# PayPage — Privacy, Data Retention & Deletion

Status: **gap-analysis.** This documents what the code actually does versus what
the public Privacy page promises. Where the promise is not backed by code it is
called out; do not treat the promise as implemented.

## 1. Personal data inventory

Tables and the personal/financial fields they hold, with RLS posture
(read from `supabase/migrations/`; RLS is enabled on all of these):

| Table | Personal / financial fields | Who can read |
|---|---|---|
| `profiles` | `email`, `name`, `username`, `avatar_url`, `bio`, `social_links`, `phone`, `payout_details` (`{account_holder_name, account_number, ifsc_code}`), `terms_accepted_at`, sealed `admin_pin_hash*` | Owner + admin; public only via the `profile_storefront` view (name, username, avatar, bio, social_links) |
| `orders` | `buyer_name`, `buyer_email` | Seller or buyer (owner); admin |
| `bookings` | `buyer_name`, `buyer_email` | Seller or buyer; admin |
| `product_access` | `buyer_email` | Buyer-creator or seller; admin |
| `withdrawals` | bank snapshot `account_holder_name`, `account_number`, `ifsc_code` | Owner; admin. Client insert revoked; service-role edge function is the only writer |
| `payments` | Razorpay ids, amount (no buyer email) | Seller; admin |
| `autodm_requests` | `instagram_handle`, free-text notes | Owner; admin |
| `support_tickets` / `support_messages` / `support_attachments` | subject/body text, `original_filename` | Owner; admin |
| `admin_audit_log` | `actor_id` only | Admin |

No `pan`, `aadhaar`, `gst`, or plaintext card/CVV columns exist (the Privacy page
states PAN is not collected: `src/features/legal/pages/PrivacyPage.tsx`).

Buyer-PII leakage was previously hardened — see `docs/security/findings.csv:4`
(SEC-003): `verify-payment` no longer returns `buyer_email`, and `get-delivery`
gates it behind authenticated mode 2 only.

## 2. What the Privacy page promises

`src/features/legal/pages/PrivacyPage.tsx` publishes this retention table and
rights. These are the **commitments**; §3–§4 state whether code satisfies them.

Retention (verbatim rows):
- Account profile and credentials — **Life of the account, then 12 months**
- Product files and listing content — **Life of the listing, then deleted within 30 days**
- Storefront and avatar images — **Life of the account, then deleted within 30 days**
- Order, payment and settlement records — **8 years**
- Payout and bank verification records — **8 years**
- Support conversations — **24 months**
- Server and security logs — **90 days**
- Backups — **Rolling 30 days**
- Abuse and enforcement records — **3 years**
- Product analytics and session records — **14 months**

Rights: erasure ("Delete your account and personal data, subject to records we
must keep") with a 30-day commitment; portability (CSV/JSON, 30 days); access
(30 days); grievance (acknowledged 48 h, resolved 30 days). Request channel is
email `paypageapp@yahoo.com`. Governing law: Digital Personal Data Protection
Act, 2023.

## 3. What the code actually does

### Exists

- **Terms acceptance is recorded**: `profiles.terms_accepted_at` populated from
  signup metadata (`20260919000001_identity_payments.sql`; client sends
  `accepted_terms` in `src/features/auth/hooks/useAuthMutations.ts`).
- **One scheduled job**, unrelated to retention: `expire-stale-checkout`
  (`20260919000015_expire_stale_checkout.sql:108`) flips stale checkouts to
  `failed`. It deletes no PII.
- **Fraud isolation latches** (suspend/reactivate) exist for creators, but these
  are access controls, not data deletion.
- **Storage owner-delete policies** exist for user images/files.

### Absent (material gaps vs. the promises)

- **No account-deletion / erasure flow.** There is no `deleteAccount`/
  `closeAccount` API, no `delete_account`/`erase` RPC, no edge function calling
  `auth.admin.deleteUser`, and no UI. A grep across `src`/`supabase`/`scripts`
  for `delete_user|deleteAccount|delete_account|close_account|anonymize|auth.admin.delete`
  returns **nothing**. The Privacy/Help promises ("Account deletion is
  permanent", "Erasure … 30 days") are currently satisfied only by emailing
  support.
- **No retention enforcement.** `platform_settings.audit_retention_days` is
  stored and editable but explicitly **not enforced** —
  `20260927000000_admin_settings.sql:42`: *"Audit-log retention in days; NULL
  means keep all audit rows forever. Configured, not yet enforced."* No purge/
  anonymize/prune function exists.
- **No PII anonymisation routine** anywhere.
- **No account-deletion UI** despite `HelpPage`/`TermsPage` copy implying one.
- **Financial-history FKs are `on delete restrict`** in places (finance
  hardening), which would block naive account deletion anyway — an erasure
  design must anonymise rather than delete.

## 4. Cookie / consent

- **No cookie banner or consent manager** exists (no component; policy relies on
  browser controls only — `PrivacyPage.tsx` "Controlling cookies").
- Terms acceptance is a signup checkbox stored as a timestamp (§3). Buyer
  acceptance is "by transaction" (Terms page).
- The Privacy page describes the app's actual client storage (session cookie,
  theme, saved filters, support-dismissal, error-reporting id) but implements no
  granular consent gate.

## 5. Required to close the gap (proposed)

1. **Account deletion + erasure**: a PIN/confirm-gated flow that (a) anonymises
   `profiles` PII, (b) retains order/payment/payout records per the 8-year legal
   basis, (c) hard-deletes product files/avatars/storefront images within the
   promised window, (d) is audited atomically. This is the largest privacy gap.
2. **Retention enforcement**: a scheduled job that honours
   `audit_retention_days`, the 24-month support-conversation window, the 90-day
   log window, and 30-day backup alignment. Prefer delete/anonymise functions
   with audit.
3. **Cookie consent** if any non-essential cookie is ever added (today there are
   none beyond the session cookie; keep it that way or add a banner).
4. **Publish the retention schedule** in-repo (the Pages currently say it is
   "being drafted").
5. **Verify DPDP obligations** (consent, notice, grievance officer) with counsel —
   out of scope for code.

## 6. Cross-references

- Error/health channel and its redaction policy: `src/lib/observability.ts`.
- Backup retention claim ("rolling 30 days") must match the Supabase plan — see
  `docs/operations.md` §2.
