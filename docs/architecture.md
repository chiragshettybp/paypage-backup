# PayPage — Complete End-to-End Application Architecture

> **Architecture principle:** PayPage should be a **small, focused creator monetization platform**, not a large creator ecosystem.
>
> The entire application revolves around:
>
> **Creator → Storefront → Digital Product / 1:1 Session → Checkout → Razorpay Payment → Delivery / Booking → Creator Balance → Withdrawal**
>
> There are **exactly two roles**:
>
> 1. **Creator**
> 2. **Admin**
>
> A Creator can **sell** and can also **buy from another Creator**. There is no separate customer account/role.

---

# 1. PayPage Product Definition

## What PayPage is

**PayPage** gives every Creator a public link-in-bio page.

Example:

```text
paypage.com/@chirag
```

The page contains:

```text
Creator Profile
     │
     ├── Digital Products
     │
     └── 1:1 Sessions
```

A visitor can purchase either offering.

The buyer does **not** need a separate customer role.

If another Creator purchases something, that person remains a Creator account.

---

# 2. Business & Payment Model

PayPage is:

> **Free to use. PayPage earns only when Creators earn.**

The two configurable platform percentages are:

```text
Platform Commission = 8%
Transaction Fee     = 3%
```

Both values must be **admin configurable**.

Example:

```text
Admin Settings

Platform Commission
[ 8.00 ] %

Transaction Fee
[ 3.00 ] %
```

Admin changes them:

```text
8% → 7%

3% → 2.5%
```

The new values automatically apply to **new transactions** throughout the platform.

### Critical architecture rule

Do **not** calculate historical transactions using today's fee settings.

When a transaction occurs, save a snapshot:

```text
order
├── gross_amount
├── platform_commission_rate
├── platform_commission_amount
├── transaction_fee_rate
├── transaction_fee_amount
├── creator_net_amount
└── fee_config_version
```

Therefore:

```text
Transaction made today
Commission = 8%

Admin changes commission tomorrow
Commission = 6%

Today's transaction remains 8%.
Tomorrow's transactions use 6%.
```

This is essential for financial accuracy.

---

# 3. Important Payment Calculation

For a ₹1,000 sale:

```text
Gross Amount                 ₹1,000

PayPage Commission @ 8%        ₹80
Transaction Fee @ 3%            ₹30

Creator Net                    ₹890
```

**The Creator Net (₹890) is the amount credited to the Creator's ledger/earnings — never the Gross. PayPage's commission and the transaction fee are deducted BEFORE the Creator's earnings are credited.**

The exact fee calculation should be centralized in one **Fee Engine**, so every page uses the same calculation.

```text
                 FEE ENGINE
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
     Checkout      Orders      Earnings
        │            │            │
        └────────────┼────────────┘
                     ▼
              Same calculation
```

Every page — checkout, orders, earnings, admin — must present the same four figures and keep them distinct:

```text
Gross Amount          = what the buyer paid
Commission            = PayPage's share (deducted first)
Transaction Fee       = payment/transaction fee (deducted with commission)
Creator Net Amount    = the only amount credited to / withdrawable from the creator's balance
```

Do not label the Gross Amount as "Creator Earnings" anywhere.

Razorpay's actual payment processing charges should be treated as the payment-provider side of the transaction and should not be confused with PayPage's configurable platform commission.

For withdrawals, PayPage should use Razorpay's payout capability, while the withdrawal record separately tracks the actual payout amount/status.

---

# 3A. Financial Integrity Principles (Banking-Grade)

PayPage treats money like a financial product (SafePay), not like e-commerce display data. The following rules are **normative**: they apply across checkout, the ledger, earnings, withdrawals, and admin, and the implementation must not deviate from them.

## 3A.1 Ledger is the source of truth
- Balances are **always derived** from `ledger_entries`, never stored as authoritative numbers. The display rule is always Ledger → Balance → Display; never Display → Balance → Ledger.
- The ledger is **immutable / append-only**. Corrections happen via new reversal or adjustment entries, never by editing existing rows.
- Every entry records `balance_before` and `balance_after`, and the invariant **`balance_after = balance_before + amount`** must hold for every row (asserted by server code and checked in audit/QA).

## 3A.2 Exact money, no floating-point
- Money is stored as **decimal `numeric(12,2)`** in the database.
- All Razorpay-bound amounts travel as **integer paise**; the INR ↔ paise conversion happens exactly once, at the payment/payout boundary, in code that never uses floats.
- **No floating-point arithmetic is ever used for money** anywhere (DB, edge functions, or JavaScript).

## 3A.3 Idempotency — exactly-once financial outcomes
- A replayed webhook or a double-tap on Pay must produce **exactly one** financial outcome: one payment, one order/booking, one slot lock, one fee snapshot, one ledger credit.
- Payment intents carry idempotency keys; `razorpay_payment_id` and webhook event ids are unique-persisted so replays are ignored. Withdrawal requests are guarded the same way.

## 3A.4 Atomicity
- Every financial mutation runs **server-side in a single all-or-nothing transaction**: capture → order/booking + slot lock + fee snapshot + NET ledger credit all succeed together or none do. No half-applied financial state is ever visible to the client.
- Slot booking uses an atomic `available → booked` guard so two buyers can never claim the same slot.

## 3A.5 State machines are enforced, not cosmetic
- Status values are constrained (check-restricted enums) and **legal transitions are enforced server-side** (edge functions + RLS); the frontend never decides financial state. Invalid transitions (e.g., `refunded → captured`) are rejected.
- Every financial status change is recorded for admin audit.

## 3A.6 Reconciliation
- `payments` ↔ `orders`/`bookings` ↔ `ledger_entries` ↔ Razorpay statements must reconcile: every captured payment maps to exactly one order/booking and exactly one **NET** ledger credit; every withdrawal reservation/reversal leaves the ledger consistent.
- The admin Payments view is the reconciliation surface and flags mismatches instead of hiding them.

## 3A.7 Trust & error-prevention UX (money screens)
- Final confirmation before authorizing payment ("You're about to pay ₹X to @username").
- Pay/Withdraw buttons disable immediately on click; duplicate submission is impossible.
- Real status is always shown — processing / success / failed / pending — never fake success from a popup callback.
- Permanent, immutable transaction history with reference ids, dates, amounts, and counterparty.
- Security reassurance is accurate, not decorative.

## 3A.8 Deliberately out of scope (do not implement, do not document otherwise)
- **No internal escrow**: PayPage does not hold buyer funds; money settles directly via Razorpay and the creator is credited the **NET** amount on verified capture. There are no "held funds", "escrow", or "release" states, and no documentation should imply one.
- **No OTP / biometrics / device-binding** in the MVP; authentication is Supabase email verification (see phase.md §1).
- **No double-entry sub-ledgers**: the single running-balance `ledger_entries` (with `balance_before`/`balance_after` snapshots) is the intended model — not full double-entry bookkeeping.
- **No fraud-scoring engine or velocity limits** in the MVP; flagged as future hardening (Phase 10).

---

# 4. Role Architecture

## Creator

Every normal registered account is a Creator.

A Creator can:

```text
CREATE
├── Digital Products
└── 1:1 Sessions

SELL
├── Receive orders
└── Receive bookings

BUY
├── Buy another Creator's Digital Product
└── Book another Creator's 1:1 Session

MONEY
├── View earnings
├── View balance
└── Withdraw
```

---

## Admin

Admin manages the PayPage platform.

```text
ADMIN
├── Creators
├── Digital Products
├── 1:1 Sessions
├── Orders
├── Bookings
├── Payments
├── Creator balances
├── Withdrawals
├── Platform fees
└── Platform settings
```

Admin does **not** become a Creator.

---

# 5. Complete Sitemap

The goal is intentionally small.

```text
/
├── /login
├── /signup
├── /forgot-password
├── /onboarding
│
├── /@username
│   ├── /product/:productId
│   └── /session/:sessionId
│
├── /checkout/:type/:id
├── /payment/success
├── /payment/failed
│
├── /dashboard
│   ├── ?view=overview
│   ├── ?view=products
│   ├── ?view=sessions
│   ├── ?view=storefront
│   ├── ?view=orders
│   ├── ?view=bookings
│   ├── ?view=earnings
│   ├── ?view=withdrawals
│   └── ?view=settings
│
├── /dashboard/products/new
├── /dashboard/products/:id
├── /dashboard/sessions/new
├── /dashboard/sessions/:id
│
├── /admin
│   ├── ?view=overview
│   ├── ?view=creators
│   ├── ?view=products
│   ├── ?view=sessions
│   ├── ?view=orders
│   ├── ?view=bookings
│   ├── ?view=payments
│   ├── ?view=withdrawals
│   └── ?view=settings
│
├── /admin/creators/:id
├── /admin/orders/:id
├── /admin/bookings/:id
├── /admin/withdrawals/:id
│
├── /404
├── /403
└── /500
```

### Why use query-based dashboard sections?

Instead of creating:

```text
/dashboard/products
/dashboard/orders
/dashboard/bookings
/dashboard/earnings
/dashboard/withdrawals
```

we use:

```text
/dashboard?view=products
/dashboard?view=orders
/dashboard?view=bookings
```

This keeps the application small while still allowing direct URLs and browser back/forward navigation.

---

# 6. Public / Marketing Pages

## `/`

### Page: PayPage Landing

**Purpose**

Explain PayPage and get creators to register.

### Components

```text
Navbar
Hero
How It Works
Creator Storefront Example
Pricing Model
CTA
Footer
```

### Primary CTA

```text
Create your PayPage
```

→ `/signup`

### Secondary CTA

```text
Login
```

→ `/login`

---

# 7. Public Creator Storefront

## `/@username`

This is the most important public page.

Example:

```text
paypage.com/@chirag
```

### Purpose

Creator's link-in-bio storefront.

### Components

```text
Profile photo
Creator name
Bio
Social links

Announcement banner (from the published storefront config)
Hero title / tagline (from the published storefront config)
Accent color + hero/background image (from the published storefront config)

Digital Products
Product cards

1:1 Sessions
Session cards
```

The page's appearance (hero title, tagline, accent color, hero/background image, banner, and section visibility) is rendered from the creator's **published** storefront config (`creator_storefront_public` view), set via the Storefront builder at `/dashboard?view=storefront`. Unpublishing or a suspended account hides the page without leaking content. The page is built with **HeroUI v3** (`@heroui/react` + `@heroui/styles`); the creator's accent color is applied as a scoped `--accent`/`--accent-foreground` CSS variable override so each storefront is dynamically themed without affecting the rest of the app.

### Actions

```text
Product → /@username/product/:productId

Session → /@username/session/:sessionId
```

### Data

Reads:

```text
creator profile
storefront settings
published products
published sessions
```

No private creator information is exposed.

---

# 8. Digital Product Detail

## `/@username/product/:productId`

### Purpose

Display a single Digital Product.

Example:

```text
AI SaaS Starter Kit

₹299

Templates
Resources
Guides

[Buy Now]
```

### Action

`Buy Now`

→ `/checkout/product/:productId`

---

# 9. 1:1 Session Detail

## `/@username/session/:sessionId`

### Purpose

Display the session and available times.

```text
30-Min Coding Mentorship

₹499

Duration: 30 minutes

Available slots:

25 Sep
6:00 PM
6:30 PM
7:00 PM

[Continue]
```

### Action

Selected slot

→ `/checkout/session/:sessionId?slot=...`

---

# 10. Authentication

## `/signup`

Creator registration.

Fields:

```text
Name
Email
Password
Username
```

After successful registration:

→ `/onboarding`

---

## `/login`

Creator login.

```text
Email
Password
[Login]
```

Successful login:

```text
Profile incomplete → /onboarding

Profile complete → /dashboard
```

---

## `/forgot-password`

Password recovery.

Keep this as one simple screen.

---

# 11. Onboarding

## `/onboarding`

Do **not** create five separate routes.

Use one multi-step screen.

```text
Step 1
Profile

Step 2
PayPage

Step 3
Finish
```

### Step 1 — Profile

```text
Profile photo
Name
Bio
```

### Step 2 — Storefront

```text
Username
Social links
```

Username and social links are required at onboarding. The full storefront appearance (hero title, tagline, accent color, background image, banner, section visibility) is customized later from the Storefront builder at `/dashboard?view=storefront` (see Step 1/§5 customization).

### Step 3

```text
Your PayPage is ready 🎉

paypage.com/@chirag

[Go to Dashboard]
```

---

# 12. Creator Application

## `/dashboard`

This is the creator's main application shell.

Desktop:

```text
┌──────────────────────────────────────────┐
│ PayPage                    Profile       │
├────────────┬─────────────────────────────┤
│ Overview   │                             │
│ Products   │                             │
│ Sessions   │       Current View          │
│ Orders     │                             │
│ Bookings   │                             │
│ Earnings   │                             │
│ Withdraw   │                             │
│ Settings   │                             │
└────────────┴─────────────────────────────┘
```

Mobile:

```text
Header
Content
Bottom Navigation
```

---

# 13. Dashboard Overview

## `/dashboard?view=overview`

### Purpose

Give the Creator an immediate financial and activity summary.

```text
Available Balance
₹12,450

Total Earnings
₹28,900

Product Sales
32

Session Bookings
18
```

Then:

```text
Recent Orders
Recent Bookings
Recent Transactions
```

### Quick Actions

```text
+ Product
+ Session
View PayPage
Withdraw
```

---

# 14. Products Management

## `/dashboard?view=products`

List Creator's Digital Products.

```text
Products

[+ Create Product]

AI SaaS Starter Kit
₹299
Published

C++ Guide
₹199
Draft
```

Actions:

```text
Create
Edit
Publish
Unpublish
Delete
View
```

---

## `/dashboard/products/new`

Create Digital Product.

```text
Title
Description
Price
Thumbnail
Digital File
```

Action:

```text
Create Product
```

→ `/dashboard?view=products`

---

## `/dashboard/products/:id`

Use the **same page for view/edit**.

This prevents unnecessary routes.

```text
Product
├── Details
├── Price
├── File
└── Status
```

Actions:

```text
Edit
Save
Publish
Unpublish
Delete
View Public Page
```

---

# 15. Sessions Management

## `/dashboard?view=sessions`

Creator's 1:1 Sessions.

```text
My Sessions

[+ Create Session]

30 Min Coding Call
₹499
Active

Resume Review
₹299
Inactive
```

---

## `/dashboard/sessions/new`

Create session.

```text
Session name
Description
Duration
Price
Availability
```

---

## `/dashboard/sessions/:id`

View/edit session.

```text
Details
Price
Duration
Availability
Status
```

Actions:

```text
Save
Publish
Unpublish
Delete
View Public Page
```

---

# 16. Orders

## `/dashboard?view=orders`

Shows Digital Product purchases where the Creator is the seller.

```text
Order

#PP10291

AI SaaS Starter Kit
₹299

Buyer
Rahul

Paid
Delivered
```

Statuses:

```text
Pending
Paid
Failed
Refunded
```

The actual set should remain minimal and match the payment/delivery lifecycle.

Each order row/breakdown distinguishes (from the saved snapshot — never today's settings):

```text
Gross Amount
PayPage Commission
Transaction Fee
Creator Net Amount (= what the seller earned)
```

---

# 17. Bookings

## `/dashboard?view=bookings`

Shows 1:1 Session bookings where the Creator is the seller.

```text
Upcoming

25 Sep
7:00 PM

Rahul
Coding Mentorship
₹499

Confirmed
```

Possible statuses:

```text
Confirmed
Completed
Cancelled
```

---

# 18. Creator Earnings

## `/dashboard?view=earnings`

This is the Creator's financial center.

```text
Available Balance
₹12,450

Pending
₹1,200

Total Earned
₹28,900
```

All three figures are **NET** amounts — they only ever reflect the Creator's share after PayPage commission and transaction fees were deducted. They are derived from the ledger, whose `sale` credits are NET credits.

Transaction history:

```text
+ ₹890
Product Sale

+ ₹445
Session Booking

- ₹5,000
Withdrawal
```

Each sale shows:

```text
Gross
PayPage Commission
Transaction Fee
Net Creator Earnings
```

> **"Net Creator Earnings" is the final NET amount credited to the Creator after commission and transaction fee are deducted. It is the same number stored in the transaction snapshot (`creator_net_amount`) and the same number that appears as the Creator's ledger `sale` credit. The gross sale amount is never credited as earnings and is never shown as such.**

---

# 19. Withdrawals

## `/dashboard?view=withdrawals`

```text
Available Balance

₹12,450

[Withdraw]
```

The `Available Balance` is the Creator's **NET** balance (sum of net ledger credits). The platform commission is never part of it and can never be withdrawn. A Creator can withdraw **up to the net available balance** (`₹920` from a ₹1,000 sale with ₹80 commission − never `₹1,000`).

Withdrawal history:

```text
₹5,000
Processing

₹3,000
Completed

₹2,000
Completed
```

### Withdrawal flow

```text
Creator
 ↓
Withdraw
 ↓
Enter amount
 ↓
Validate balance
 ↓
Create withdrawal
 ↓
Razorpay payout
 ↓
Webhook/status update
 ↓
Balance updated
```

Do not allow the frontend to directly change the balance.

---

# 20. Creator Settings

## `/dashboard?view=settings`

Keep everything in one page with tabs/sections.

```text
Profile
PayPage
Social Links
Payment/Payout Details
Account
```

### Profile

```text
Name
Profile Photo
Bio
```

### PayPage

```text
Username
Public URL
Storefront visibility
```

### Social Links

```text
Instagram
YouTube
LinkedIn
X
```

### Payout Details

Information required for Razorpay withdrawals.

### Account

```text
Email
Password
Logout
```

---

# 21. Purchase Flow

The same authentication architecture must support both anonymous buyers and Creators.

## Buyer does not need a separate role

There are two possible states:

```text
Not logged in
     │
     └── Can purchase

Logged-in Creator
     │
     └── Can purchase
```

---

# 22. Anonymous Buyer Flow

```text
Creator's PayPage
       ↓
Product
       ↓
Buy
       ↓
Checkout
       ↓
Name + Email
       ↓
Razorpay
       ↓
Payment Verification
       ↓
Order Created
       ↓
Digital Product Delivered
```

The purchase is associated with the buyer's email/contact information.

---

# 23. Creator Buying From Creator

Example:

```text
Chirag = Creator
Rahul = Creator
```

Rahul sells:

```text
C++ Interview Guide
₹299
```

Chirag purchases it.

Flow:

```text
Chirag
 ↓
Rahul's PayPage
 ↓
C++ Guide
 ↓
Checkout
 ↓
Razorpay
 ↓
Payment
 ↓
Purchase recorded
 ↓
Chirag receives product
```

Chirag remains:

```text
role = creator
```

There is no:

```text
role = customer
```

---

# 24. Digital Product Delivery

After verified payment:

```text
Razorpay
   ↓
Webhook
   ↓
Verify payment
   ↓
Create order
   ↓
Create purchase/access record
   ↓
Generate secure product access
   ↓
Buyer downloads
```

The actual storage file should not simply be publicly exposed.

---

# 25. 1:1 Booking Flow

```text
Public PayPage
       ↓
Session
       ↓
Available slots
       ↓
Select slot
       ↓
Checkout
       ↓
Razorpay
       ↓
Payment verification
       ↓
Booking created
       ↓
Slot becomes unavailable
       ↓
Creator sees booking
       ↓
Buyer sees confirmation
```

### Important concurrency rule

Two people must not be able to successfully purchase the exact same session slot.

The backend should atomically reserve/confirm the slot.

---

# 26. Razorpay Payment Architecture

Razorpay should be treated as an external payment provider.

```text
                  PAYPAGE

Buyer
  ↓
Checkout
  ↓
Create Payment Request
  ↓
Razorpay
  ↓
Customer Pays
  ↓
Razorpay
  ↓
Webhook
  ↓
PayPage Backend
  ↓
Verify
  ↓
Financial Transaction
```

### Never trust:

```text
Frontend: "payment successful"
```

as the source of truth.

The backend/webhook confirmation is the source of truth for financial state.

---

# 27. Payment Pages

## `/checkout/:type/:id`

One generic checkout page.

Examples:

```text
/checkout/product/123
/checkout/session/456
```

The page dynamically displays the selected offering.

---

## `/payment/success`

Generic successful-payment result.

```text
Payment successful 🎉

Your purchase has been confirmed.

[Continue]
```

For product:

→ product access

For session:

→ booking details

---

## `/payment/failed`

```text
Payment unsuccessful

Your payment could not be completed.

[Try Again]
```

No order should be marked successful merely because this page was reached.

---

# 28. Admin Architecture

## `/admin`

Admin dashboard shell.

```text
Overview
Creators
Products
Sessions
Orders
Bookings
Payments
Withdrawals
Settings
```

Again, use:

```text
/admin?view=creators
/admin?view=orders
```

rather than creating many unnecessary routes.

---

# 29. Admin Overview

## `/admin?view=overview`

```text
Total Creators
1,240

Gross Transaction Value
₹42,50,000

PayPage Commission
₹3,40,000

Transaction Fees
₹1,27,500

Pending Withdrawals
₹84,500
```

Recent:

```text
Payments
Orders
Withdrawals
New Creators
```

---

# 30. Admin Creators

## `/admin?view=creators`

```text
Creators

Search

Chirag
Rahul
Ananya
```

Actions:

```text
View
Suspend
Reactivate
```

---

## `/admin/creators/:id`

Creator detail.

```text
Creator Profile

Products
Sessions
Orders
Bookings
Earnings
Withdrawals
```

Admin can inspect the Creator's activity without impersonating them.

---

# 31. Admin Products

## `/admin?view=products`

Admin can:

```text
Search
Filter
View
Disable
Enable
```

Admin should not casually alter creator-owned commercial data such as historical order amounts.

---

# 32. Admin Sessions

## `/admin?view=sessions`

Admin can:

```text
View
Search
Disable
Enable
```

---

# 33. Admin Orders

## `/admin?view=orders`

All platform Digital Product orders.

```text
Order
Seller
Buyer
Gross
Commission
Transaction Fee
Creator Net
Payment Status
Created At
```

---

## `/admin/orders/:id`

Complete order financial view.

```text
Order
│
├── Buyer
├── Seller
├── Product
├── Payment
├── Fee Breakdown
├── Creator Earnings
└── Timeline
```

Example:

```text
Gross                 ₹1,000
Commission @ 8%         ₹80
Transaction Fee @ 3%    ₹30
Creator Net             ₹890
```

---

# 34. Admin Bookings

## `/admin?view=bookings`

All 1:1 Session bookings.

```text
Booking
Seller
Buyer
Session
Date
Time
Amount
Status
```

---

## `/admin/bookings/:id`

Complete booking information.

```text
Booking
│
├── Buyer
├── Creator
├── Session
├── Slot
├── Payment
└── Status history
```

---

# 35. Admin Payments

## `/admin?view=payments`

All Razorpay payment records.

```text
Payment ID
Order
Amount
Razorpay Status
PayPage Status
Created
```

This is primarily an operational/payment reconciliation page.

---

# 36. Admin Withdrawals

## `/admin?view=withdrawals`

```text
Creator
Amount
Status
Razorpay Payout ID
Created
```

---

## `/admin/withdrawals/:id`

```text
Withdrawal

Creator
Amount
Requested At

Payout Status
Razorpay Reference

Transaction
Balance Impact

[Process / Retry where appropriate]
```

Every status change must be recorded.

---

# 37. Admin Settings

## `/admin?view=settings`

This is where the dynamic pricing system lives.

### Platform Commission

```text
8.00%
```

### Transaction Fee

```text
3.00%
```

Admin can change both.

Example:

```text
Current:

Commission: 8%
Transaction Fee: 3%

[Save Changes]
```

After saving:

```text
New transactions → new rates
Existing transactions → unchanged
```

---

# 38. Fee Configuration Architecture

Use a centralized configuration:

```text
platform_settings

commission_rate
transaction_fee_rate
currency
```

But don't just read these values while displaying old transactions.

At transaction creation:

```text
platform_settings
       ↓
Fee Engine
       ↓
Calculate
       ↓
Save snapshot on transaction
```

Therefore every financial page can reliably display:

```text
Gross
Commission Rate
Commission
Transaction Fee Rate
Transaction Fee
Net
```

---

# 39. Data Architecture

A simple but robust database can use these core entities.

```text
profiles
creators
products
sessions
session_slots
orders
bookings
payments
ledger_entries
withdrawals
platform_settings
admin_users
```

---

# 40. `profiles`

Represents the Creator's account/profile.

Important fields:

```text
id
email
name
username
avatar_url
bio
social_links
role
created_at
updated_at
```

Role:

```text
creator
admin
```

No customer role.

---

# 41. `products`

Represents Digital Products.

```text
id
creator_id
title
description
price
thumbnail_url
file_path
status
created_at
updated_at
```

Relationship:

```text
Creator
  │
  └── Products
```

---

# 42. `sessions`

Represents 1:1 Sessions.

```text
id
creator_id
title
description
duration_minutes
price
status
created_at
updated_at
```

---

# 43. `session_slots`

Represents available session times.

```text
id
session_id
start_time
end_time
status
```

Status:

```text
available
reserved
booked
cancelled
```

---

# 44. `orders`

Represents Digital Product purchases.

```text
id
product_id
seller_creator_id
buyer_creator_id nullable
buyer_name
buyer_email

gross_amount

commission_rate
commission_amount

transaction_fee_rate
transaction_fee_amount

creator_net_amount

status
created_at
```

`buyer_creator_id` is nullable because an anonymous/non-account buyer can purchase.

If a Creator buys:

```text
buyer_creator_id = creator's ID
```

---

# 45. `bookings`

Represents 1:1 Session purchases.

```text
id
session_id
seller_creator_id
buyer_creator_id nullable
buyer_name
buyer_email
slot_id

gross_amount

commission_rate
commission_amount

transaction_fee_rate
transaction_fee_amount

creator_net_amount

status
created_at
```

---

# 46. `payments`

Represents the Razorpay payment.

```text
id
order_id / booking_id
razorpay_order_id
razorpay_payment_id
amount
currency
status
verified_at
created_at
```

The payment record should never itself be treated as the creator balance.

---

# 47. `ledger_entries`

This is the financial source of truth for PayPage balances.

Example:

```text
Creator +₹890
```

or:

```text
Creator -₹5,000
```

> **Ledger rule:** a `sale` entry always credits the Creator's **NET** amount (`creator_net_amount` = gross − commission − transaction fee). The gross sale amount is never written as a ledger credit. A refund/reversal of that sale reverses the same NET amount that was credited. The creator balance is therefore a sum of NET credits (and debits), so commission is never part of any creator's balance.

Fields:

```text
id
creator_id
type
amount
reference_type
reference_id
balance_before
balance_after
created_at
```

Types:

```text
sale
withdrawal
withdrawal_reversal
adjustment
```

Keep this ledger auditable. It is the **source of financial truth**: balances are derived from it, it is append-only/immutable, and every row preserves the invariant `balance_after = balance_before + amount` (§3A). A `sale` entry always credits the creator's **NET** amount (`creator_net_amount`), never the gross; `withdrawal` entries debit the reserved amount at request time, and `withdrawal_reversal`/`adjustment` entries restore/correct balances.

---

# 48. `withdrawals`

```text
id
creator_id
amount
status
razorpay_payout_id
failure_reason
created_at
completed_at
```

Statuses:

```text
pending
processing
completed
failed
```

---

# 49. `platform_settings`

```text
id
commission_rate
transaction_fee_rate
updated_by
updated_at
```

Optionally maintain configuration versions/history internally so administrative changes are auditable.

---

# 50. Entity Relationship

```text
                    PROFILE
                       │
                       │
              ┌────────┴────────┐
              ▼                 ▼
          PRODUCTS           SESSIONS
              │                 │
              ▼                 ▼
           ORDERS           BOOKINGS
              │                 │
              └────────┬────────┘
                       ▼
                   PAYMENTS
                       │
                       ▼
                 LEDGER ENTRIES
                       │
                       ▼
                  WITHDRAWALS


PLATFORM SETTINGS
       │
       ▼
   FEE ENGINE
       │
       ├── Orders
       └── Bookings
```

---

# 51. Creator Financial Flow

```text
Customer pays ₹1,000
          │
          ▼
       Razorpay
          │
          ▼
   Payment verified
          │
          ▼
      Fee Engine
          │
     ┌────┴─────┐
     ▼          ▼
Commission   Transaction Fee
   ₹80            ₹30
     └────┬───────┘
          ▼
    Creator Net ₹890
          │
          ▼
    Ledger Entry
          │
          ▼
 Available Balance
          │
          ▼
       Withdraw
          │
          ▼
       Razorpay
```

---

# 52. Navigation Architecture

## Creator Desktop Sidebar

```text
PayPage
────────────────
Overview

SELL
Products
Sessions
Storefront

ACTIVITY
Orders
Bookings

MONEY
Earnings
Withdrawals

SETTINGS
Settings
```

No unnecessary navigation items.

---

## Creator Header

```text
[☰] PayPage

              View PayPage
              Profile
```

---

## Mobile

Bottom navigation:

```text
Home
Products
Sessions
Money
More
```

Inside **More**:

```text
Orders
Bookings
Settings
```

---

# 53. Admin Navigation

```text
PayPage Admin
────────────────

Overview

Creators
Products
Sessions

Orders
Bookings
Payments

Withdrawals

Settings
```

---

# 54. Breadcrumbs

Only use breadcrumbs where they add value.

Example:

```text
Products
  /
AI SaaS Starter Kit
```

For checkout, avoid breadcrumbs.

Checkout should be distraction-free.

---

# 55. Global Search

Do **not** build a complicated global search system.

Admin can have one search box per management list:

```text
Search creators
Search products
Search orders
Search payments
```

Creator doesn't need platform-wide search because the main product is their own storefront.

---

# 56. Filters

Use simple URL query state.

Example:

```text
/dashboard?view=orders&status=paid
```

or:

```text
/admin?view=withdrawals&status=pending
```

Filters should survive browser refresh/back navigation.

---

# 57. State Architecture

Use three levels.

### Global state

Only:

```text
Authentication
Current Creator
Role
Theme/UI state if needed
```

### Server state

```text
Products
Sessions
Orders
Bookings
Earnings
Withdrawals
Admin data
Settings
```

Use a server-state/cache layer such as TanStack Query.

### URL state

```text
Active dashboard section
Search
Filter
Sort
Pagination
```

Example:

```text
/dashboard?view=products
```

---

# 58. Cache Invalidation

When Creator creates a product:

```text
Create Product
      ↓
Database
      ↓
Invalidate products
      ↓
Products list refreshes
      ↓
Storefront refreshes
```

When a purchase happens:

```text
Payment verified
      ↓
Order created
      ↓
Ledger updated
      ↓
Invalidate:
├── Orders
├── Earnings
├── Balance
└── Dashboard
```

When withdrawal succeeds:

```text
Withdrawal completed
      ↓
Ledger updated
      ↓
Refresh:
├── Balance
├── Earnings
└── Withdrawals
```

---

# 59. Realtime

Realtime should be used selectively.

### Creator

Realtime updates for:

```text
Payment status
Orders
Bookings
Withdrawal status
Balance
```

### Admin

Realtime updates for:

```text
Payments
Withdrawals
Orders
Bookings
```

Don't make every table realtime unnecessarily.

---

# 60. Critical Payment Synchronization

Payment lifecycle:

```text
Created
   ↓
Pending
   ↓
Razorpay Payment
   ↓
Webhook
   ↓
Verified
   ↓
Order/Booking confirmed
   ↓
Fee Engine → gross → commission/fee deducted → creator net
   ↓
Ledger entry (NET credit)
   ↓
Balance updated
```

If webhook arrives twice:

```text
Webhook #1 → process
Webhook #2 → detect already processed → ignore
```

This makes payment processing **idempotent** — a replayed webhook can never double-credit a creator's NET earnings.

---

# 61. Critical 1:1 Slot Synchronization

Suppose:

```text
7:00 PM
```

is available.

Two people click it simultaneously.

Backend must guarantee:

```text
Buyer A → succeeds
Buyer B → cannot also book 7:00 PM
```

This must be enforced at the database/backend level rather than only in the UI.

---

# 62. Error & Empty States

Every major page needs these states without requiring separate routes.

## Loading

```text
Skeleton UI
```

## Empty

Products:

```text
You haven't created a Digital Product yet.

[Create Product]
```

Sessions:

```text
You haven't created a 1:1 Session yet.

[Create Session]
```

Orders:

```text
No orders yet.
```

Withdrawals:

```text
No withdrawals yet.
```

---

# 63. Success States

Product:

```text
Product created successfully.
```

Session:

```text
Session published successfully.
```

Payment:

```text
Payment successful.
```

Withdrawal:

```text
Withdrawal request submitted.
```

These should generally be **inline/toast/page states**, not separate routes.

---

# 64. Error Pages

## `/403`

Unauthorized.

## `/404`

Page/product/session not found.

## `/500`

Unexpected server error.

Payment errors should use:

```text
/payment/failed
```

rather than generic 500.

---

# 65. Access Control Matrix

| Feature                  | Creator | Admin |
| ------------------------ | ------: | ----: |
| Public storefront        |       ✅ |  View |
| Create Product           |       ✅ |     — |
| Edit own Product         |       ✅ |     — |
| Delete own Product       |       ✅ |     — |
| Create Session           |       ✅ |     — |
| Edit own Session         |       ✅ |     — |
| View own Orders          |       ✅ |     — |
| View own Bookings        |       ✅ |     — |
| View own Earnings        |       ✅ |     — |
| Withdraw                 |       ✅ |     — |
| Buy from Creator         |       ✅ |     — |
| Manage Creators          |       — |     ✅ |
| Manage platform Products |       — |     ✅ |
| Manage platform Sessions |       — |     ✅ |
| View all Orders          |       — |     ✅ |
| View all Bookings        |       — |     ✅ |
| View Payments            |       — |     ✅ |
| Manage Withdrawals       |       — |     ✅ |
| Change Commission        |       — |     ✅ |
| Change Transaction Fee   |       — |     ✅ |

---

# 66. Data Isolation

Creator A must never be able to query:

```text
Creator B's private orders
Creator B's balance
Creator B's withdrawals
Creator B's payout information
```

Database authorization should enforce:

```text
Creator → own private data
Admin → platform management data
Public → published storefront data only
```

Do not rely only on frontend route protection.

---

# 67. Complete User Journey — Creator Registration

```text
/
 ↓
Signup
 ↓
Create Creator Account
 ↓
Onboarding
 ↓
Profile
 ↓
PayPage setup
 ↓
Complete
 ↓
Dashboard
```

---

# 68. Creator Creates Product

```text
Dashboard
 ↓
Products
 ↓
Create Product
 ↓
Enter details
 ↓
Upload file
 ↓
Save
 ↓
Product created
 ↓
Products list
 ↓
Publish
 ↓
Public PayPage updated
```

Immediately reflected in:

```text
Creator storefront
Creator dashboard
Product management
Admin product management
```

---

# 69. Creator Creates Session

```text
Dashboard
 ↓
Sessions
 ↓
Create Session
 ↓
Details
 ↓
Price
 ↓
Availability
 ↓
Save
 ↓
Publish
 ↓
Public PayPage updated
```

---

# 70. Digital Product Buyer Journey

```text
Creator's link
 ↓
PayPage
 ↓
Product
 ↓
Buy Now
 ↓
Checkout
 ↓
Razorpay
 ↓
Payment
 ↓
Webhook
 ↓
Verification
 ↓
Order
 ↓
Delivery
 ↓
Purchase complete
```

Seller immediately sees:

```text
Order
Earnings
Balance
Dashboard activity
```

---

# 71. 1:1 Session Buyer Journey

```text
Creator's link
 ↓
PayPage
 ↓
Session
 ↓
Select slot
 ↓
Checkout
 ↓
Razorpay
 ↓
Payment
 ↓
Webhook
 ↓
Verification
 ↓
Booking
 ↓
Slot locked
 ↓
Confirmation
```

Seller immediately sees:

```text
Booking
Earnings
Balance
Dashboard activity
```

---

# 72. Withdrawal Journey

```text
Dashboard
 ↓
Withdrawals
 ↓
Withdraw
 ↓
Enter amount
 ↓
Validate available balance
 ↓
Create withdrawal
 ↓
Ledger/reservation
 ↓
Razorpay payout
 ↓
Razorpay status/webhook
 ↓
Completed
 ↓
Creator balance reflects withdrawal
```

Failure:

```text
Razorpay payout fails
       ↓
Withdrawal = Failed
       ↓
Ledger reversal
       ↓
Amount becomes available again
```

---

# 73. Admin Fee Change Journey

```text
Admin
 ↓
Settings
 ↓
Commission / Transaction Fee
 ↓
Change values
 ↓
Save
 ↓
New configuration becomes active
```

Example:

```text
Before

Commission       8%
Transaction Fee  3%
```

Admin changes:

```text
Commission       7%
Transaction Fee  2%
```

New sale:

```text
7% + 2%
```

Old sale:

```text
Still 8% + 3%
```

This must be reflected consistently in:

```text
Checkout
Order
Payment
Earnings
Ledger
Admin
Dashboard
```

---

# 74. Page-to-Page Connection Map

```text
LANDING
  │
  ├── Signup → Onboarding → Dashboard
  │
  └── Login → Dashboard


CREATOR DASHBOARD
  │
  ├── Products
  │     ├── New
  │     └── Edit/View
  │
  ├── Sessions
  │     ├── New
  │     └── Edit/View
  │
  ├── Orders
  ├── Bookings
  ├── Earnings
  ├── Withdrawals
  └── Settings


PUBLIC STOREFRONT
  │
  ├── Product
  │     ↓
  │   Checkout
  │     ↓
  │   Razorpay
  │     ↓
  │   Success
  │
  └── Session
        ↓
      Slot
        ↓
      Checkout
        ↓
      Razorpay
        ↓
      Success


ADMIN
  │
  ├── Creators → Creator Detail
  ├── Products
  ├── Sessions
  ├── Orders → Order Detail
  ├── Bookings → Booking Detail
  ├── Payments
  ├── Withdrawals → Withdrawal Detail
  └── Settings
```

No major screen is isolated.

---

# 75. Complete Master Route Tree

```text
/
│
├── /login
├── /signup
├── /forgot-password
│
├── /onboarding
│
├── /@username
│   │
│   ├── /product/:productId
│   └── /session/:sessionId
│
├── /checkout/:type/:id
│
├── /payment/success
├── /payment/failed
│
├── /dashboard
│   │
│   ├── ?view=overview
│   ├── ?view=products
│   ├── ?view=sessions
│   ├── ?view=storefront
│   ├── ?view=orders
│   ├── ?view=bookings
│   ├── ?view=earnings
│   ├── ?view=withdrawals
│   └── ?view=settings
│
├── /dashboard/products/new
├── /dashboard/products/:id
│
├── /dashboard/sessions/new
├── /dashboard/sessions/:id
│
├── /admin
│   │
│   ├── ?view=overview
│   ├── ?view=creators
│   ├── ?view=products
│   ├── ?view=sessions
│   ├── ?view=orders
│   ├── ?view=bookings
│   ├── ?view=payments
│   ├── ?view=withdrawals
│   └── ?view=settings
│
├── /admin/creators/:id
├── /admin/orders/:id
├── /admin/bookings/:id
├── /admin/withdrawals/:id
│
├── /403
├── /404
└── /500
```

This is intentionally much smaller than a typical large SaaS application.

---

# 76. Architecture Dependency Order

## Phase 1 — Foundation

Build:

```text
React application
Routing
UI system (HeroUI v3 — @heroui/react + @heroui/styles, tokens in src/index.css)
Responsive layout
Authentication shell
Error boundaries
```

Everything depends on this.

---

## Phase 2 — Database & Security

Build:

```text
Profiles
Creators
Products
Sessions
Slots
Orders
Bookings
Payments
Ledger
Withdrawals
Platform Settings
```

Then establish:

```text
RLS
Role permissions
Creator data isolation
Admin authorization
```

---

## Phase 3 — Creator Core

Build:

```text
Dashboard
Profile
PayPage
Products
Sessions
```

Now a Creator can create their storefront.

---

## Phase 4 — Public Storefront

Build:

```text
/@username
/@username/product/:id
/@username/session/:id
```

Now Creators have a shareable link.

---

## Phase 5 — Checkout

Build:

```text
Checkout
Product purchase
Session slot selection
```

No money movement until backend payment architecture is ready.

---

## Phase 6 — Razorpay

Build:

```text
Razorpay order creation
Payment
Webhook
Verification
Idempotency
Payment states
Success/failure handling
```

This is the financial foundation.

---

## Phase 7 — Financial Engine

Build:

```text
Fee Engine
Commission
Transaction Fee
Ledger
Creator Balance
```

Critical rule:

```text
Dynamic settings
      ↓
Fee calculation
      ↓
Transaction snapshot
```

---

## Phase 8 — Delivery & Booking

Digital Product:

```text
Verified payment
 ↓
Purchase
 ↓
Secure access
```

Session:

```text
Verified payment
 ↓
Booking
 ↓
Slot locked
```

---

## Phase 9 — Withdrawals

Build:

```text
Withdrawal request
Balance validation
Razorpay payout
Payout status
Webhook
Failure reversal
```

---

## Phase 10 — Admin

Build:

```text
Admin dashboard
Creators
Products
Sessions
Orders
Bookings
Payments
Withdrawals
Settings
```

---

## Phase 11 — Polish

Finally:

```text
Loading states
Empty states
Error states
Toasts
Mobile optimization
Responsive tables
Animations
Form validation
Security hardening
Financial reconciliation
```

---

# 77. Architecture Gaps That Must Be Solved

These aren't extra features; they're necessary for a functioning payment platform.

### 1. Payment idempotency

The same Razorpay webhook must not create two orders.

### 2. Ledger integrity

Never modify balances blindly.

Use:

```text
Transaction → Ledger Entry → Balance
```

### 3. Fee snapshot

Changing the admin fee must never rewrite historical transactions.

### 4. Slot concurrency

A session slot cannot be booked twice.

### 5. Payment verification

Frontend success is not sufficient.

### 6. Creator isolation

Creator A cannot access Creator B's private financial information.

### 7. Withdrawal safety

Withdrawal must validate available balance atomically.

### 8. Product file security

Purchased Digital Product files should not simply be publicly accessible.

### 9. Payment/order consistency

Every successful payment must have exactly one corresponding financial outcome: one order/booking, one Fee Engine snapshot, and one **NET** creator ledger credit. Duplicates are never credited again; refunds reverse the exact NET amount that was credited.

### 10. Failed payout reversal

If Razorpay withdrawal fails, the creator's balance must be restored correctly (the withdrawn NET amount is returned to the NET available balance via a withdrawal-reversal ledger entry).

### 11. Ledger invariants

Every ledger row must satisfy `balance_after = balance_before + amount`; balances are always derived (never stored as the source of truth); entries are immutable/append-only; a `sale` entry credits only `creator_net_amount`; no balance may go negative (§3A.1, §3A.2).

### 12. Reconciliation

`payments` ↔ `orders`/`bookings` ↔ `ledger_entries` ↔ Razorpay statements must reconcile: exactly one NET ledger credit per captured payment, withdrawals reserved then reversed on failure, mismatches surfaced in the admin Payments view rather than hidden (§3A.6).

### 13. Audit trail for financial actions

Every financial status change (order/booking/payment/withdrawal) and every admin financial action (fee change, refund, process/retry, suspend) leaves a recorded, immutable history — status-history rows and/or ledger `adjustment` entries — so money movements can be audited end-to-end (§3A.5).

---

# 78. Recommended Internal Architecture

Keep the application divided into only a few logical domains:

```text
AUTH
 │
 ▼
CREATOR
 │
 ├── STOREFRONT
 ├── PRODUCTS
 └── SESSIONS
       │
       ▼
   CHECKOUT
       │
       ▼
   RAZORPAY
       │
       ▼
 PAYMENT ENGINE
       │
       ├── ORDERS
       ├── BOOKINGS
       └── FEE ENGINE
              │
              ▼
           LEDGER
              │
              ▼
          BALANCE
              │
              ▼
         WITHDRAWAL
              │
              ▼
          RAZORPAY


ADMIN
 │
 ├── PLATFORM MANAGEMENT
 ├── FINANCIAL MONITORING
 └── FEE CONFIGURATION
```

---

# 79. Final PayPage Blueprint

The entire application can be understood as **four connected layers**:

### Layer 1 — Creator

```text
Signup
 ↓
Onboarding
 ↓
Dashboard
 ↓
Create Product / Session
```

### Layer 2 — Public Storefront

```text
paypage.com/@creator
 ↓
Digital Product
or
1:1 Session
```

### Layer 3 — Commerce & Money

```text
Checkout
 ↓
Razorpay
 ↓
Payment Verification
 ↓
Order / Booking
 ↓
Fee Engine
 ↓
Ledger
 ↓
Creator Balance
 ↓
Withdrawal
```

### Layer 4 — Administration

```text
Admin
 ↓
Creators
Products
Sessions
Orders
Bookings
Payments
Withdrawals
Settings
 ↓
Dynamic Commission + Transaction Fee
```

## Final architecture in one flow

```text
                         PAYPAGE
                            │
             ┌──────────────┴──────────────┐
             │                             │
          CREATOR                         ADMIN
             │                             │
       Create PayPage                Manage Platform
             │                             │
       ┌─────┴─────┐              ┌───────┴────────┐
       ▼           ▼              ▼                ▼
   PRODUCTS     SESSIONS      OPERATIONS        SETTINGS
       │           │                              │
       └─────┬─────┘                              │
             ▼                                    │
       PUBLIC STOREFRONT                           │
             │                                    │
       ┌─────┴─────┐                              │
       ▼           ▼                              │
    PRODUCT      SESSION                          │
       │           │                              │
       └─────┬─────┘                              │
             ▼                                    │
          CHECKOUT                                │
             │                                    │
             ▼                                    │
         RAZORPAY                                 │
             │                                    │
             ▼                                    │
      VERIFIED PAYMENT                            │
             │                                    │
       ┌─────┴─────┐                              │
       ▼           ▼                              │
     ORDER       BOOKING                          │
       │           │                              │
       └─────┬─────┘                              │
             ▼                                    │
         FEE ENGINE ◄──── 8% Commission           │
             ▲          3% Transaction Fee ◄──────┘
             │
             ▼
          LEDGER
             │
             ▼
      CREATOR BALANCE
             │
             ▼
        WITHDRAWAL
             │
             ▼
          RAZORPAY
```

### The architectural rule for PayPage

**Keep the UI small, but make the financial core strict.**

You do **not** need dozens of modules or routes. The minimum complete product is:

**Authentication → Onboarding → Creator Dashboard → Link-in-Bio Storefront → Digital Products → 1:1 Sessions → Checkout → Razorpay → Payment Verification → Delivery/Booking → Fee Calculation → Ledger → Balance → Withdrawal → Admin Management.**

Everything else should be resisted unless it becomes genuinely necessary for these flows.

---

# 80. Clipping Campaigns (creator rewards for short-form video)

> **Authoritative:** `docs/clippingfeature.md` (WHAT), `docs/clippingphase.md` (build order).
> This section is the product-architecture summary only; the two documents above
> govern every detail.

PayPage lets the admin publish funded **Clipping Campaigns**. Creators join a
campaign, receive a server-issued 6-digit code, post a Reel / Short / TikTok
video with the code in the caption, and submit the URL. An admin manually
reviews each submission, types the verified view count, and approves — the
server computes the reward (`round(valid_views / 1000.0 × rate, 2)`), credits
it, and locks it until the creator stops the campaign or the admin closes it.

## Creator surface — `/dashboard?view=clips`

One `case 'clips'` in the dashboard switch, three tabs: **Browse** (joinable
campaigns with budget/schedule/platforms and the join reason when not
joinable), **My campaigns** (the copyable 6-digit code, status, clip counts,
earned/locked, Stop campaign), **My clips** (submit form, status, views, the
labelled non-persisted preview, the full review trail). Nav: creator Money
group + mobile overflow.

## Earnings integration

- The Earnings view shows a Clipping block (earned / locked / available) only
  when the creator has clipping history; locked money is labelled with its
  release conditions, never promised.
- `TransactionItem` renders `clip_reward` rows with the campaign title and a
  Locked/Unlocked pill. The ledger stays the only money record.

## Ledger integration

- One new `ledger_entries.type`: `clip_reward` — always non-negative, one row
  per approved clip (`unique (clip_id)`, `unique (ledger_entry_id)` on
  `clip_rewards`), chained like every other credit.
- The lock lives in `clip_rewards.status`, not in the ledger. Unlocking writes
  **no** ledger row.

## Withdrawal integration

- `creator_spendable_balance() = ledger balance − locked clipping rewards` is
  the single withdrawability definition, enforced inside
  `create_withdrawal_reservation` (both call sites). The failure shape gains
  only the additive `locked_clips` key; the withdrawal form explains the gap.
- No clipping wallet, payout rail, currency, fee or tax handling: clipping
  reuses the existing withdrawal system end to end.

## Invariants (re-asserted by the Phase 12 regression suite)

1. `sum(clip_rewards) <= budget_total`, enforced under a campaign row lock.
2. `sum(rewards) = reward_totals = budget_committed`; ledger clip credits =
   rewards, per campaign and per creator.
3. `valid_views` is written only by the PIN-gated admin RPC; no RPC accepts a
   client amount, rate, budget or creator id.
4. `clip_reviews` is append-only; rewards are immutable and undeletable.
5. Realtime extends the existing creator hook and admin registry; no second
   realtime system.
