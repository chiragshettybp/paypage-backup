
# PayPage — MVP Overview

> **PayPage is a free-to-use creator storefront that lets creators sell Digital Products and 1:1 Sessions from one link, while PayPage earns only when creators earn.**

### Pricing model

* **PayPage platform commission: 8%** of each successful sale's **gross** amount, deducted **before** the Creator's earnings are credited.
* **Payment gateway fees:** typically around **3%** of the transaction amount, depending on the gateway/provider. These are gateway charges and are separate from PayPage's 8% commission.
* **No upfront subscription fee.**
* PayPage grows when its creators grow.

Example:

```text
Customer pays                 ₹1,000
Payment gateway fee (~3%)       ₹30
PayPage commission (8%)         ₹80
Creator earnings credited       ₹890
```

**Commission is deducted at transaction time — the Creator's ledger, balance, and earnings always reflect the NET amount (₹890), never the gross (₹1,000).**

The exact gateway fee should be calculated from the actual payment-gateway transaction rather than hardcoded.

---

# 1. PayPage's Core Concept

The entire product revolves around this flow:

```text
Creator
   ↓
PayPage Account
   ↓
Link-in-Bio Storefront
   ↓
Digital Product / 1:1 Session
   ↓
Checkout
   ↓
Payment
   ↓
Delivery / Booking
   ↓
Creator Earnings
   ↓
Withdrawal
```

A creator gets a personal PayPage URL:

```text
paypage.com/@chirag
```

They put this link in their Instagram, YouTube, LinkedIn, X, or other social profiles.

When someone opens it, they see the creator's profile and available offerings.

---

# 2. Two Roles Only

PayPage has exactly **two system roles**:

### 1. Creator

A creator can:

* Create their PayPage
* Customize their link-in-bio storefront
* Create Digital Products
* Create 1:1 Sessions
* Receive customer payments
* See orders/bookings
* See earnings
* Manage their balance
* Withdraw earnings
* **Buy Digital Products and 1:1 Sessions from other creators**

### 2. Admin

Admin controls the PayPage platform.

Admin can:

* Manage creators
* Manage Digital Products
* Manage 1:1 Sessions
* Monitor orders
* Monitor payments
* Monitor creator balances
* Manage withdrawals
* View platform commission
* Handle refunds/payment issues where applicable
* Suspend/restore creators or offerings
* View platform-wide financial activity

There is **no separate customer role**.

---

# 3. Important: Creator Can Also Be a Buyer

This should be designed carefully.

There are **only two roles**, but a Creator can operate in two contexts:

```text
CREATOR MODE
↓
Selling my Digital Products / 1:1 Sessions

BUYING MODE
↓
Purchasing another creator's Digital Product / 1:1 Session
```

For example:

### Creator A

**@rahul**

sells:

> Java Interview Guide — ₹299

### Creator B

**@chirag**

wants to purchase Rahul's guide.

Chirag is still a **Creator account**.

He simply visits:

```text
paypage.com/@rahul
```

and purchases the Digital Product.

There is **no need to create a separate customer account**.

---

## Creator-to-Creator Purchase Flow

```text
Creator B
   │
   │ visits Creator A's PayPage
   ▼
Creator A Storefront
   │
   ▼
Digital Product
   │
   ▼
Checkout
   │
   ▼
Payment
   │
   ▼
Order Created
   │
   ▼
Product Delivered
   │
   ▼
Creator B can access purchase
```

For a 1:1 Session:

```text
Creator B
   ↓
Creator A's PayPage
   ↓
1:1 Session
   ↓
Select available slot
   ↓
Checkout
   ↓
Payment
   ↓
Booking created
   ↓
Confirmation
```

The key rule:

> **Account role determines permissions, not whether the person is currently buying or selling.**

Every registered account is a Creator.

---

# 4. Creator Onboarding

### `/register`

Creator enters:

```text
Name
Email
Password
Username
```

Example:

```text
Name: Chirag B P
Username: chirag
```

PayPage creates:

```text
paypage.com/@chirag
```

Then the creator completes their storefront.

---

# 5. Link-in-Bio Storefront

This is the creator's public PayPage.

### Example

```text
           ┌─────────────────────┐
           │       Profile       │
           │      Chirag B P     │
           │  Web Developer 🚀   │
           │                     │
           │ Instagram  YouTube  │
           │ LinkedIn    X       │
           └─────────────────────┘

           My Digital Products

      ┌─────────────────────────┐
      │ AI SaaS Starter Kit     │
      │ Templates + Resources   │
      │                         │
      │ ₹299                    │
      │ [Buy Now]               │
      └─────────────────────────┘


           1:1 Sessions

      ┌─────────────────────────┐
      │ 30-Min Mentorship       │
      │ Personal guidance       │
      │                         │
      │ ₹499                    │
      │ [Book Session]          │
      └─────────────────────────┘
```

The creator can customize:

* Profile photo
* Name
* Bio
* Social links
* Username
* Storefront appearance (via the Storefront builder at `/dashboard?view=storefront`): hero title, tagline, accent color, hero/background image (uploaded to the private `storefront-images` bucket), announcement banner, and which sections (Digital Products / 1:1 Sessions) are shown. The public page renders only a **published** config; Unpublish hides it without deleting saved work; publishing requires a verified email. The page is built with **HeroUI v3**, and the creator's accent color is applied as a scoped `--accent`/`--accent-foreground` CSS override so `paypage.com/@username` is dynamically themed per creator without affecting the rest of the app.
* Product/session presentation

The goal is that the URL itself becomes the creator's **link-in-bio**.

---

# 6. Digital Product

Creator creates:

### `/dashboard/products/create`

```text
Product name
Description
Price
Thumbnail
Digital file
```

Example:

**Product:** C++ Interview Preparation Guide

**Price:** ₹199

**File:** `cpp-interview-guide.pdf`

After publishing:

```text
paypage.com/@chirag
        ↓
C++ Interview Preparation Guide
        ↓
₹199
        ↓
Buy Now
```

---

# 7. Digital Product Purchase

Customer can be either:

* A non-registered buyer, or
* Another PayPage Creator

Flow:

```text
Product Page
     ↓
Buy Now
     ↓
Checkout
     ↓
Name
Email
Payment
     ↓
Payment Gateway
     ↓
Payment Successful
     ↓
Order Created
     ↓
Digital Product Access
```

The buyer receives access to the purchased file.

The purchase should also appear in their account under their **purchases**.

Importantly, this does **not** create a third role.

---

# 8. 1:1 Session

Creator creates a session:

```text
Session name
Description
Duration
Price
Availability
```

Example:

**30-Min Coding Mentorship**

₹499

Available:

```text
Monday
6 PM – 9 PM

Wednesday
6 PM – 9 PM

Saturday
10 AM – 1 PM
```

---

# 9. 1:1 Session Booking Flow

Buyer opens:

```text
paypage.com/@chirag
```

↓

Selects:

**30-Min Coding Mentorship**

↓

Sees available slots:

```text
25 Sep

6:00 PM
6:30 PM
7:00 PM
7:30 PM
```

↓

Selects:

**7:00 PM**

↓

Checkout

↓

Payment

↓

Booking created.

The creator sees:

```text
Upcoming Session

25 September
7:00 PM

Buyer: Rahul
Session: Coding Mentorship
Amount: ₹499
Status: Confirmed
```

The buyer receives the booking information after successful payment.

---

# 10. Checkout

PayPage should have a unified checkout experience.

### Digital Product

```text
┌────────────────────────────┐
│ C++ Interview Guide        │
│                            │
│ Price             ₹199     │
│                            │
│ Name                       │
│ Email                      │
│                            │
│ Payment                    │
│                            │
│ [ Pay ₹199 ]               │
└────────────────────────────┘
```

### 1:1 Session

```text
┌────────────────────────────┐
│ Coding Mentorship          │
│                            │
│ 25 Sep · 7:00 PM           │
│                            │
│ Price             ₹499     │
│                            │
│ Name                       │
│ Email                      │
│                            │
│ [ Pay ₹499 ]               │
└────────────────────────────┘
```

---

# 11. Payment Architecture

Payment should follow:

```text
Buyer
  ↓
PayPage Checkout
  ↓
Payment Gateway
  ↓
Payment Confirmation/Webhook
  ↓
PayPage
  ↓
Order/Booking
  ↓
Creator Balance
```

**Never credit creator earnings merely because the frontend says payment succeeded.**

The backend should verify the payment through the payment gateway/webhook.

This is particularly important for financial correctness.

**Banking-grade integrity (see architecture.md §3A):** PayPage is built like a financial product, not e-commerce display. Non-negotiable rules:
* **Ledger is the source of truth** — balances are always derived from the append-only `ledger_entries` ledger; every entry preserves `balance_after = balance_before + amount`; corrections are new entries, never edits.
* **Exactly-once outcomes** — idempotency keys on intents, unique `razorpay_payment_id`/webhook event ids, atomic all-or-nothing server transactions (order/booking + slot lock + fee snapshot + NET ledger credit). A replayed webhook or double-tap on Pay can never double-credit or double-charge.
* **No floating-point money** — money is `numeric(12,2)` in the DB and integer paise at the Razorpay boundary, converted exactly once; no float math.
* **Server-enforced state machines** — status values are constrained and legal transitions are enforced server-side; the frontend never decides financial state.
* **No internal escrow** — money settles directly via Razorpay; creators are credited the **NET** amount on verified capture. There are no held-funds/escrow/release states.
* **Reconciliation + audit** — every paid payment maps to exactly one order/booking and one NET ledger credit; financial status changes are recorded for admin audit (admin Payments view is the reconciliation surface).

---

# 12. Creator Earnings

Every successful transaction creates a financial record.

Example:

### ₹1,000 Digital Product

```text
Gross payment                 ₹1,000

Payment gateway fee             -₹30
PayPage commission (8%)         -₹80
────────────────────────────────────
Creator available balance       ₹890
```

> **Creator Earnings always means the NET amount.** The commission and transaction fee are deducted at verification time and only the NET (₹890) is credited to the Creator's ledger/balance. The gross ₹1,000 is never credited as earnings. It would be incorrect to credit ₹1,000 first and deduct ₹80 later.

The creator dashboard can show:

```text
Available Balance
₹12,450

Total Earned
₹28,900

Withdrawn
₹16,450
```

All of these figures are NET — commission is never part of them.

---

# 13. Creator Wallet / Balance

### `/dashboard/earnings`

The creator should be able to see:

```text
Available to Withdraw
₹12,450

Pending
₹1,200

Total Earnings
₹28,900
```

Transaction history:

```text
+ ₹890
C++ Interview Guide

+ ₹445
Mentorship Session

- ₹5,000
Withdrawal

+ ₹1,780
Digital Product
```

Every balance change should have an immutable transaction record (append-only ledger; edits are never allowed — reversals are new `withdrawal_reversal`/`adjustment` entries; see architecture.md §3A.1).

> Every `+` credit in the history is the **NET** amount earned (gross minus commission and fees, e.g. `+₹890`, `+₹445`). Withdrawals appear as `-` debits of the same NET balance. The commission/fees themselves are not separate creator-balance entries — they are recorded on the order/booking snapshot for accounting.

---

# 14. Withdrawal

Creator goes to:

### `/dashboard/withdrawals`

```text
Available Balance

₹12,450

Withdrawal amount
[ ₹5,000 ]

[ Withdraw ]
```

Creator can manage their payout details and request a withdrawal.

> Withdrawals operate on the Creator's **NET available balance** (the ledger balance, which only contains NET credits). The platform commission is never withdrawable — a Creator can withdraw up to the NET amount earned (e.g. `₹920` from a ₹1,000 sale with ₹80 commission, never `₹1,000`).

Flow:

```text
Creator
   ↓
Withdrawal Request
   ↓
Balance Validation
   ↓
Amount Reserved/Deducted
   ↓
Withdrawal Created
   ↓
Admin Reviews/Processes
   ↓
Payout
   ↓
Withdrawal Completed
```

Statuses:

```text
Pending
Processing
Completed
Failed
```

If a withdrawal fails, the amount should be safely returned to the creator's available balance according to the platform's transaction rules.

---

# 15. Admin Financial View

Admin needs a complete financial picture.

### `/admin/transactions`

Example:

```text
Order #10291

Gross                  ₹1,000
Gateway Fee              ₹30
PayPage Commission       ₹80
Creator Earnings        ₹890

Payment Status       Successful
```

> **Creator Earnings (₹890) is the NET amount credited to the creator's ledger — not the gross (₹1,000).** Gross, fees, and creator net must always be shown distinctly and the gross must never be labelled as creator earnings.

Admin should be able to trace:

```text
Payment
   ↓
Order
   ↓
Commission
   ↓
Creator Ledger
   ↓
Withdrawal
```

This gives you a proper financial audit trail.

---

# 16. Main Creator Dashboard

Keep the dashboard focused.

```text
PayPage

Dashboard
Products
Sessions
Orders
Bookings
Earnings
Withdrawals
Settings
```

Dashboard:

```text
Good morning, Chirag 👋

Available Balance
₹12,450

Total Earnings
₹28,900

Digital Product Sales
32

1:1 Session Bookings
18

────────────────────

Recent Activity

₹299  Product Sale
₹499  Session Booking
₹890  Product Sale
```

---

# 17. Admin Dashboard

Admin:

```text
PayPage Admin

Total Creators
1,240

Total Transactions
18,421

Gross Transaction Value
₹42,50,000

PayPage Commission
₹3,40,000

Pending Withdrawals
₹84,500
```

Admin sections:

```text
Creators
Products
Sessions
Orders
Bookings
Payments
Creator Balances
Withdrawals
Transactions
```

---

# 18. Recommended Core Routes

### Public

```text
/@username
/@username/product/:id
/@username/session/:id
/checkout/:id
/payment/success
/payment/failed
```

### Creator

```text
/register
/login

/dashboard
/dashboard/products
/dashboard/products/create
/dashboard/products/:id/edit

/dashboard/sessions
/dashboard/sessions/create
/dashboard/sessions/:id/edit

/dashboard/orders
/dashboard/bookings

/dashboard/earnings
/dashboard/withdrawals

/dashboard/settings
/dashboard/storefront
```

> Route convention note: the app implements dashboard/admin sections as **query-based views** (`/dashboard?view=products`, `/dashboard?view=storefront`, etc. — see architecture.md §5/§75 and the phase plan). The `/dashboard/...` paths above are the human-readable equivalents; both refer to the same pages.

### Admin

```text
/admin
/admin/creators
/admin/products
/admin/sessions
/admin/orders
/admin/bookings
/admin/payments
/admin/transactions
/admin/withdrawals
```

---

# 19. Core Database Structure

A clean MVP can revolve around these entities:

```text
profiles
   │
   ├── storefront settings
   ├── social links
   │
   ├── products
   │
   └── sessions


products
   │
   └── orders

sessions
   │
   └── bookings


orders
   │
   └── payments


payments
   │
   └── creator ledger


creator ledger
   │
   └── withdrawals
```

Important financial tables should maintain **immutable transaction/ledger records**, rather than simply updating a balance number without history.

---

# 20. Complete PayPage Working Flow

### Creator selling a Digital Product

```text
Creator registers
       ↓
Creates PayPage
       ↓
Adds Digital Product
       ↓
Publishes
       ↓
Shares paypage.com/@username
       ↓
Buyer opens page
       ↓
Clicks Buy
       ↓
Checkout
       ↓
Payment Gateway
       ↓
Verified Payment
       ↓
Order Created
        ↓
Digital Product Delivered
        ↓
Fee Engine: 8% PayPage commission calculated + gateway fee recorded
        ↓
CREATOR EARNINGS CREDITED = NET (gross − commission − gateway fee)
        ↓
Creator can withdraw
```

### Creator selling a 1:1 Session

```text
Creator creates session
       ↓
Sets price + availability
       ↓
Publishes on PayPage
       ↓
Buyer opens storefront
       ↓
Selects session
       ↓
Selects available slot
       ↓
Checkout
       ↓
Payment
       ↓
Payment verified
       ↓
Booking created
       ↓
Booking confirmation
        ↓
Fee Engine: 8% PayPage commission calculated + gateway fee recorded
        ↓
CREATOR EARNINGS CREDITED = NET (gross − commission − gateway fee)
        ↓
Creator can withdraw
```

### Creator buying from another Creator

```text
Creator A
   │
   └── sells Digital Product / 1:1 Session
                     │
                     ▼
              Creator B visits
              Creator A's PayPage
                     │
                     ▼
                  Checkout
                     │
                     ▼
                  Payment
                     │
                     ▼
              Product / Booking
                     │
                     ▼
             Purchase recorded
```

**Creator B remains a Creator throughout this entire process.**

That's the key architectural distinction: **PayPage has only two roles—Creator and Admin—but every Creator can both sell their own offerings and purchase offerings from other Creators.**

---

## PayPage MVP in one picture

```text
                         PAYPAGE
                            │
              ┌─────────────┴─────────────┐
              │                           │
           CREATOR                      ADMIN
              │                           │
              ▼                           ▼
       Personal PayPage             Platform Control
              │
       ┌──────┴──────┐
       ▼             ▼
Digital Product   1:1 Session
       │             │
       └──────┬──────┘
              ▼
        Public Storefront
              │
              ▼
           Checkout
              │
              ▼
      Payment Gateway
              │
              ▼
       Verified Payment
              │
       ┌──────┴──────┐
       ▼             ▼
Product Delivery   Booking
              │
              ▼
       Financial Ledger
              │
              ▼
       Creator Balance
              │
              ▼
          Withdrawal
```

### The product thesis

**PayPage = one link for creators to sell Digital Products and 1:1 Sessions, with zero subscription cost and an 8% platform commission only when a creator earns.**

That should be the **entire MVP scope** for now.
