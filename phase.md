# PayPage — Phase-by-Phase Implementation Plan

> **Source documents (read before coding, treat as source of truth):**
> 1. `docs/architecture.md` — Complete end-to-end application architecture (primary spec: sitemap, roles, payment flow, fee engine, ledger, admin, data model, dependency order).
> 2. `docs/app overview.md` — MVP overview and product flows (creator storefront, checkout, earnings, withdrawal, pricing example).
> 3. `supabase/migrations/20260919000000_init.sql` — the existing database/RLS implementation (schema is already defined there; do not reinvent it).
> 4. Storefront feature backend (already implemented, referenced in Phase 5): `supabase/migrations/20260919000002_storefront.sql` (creator storefront config + public view + storage bucket) and `supabase/functions/save-storefront/index.ts`.


This document is a **build plan**. It intentionally contains **no SQL**. Database work is handled through the project's existing Supabase workflow (`supabase/migrations/...`, `.env`, Edge Functions) while implementing each phase.

---

## 0. Global Ground Rules (apply to every phase)

1. **Stack is fixed:** React 19 + Vite + TypeScript, Tailwind CSS v4, React Router v6, TanStack Query v5, `@supabase/supabase-js`, `lucide-react`, Razorpay (payments) + Razorpay (payouts). **UI component library is HeroUI v3** (`@heroui/react` + `@heroui/styles`) — its styling tokens are the design system (see Global Conventions §2). Do **not** add other technologies, services, pages, or routes, and do **not** hand-roll components that HeroUI already provides.
2. **Two roles only:** `creator` (every registered account) and `admin`. There is **no customer role**. A Creator can both **sell** and **buy from other Creators**; a logged-in Creator is still a Creator while buying.
3. **Minimal routes:** Follow the documented route tree in `docs/architecture.md` §5 and §75. Dashboard/Admin sections use **query-based views** (`/dashboard?view=products`, `/admin?view=orders`) instead of many routes. Consolidate related states into one page where possible.
4. **No SQL in this plan:** schema/RLS lives in the existing migration; new DB capabilities (functions, triggers, edge functions) are added using the established Supabase workflow during the relevant phase.
5. **Security:** Supabase secrets are protected by RLS (never hardcode service role keys in frontend). Razorpay **secret keys live server-side only** (Supabase Edge Functions / server env). Never expose private payment credentials in React/Vite code or `VITE_*` env vars.
6. **Financial correctness (banking-grade):** The backend/webhook is the **only** source of truth for payments. Never credit creators merely because the frontend reported success. Money is never invented, double-counted, or created out of thin air:
   - **Ledger is the source of truth** — it is immutable/append-only; every entry records `balance_before`/`balance_after` and the invariant **`balance_after = balance_before + amount`** must hold for every row; balances are always **derived** from the ledger, never stored as authoritative numbers.
   - **Exact money, no floats** — money is stored as `numeric(12,2)`; at the Razorpay boundary amounts are handled in **integer paise** with a single exact INR↔paise conversion; no floating-point arithmetic is ever used for money.
   - **Fees are snapshotted at transaction time**; commission/fee rates apply to new transactions only.
   - **Idempotency** — every financial event (webhook, intent, withdrawal request) must be processable exactly once; use unique idempotency keys / unique constraints (e.g. on `razorpay_payment_id`) so replays and double-taps never double-credit or double-charge.
   - **Atomicity** — each financial mutation (capture → order/booking + slot lock + fee snapshot + ledger entry) executes server-side as a single all-or-nothing transaction; no intermediate states exposed to the client.
   - **State machines** — status transitions are governed by the documented legal transitions and enforced server-side; the frontend never decides financial state.
   - **Reconciliation + audit** — every paid payment maps to exactly one order/booking and one NET ledger credit; financial status changes are recorded for admin audit (Phase 9/10 reconcile payments ↔ orders ↔ ledger and flag mismatches).
   - **No internal escrow** — PayPage does not hold buyer funds; money settles directly via Razorpay and creators are credited the **NET** amount on verified capture. No "held funds," "escrow," or "release" states exist anywhere.
7. **Net-earnings rule (applies to Phases 6–10):** PayPage's commission is **deducted before** money is credited to a Creator's earnings. Creator **earnings and balance are always the NET amount** after applicable PayPage fees (commission + transaction fee). The gross sale amount is **never** credited to a Creator's balance, never shown as "earnings," and is **never withdrawable**. Canonical flow: buyer pays → server-side payment verification → gross amount → Fee Engine → commission deducted + transaction fee deducted → creator net amount → **ledger credit = net** → balance → withdrawal (of net only).
8. **Source of truth for authentication:** the **Core Account Identity Requirement** in this document supersedes minor auth details in the docs (the docs describe a 4-field signup; the auth requirements below add phone, real-time username availability, and Terms acceptance).
9. **Trust & error-prevention UX on money screens:** final confirmation before authorizing payment; Pay buttons disable immediately on click (no duplicate submission); real status is always shown (processing/success/failed/pending — never fake success); permanent, immutable transaction history; security reassurance is accurate, never decorative.

---

## 1. Authentication Requirements — Source of Truth

These requirements are the authoritative specification for the account/identity system and must be honored consistently across **every** phase (signup, login, email verification, password handling, username availability, user profile, session management, protected routes, role-based access, account flows, and any feature that depends on authentication).

### 1.1 Primary identity: `@username`

- The user's primary **public** identity is `@username` (e.g. `paypage.com/@chirag`). Username is **not** merely a display name.
- Username rules:
  - Must be **unique** across the platform.
  - Valid format: 3–20 characters; lowercase letters, digits, single underscores allowed; must start with a letter; no spaces, symbols, or unicode.
  - **Reserved usernames** (e.g. `admin`, `support`, `paypage`, `help`, `dashboard`, `login`, `signup`, `register`, `checkout`, `payment`, plus any existing numeric-only or system-reserved names) must be rejected.
  - **Real-time availability checking** during signup and whenever the username is changed.
  - Clear availability feedback: Available (green, `@name is available`), Unavailable (red), Invalid (red + rule hint), Checking (spinner). Debounced remote check.
  - Signup is **blocked** if the username is unavailable or invalid.
- Username is represented throughout the app as `@username` (headers, storefront, orders/bookings buyer display, admin lists, emails where shown).
- Username **can be changed later** (Account/PayPage settings). On change:
  - Availability is re-checked in real time (same rules as signup).
  - The change is atomic (single DB update with uniqueness enforcement + friendly conflict handling).
  - Ownership/authorization must not break: authorization is based on the authenticated account id, never on the username.
  - Public profile/storefront URLs resolve by username at request time, so changing the username changes the public URL; the old URL becomes a valid "not found" for other users (no redirect chain required for MVP).
  - The current owner's own links/UI refresh instantly after change.

### 1.2 Signup fields (collected, in order)

1. **Username** (`@username`, availability-checked as above).
2. **Phone number** — validated properly (Indian 10-digit mobile, normalized; no SMS/OTP verification). Stored on the profile.
3. **Email** — valid format; verified via **Supabase email verification**. **There is NO OTP flow and no email/SMS OTP system** anywhere.
4. **Password** — strong-password requirements (see below) + confirmation field + show/hide toggle.
5. **Terms & Conditions acceptance** — a required checkbox; signup is blocked without explicit acceptance. Privacy Policy and Terms links are accessible from the signup page (and from login/footer). Legal acceptance is recorded on the profile (`terms_accepted_at`). No silent acceptance. Consent copy stays neutral (no unsupported legal claims).

> The docs also collect a display **Name** at signup; keep a Name field (it is the display name, distinct from username) and carry it into the profile/onboarding.

### 1.3 Email verification (no OTP)

- Signup triggers Supabase confirmation email. After signup the user is clearly told: **verify your email before you can publish or withdraw**.
- Supabase email verification only (confirm links / PKCE callback). No OTP entry screens.
- Verification state comes from the Supabase session / `email_confirmed_at`.
- **Access gating (documented):**
  - Allowed while unverified: browse public pages, log in, view/edit own profile & settings, view dashboard, create/edit **drafts**.
  - Requires verified email: publishing (or activating) a Product or Session, going live in any selling context, requesting a **withdrawal**.
  - Unverified users see a persistent "verify your email" banner with a **resend verification** action; after verification succeeds the banner clears automatically (auth state refresh).
- Handle expired/invalid confirm links gracefully (Supabase error → friendly message + resend option).

### 1.4 Password handling

- Strong-password requirements shown live while typing: min 8 chars, at least one lowercase, one uppercase, one digit, one symbol. Enforced on the frontend and by Supabase policy.
- Password confirmation field ("Confirm password") that must match.
- Show/hide password toggles on both fields.
- **Forgot / reset password:** `/forgot-password` asks for email → Supabase reset link → reset page sets new password via Supabase. Handle invalid/expired reset links gracefully (friendly message, allow re-request).
- Change password (from Settings → Account) via Supabase for signed-in users.

### 1.5 Session management

- Supabase session persistence (local storage), `onAuthStateChange` listener, auth state via a React context.
- Protected/public route behavior:
  - Guest-only routes (`/login`, `/signup`, `/forgot-password`, `/reset-password`): a logged-in user is redirected (`/onboarding` if profile incomplete, otherwise `/dashboard`).
  - Creator-only: `/dashboard*`, `/onboarding`.
  - Admin-only: `/admin*`.
  - Everything under `/@username`, `/checkout`, `/payment/*`, `/` is public (checkout works for anonymous buyers).
  - Role comes from the profile (`creator` | `admin`); checks are not based on URL or client-only flags — backend/RLS enforce it too (admin pages also verify `is_admin()` through a server check).
- Logout clears session and returns to the landing page.

---

## 2. Global Conventions

- **Folder structure (simple):**

  ```
  src/
    main.tsx               # entry: QueryClient + Supabase provider + Router
    app/                   # Router + root layout + route guards
    lib/                   # supabase client, api helpers, fee engine, format utils, validators, constants
    hooks/                 # shared hooks (useAuth, useUsernameAvailable, useOnline etc.)
    components/ui/         # buttons, inputs, cards, modal, toast, skeleton, empty states, etc.
    components/layout/     # Navbar, Footer, DashboardSidebar, BottomNav, AdminSidebar
    features/
      auth/  onboarding/  profile/  storefront/  products/  sessions/
      checkout/  dashboard/  admin/  legal/
  ```

- **Server state:** TanStack Query for all Supabase reads; cache keys per domain (`products`, `sessions`, `orders`, `bookings`, `ledger`, `withdrawals`, `payments`, `settings`, `profiles`). Invalidate precisely on mutations (create/update/delete → invalidate affected domains; payment verified → invalidate orders + earnings + balance + dashboard; withdrawal changed → invalidate balance + earnings + withdrawals).
- **UI component library (HeroUI v3):** import components from `@heroui/react` (Button, Input, Select, Textarea, Card, Modal, Drawer, Table, Tabs, Badge/Chip, Alert/Toast, Spinner, Skeleton, Dropdown, Tooltip, Avatar, Switch/Checkbox, RadioGroup, Calendar, DatePicker etc.). Do **not** rebuild these from scratch. Keep `lucide-react` for icons. Custom primitives are only built where HeroUI has no equivalent (e.g., `Amount` INR formatter, `PageHeader`, `ErrorBoundary`, `NotFound`, `ConfirmDialog` wrapper). Styles are already wired in `src/index.css` (`@import "@heroui/styles"` after `tailwindcss`, plus PayPage token overrides — light mode is default, `.dark` available).
- **Dynamic storefront theming (Phase 5):** `paypage.com/@username` is fully dynamic/customizable per creator. The storefront page reads the creator's **published** config (`creator_storefront` → `accent_color`, hero/background image, banner, section visibility) and applies it by overriding CSS variables (`--accent`, `--accent-foreground`, hero/banner) **on the storefront scope only**, so each creator's page has its own theme without affecting the rest of the app. The base brand/accent tokens in `src/index.css` are the platform default; the storefront can override them at runtime.
- **URL state:** dashboard/admin section, search, and filters live in query params so refresh/back works (`/dashboard?view=orders&status=paid`).
- **Realtime (selective only):** payment status, orders, bookings, withdrawal status, balance for the current Creator; payments/withdrawals/orders/bookings for Admin. Do not enable realtime unnecessarily.
- **Money display:** INR formatting (`₹1,000.00`), consistent component for amounts; accounting-style negative values for withdrawals.
- **Loading/empty/error/success:** every data view needs skeleton loading, an empty state, an error state (retry), and inline success toasts. Hidden/401 → `/403`, missing → `/404`, crash boundary → `/500`.
- **Currency + fees:** commission and transaction-fee values are read from `platform_settings` (existing single-row table). **Never hardcode 8%/3%** anywhere in the UI or calculations; the shared **Fee Engine** reads current settings and any UI that shows fees must show the snapshotted values when displaying historical transactions.
- **Feels like one product:** shared typography, spacing, brand palette (existing `--color-brand-*` tokens), consistent buttons/forms/modals across creator, public, checkout, and admin.

---

## 3. Phase Map (overview)

The build follows the documented dependency order (`docs/architecture.md` §76), extended with the Authentication Requirements and an explicit Admin phase (the docs define substantial admin functionality: creators, products, sessions, orders, bookings, payments, withdrawals, settings).

```
Phase 0  Documentation + Codebase Audit
Phase 1  Project Foundation
Phase 2  Complete Authentication System
Phase 3  Onboarding + User Profile & @username Identity
Phase 4  Creator Core: Dashboard Shell + Products & Sessions Management
Phase 5  Public Storefront (Link-in-Bio) + Storefront Builder + Landing
Phase 6  Checkout + Razorpay Payment Architecture
Phase 7  Financial Engine + Earnings / Orders / Bookings
Phase 8  Withdrawals
Phase 9  Admin Platform Management
Phase 10 Security + Authorization + Edge Cases Audit
Phase 11 Complete UI/UX Polish
Phase 12 Full End-to-End QA
```

---

# Phase 0 — Documentation + Codebase Audit

**1. Phase name:** Documentation + Codebase Audit (pre-implementation).

**2. Phase objective:** Fully understand the documented product and map it to the existing repository before writing any feature code. Confirm the app builds and Supabase can connect. Produce the internal implementation checklist used to track every phase.

**3. Features included:**
- Re-read of all `docs/*` files and the existing migration/RLS.
- Repository inventory (already started): the app has stack config, `index.css` theme tokens, `.env`/`.env.example`, `index.html`, `public/favicon.svg`, and a full `supabase/migrations/20260919000000_init.sql`. No application code exists yet (`src/` has only `index.css` and `vite-env.d.ts`).
- Verification commands: `npm run typecheck`, `npm run build` (with no src code these surface only the missing entry file — resolve next phase).
- Verify `.env` contains `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; confirm `VITE_RAZORPAY_KEY_ID` is currently empty (noted as a prerequisite for Phase 6).

**4. Pages/routes included:** None (nothing to build).

**5. Components/UI that need to be built:** None.

**6. User flows:** None yet. Only flows documented (register → onboarding → dashboard → products/sessions → storefront → checkout → payment → earnings → withdrawal; admin management) are mapped to phases.

**7. Backend functionality:** Confirm the Supabase project URL/anon key are valid for the existing project. Confirm whether `20260919000000_init.sql` has been applied to the remote project (if not, apply it via the project's established Supabase workflow as part of Phase 1 prerequisite — schema is already defined, alt: it's applied in parallel with work). Confirm Auth is enabled (email provider) and Storage is available for product files.

**8. Authentication/authorization requirements:** Document the two roles and the fact that no auth code exists yet. Note the existing RLS policies already implement the access model described in the docs (creator→own data, admin→all, public→published storefront + availability read). Flag that username availability for **anonymous** signup will need a secure server check (described in Phase 2).

**9. Business logic:** Resolve and lock the product rules from the docs:
- Creator link-in-bio at `/@username`; products (₹) and sessions (₹ + slots).
- Anonymous and logged-in buyers; no customer role.
- 8% commission + 3% transaction fee, configurable by admin, snapshotted per transaction, centralized Fee Engine.
- Verified payment → order/booking → ledger → balance → withdrawal (Razorpay payout); idempotency; slot concurrency; product file security.
- Admin: manage creators/products/sessions/orders/bookings/payments/withdrawals/settings.
- Authentication: apply the **Authentication Requirements (§1)** as source of truth.

**10. Data/state requirements:** Inspect the existing entity/RLS model (`profiles`, `products`, `sessions`, `session_slots`, `orders`, `bookings`, `payments`, `ledger_entries`, `withdrawals`, `platform_settings`, `profile_storefront` view, `is_admin()` helper). Note where the Authentication Requirements need small additions to this model (prose only, no SQL):
- `profiles`: add `phone`, `terms_accepted_at`; keep `username`, `name`, `avatar_url`, `bio`, `social_links`, `role`, `is_suspended`, `storefront_visible`.
- Products `status`: `draft|published|archived`; Sessions `status`: `inactive|active|archived`; Slots `available|reserved|booked|cancelled`; Orders `pending|paid|failed|refunded`; Bookings `pending|confirmed|completed|cancelled|failed`; Payments `created|pending|authorized|captured|failed|refunded`; Withdrawals `pending|processing|completed|failed`; Ledger types `sale|withdrawal|withdrawal_reversal|adjustment`.
- Fee snapshot columns on orders/bookings already exist (commission/transaction-fee rates + amounts, creator net, version).

**11. How the documented product works:** (Distilled, to anchor all phases.)
1. Creator registers (`/signup`), verifies email, completes `/onboarding` (profile + PayPage + username).
2. Creator creates/storefront-configures Digital Products and 1:1 Sessions from `/dashboard`; publishes.
3. Anyone opens `paypage.com/@username` → storefront → product/session detail → checkout (`/checkout/:type/:id`) → Razorpay → verified payment → order/booking → digital delivery or slot lock.
4. Fees are snapshotted; creator balance accrues via ledger; creator requests withdrawal → Razorpay payout → admin supervises.
5. Admin uses `/admin` for platform management and fee configuration.

**12. How the feature connects with other parts of the application:** N/A — this phase only audits.

**13. Important validations:** Validate the dev loop works (`npm run dev`, `npm run typecheck`, `npm run build`) before starting Phase 1. Validate the Supabase URL/key pair round-trips with a trivial client connection (can be a temporary script).

**14. Edge cases:** Missing Razorpay keys (expected; note as prerequisite). Don't commit `.env` (already gitignored). The docs give credentials in `docs/promot` — treat them as already configured in `.env`; never paste secrets into code or this planning doc.

**15. Dependencies on previous phases:** None.

**16. Expected result after completing the phase:** A project that builds/connects, a confirmed inventory of what exists vs. what's missing, and a locked implementation checklist for Phases 1–12.

**17. Important implementation notes for the coding agent:**
- Keep this audit as a written checklist. Do not start creating pages randomly.
- Do not redesign the documented architecture. Where the docs conflict, prefer `docs/architecture.md`; where authentication is concerned, prefer §1 of this document.
- Do not write SQL into phase descriptions; implement any schema changes through the existing Supabase workflow when the relevant phase is executed.

---

# Phase 1 — Project Foundation

**1. Phase name:** Project Foundation.

**2. Phase objective:** Stand up the application shell: routing (all documented routes wired), global layouts & responsive navigation, the reusable UI component system, TanStack Query + Supabase client integration, auth-aware route guards, error pages, and a consistent visual language — so every later phase only adds concrete features.

**3. Features included:**
- React/Vite entry (`src/main.tsx`) with QueryClientProvider and Router; Supabase client singleton in `src/lib/supabase.ts`.
- Router with the full documented route table (minimal, no extra routes):
  - Public: `/`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/@username`, `/@username/product/:productId`, `/@username/session/:sessionId`, `/checkout/:type/:id`, `/payment/success`, `/payment/failed`, `/terms`, `/privacy`.
  - Creator: `/onboarding`, `/dashboard` (views overview/products/sessions/storefront/orders/bookings/earnings/withdrawals/settings), `/dashboard/products/new`, `/dashboard/products/:id`, `/dashboard/sessions/new`, `/dashboard/sessions/:id`.
  - Admin: `/admin` (views overview/creators/products/sessions/orders/bookings/payments/withdrawals/settings), `/admin/creators/:id`, `/admin/orders/:id`, `/admin/bookings/:id`, `/admin/withdrawals/:id`.
  - Errors: `/403`, `/404`, `/500`. All documented; no extra.
- Global layout: public Navbar + Footer (landing/storefront/legal), Creator app shell (desktop sidebar + mobile bottom nav as documented), Admin shell (desktop sidebar + mobile drawer). Protected public/creator/admin wrappers.
- UI: **HeroUI v3 components** imported from `@heroui/react` (Button, Input, Select, Textarea, Card, Table, Tabs, Badge/Chip, Modal, Spinner, Skeleton, Dropdown, Tooltip, Switch/Checkbox, Avatar, Toast etc.). `lucide-react` for icons. Custom primitives only where HeroUI lacks it: `Amount` (INR), `PageHeader`, `Logo`, `ErrorBoundary`, `NotFound`, `ConfirmDialog`. Login/signup use HeroUI form components (Input/PasswordInput/Checkbox) — no custom text inputs.
- Form components/helpers (validation error display, debounced async checks hook) built on HeroUI inputs + `Field`/`FieldError` patterns.
- Basic `useAuth` context (session + profile + role + verification state) driving route guards and header profile menu.
- Environment configuration read from `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_RAZORPAY_KEY_ID`.

**4. Pages/routes included:** Only `/403`, `/404`, `/500` fully rendered in this phase. All other routes are registered and render a placeholder “coming in phase N” state so navigation is real — but every placeholder is replaced by its real page in the phases below. No route is added later that isn't already registered here.

**5. Components/UI that need to be built:** the full set listed in §3 above, plus layout components: `PublicLayout` (Navbar + Footer), `CreatorLayout` (sidebar per docs §52: Overview / SELL: Products, Sessions, Storefront / ACTIVITY: Orders, Bookings / MONEY: Earnings, Withdrawals / SETTINGS: Settings; header "View PayPage" + profile; mobile bottom nav Home/Products/Sessions/Money/More), `AdminLayout` (sidebar per docs §53).

**6. User flows:** Booting the app; navigating public pages; attempting a protected route unauth → redirect to login (with return path); creator → admin overlap (a creator visiting `/admin` → `/403`); unknown routes → `/404`.

**7. Backend functionality:** Supabase client bootstrap and a health-check query (e.g., read `platform_settings`) to prove connectivity. Everything else comes in later phases.

**8. Authentication/authorization requirements:**
- `useAuth` exposes: `session`, `profile`, `role`, `isAdmin`, `emailVerified`, `signOut`.
- Guards: `GuestOnly`, `RequireAuth` (redirect `/login`), `RequireCreator` (role creator), `RequireAdmin` (role admin; also enforce server-side via the documented `is_admin()` RLS path).
- Profile incomplete → onboarding redirect (see Phase 3).

**9. Business logic:** Only structural: define shared constants (`APP_NAME`, commission/fee come from server — do not hardcode), build the Fee Engine module interface (`computeFees(gross, settings)` returning commission/transaction fee/net) even though it's first really used in Phase 6, and money/date formatting utilities. The Fee Engine is the **single source of truth** for the gross → commission → transaction fee → creator net split (no duplicated calculations in checkout, dashboard, earnings, orders, admin, or ledger); the `net` it returns is what a verified sale credits to the ledger.

**10. Data/state requirements:**
- Global state: auth (session/profile/role), verified-email state, minimal UI state (mobile nav open).
- Server state: TanStack Query configured with retry/error defaults; cache invalidation conventions established.
- URL state: the `view`/`status`/`q` query-param convention (no extra code yet).

**11. How the features work:**
- Route guards read the auth context and either render the layout or `<Navigate>`.
- The header profile menu shows avatar + `@username` once auth exists (Phase 3 fills it in).
- The ErrorBoundary catches render errors → `/500` with a "go home" action.

**12. How the feature connects with other parts of the application:** Everything runs through this shell: layouts render `Outlet`; guards wrap route groups; UI primitives are imported by every later page; the Fee Engine and formatters are used by checkout/earnings/admin.

**13. Important validations:** Typecheck and build pass; all registered routes resolve; guards redirect correctly; design tokens render (brand colors, Inter font); components are responsive at mobile/tablet/desktop widths.

**14. Edge cases:** Low network (query client offline states surface later); deep-linking a protected route returns the user there after login (use `location.state`/`from`); 403/404/500 are reachable and meaningful; long usernames/strings don't break layouts.

**15. Dependencies on previous phases:** None (Phase 0 checklist informs this only).

**16. Expected result after completing the phase:** A running, navigable, styled app skeleton that typechecks and builds cleanly, with a reusable component library and protected/public routing — the substrate for every later phase.

**17. Important implementation notes for the coding agent:**
- Keep the component system lean (no over-engineering). If a component isn't used by at least one real page soon, don't build it.
- Tailwind v4 is configured via `@theme` in `src/index.css` (brand palette already defined). Use utility classes; only add component classes where reused a lot.
- Use `lucide-react` for icons.
- Keep secrets out of the bundle: only `VITE_` public values in frontend; Razorpay secret key never touches the client.

---

# Phase 2 — Complete Authentication System

**1. Phase name:** Complete Authentication System (Supabase + the §1 Authentication Requirements).

**2. Phase objective:** Fully working signup, login, email verification, forgot/reset password, session handling, username availability, and account-related auth flows — exactly as specified by the Authentication Requirements (§1), with no OTP anywhere.

**3. Features included:**
- Signup (`/signup`): Username, Phone, Email, Password, Confirm Password, Terms & Conditions checkbox, Privacy/Terms links, strong-password hints, show/hide, real-time username availability.
- Email verification via Supabase confirmation link; "verify your email" screen/state; resend verification; gating of publish/withdraw until verified.
- Login (`/login`): email + password, error handling, session persistence, post-login redirect logic (incomplete profile → `/onboarding`, complete → `/dashboard`; return-to path).
- Forgot password (`/forgot-password`): request reset link.
- Reset password (`/reset-password`): set new password via Supabase; graceful handling of invalid/expired links.
- Logout & session invalidation (header profile menu -> Sign out).
- Terms and Privacy pages (`/terms`, `/privacy`) reachable from signup/login/footer (legal, minimal copy).
- Duplicate email / duplicate username handling, invalid email/phone/password validation, loading states, rate-conscious UX (disable resend briefly), auth error normalization to friendly messages.

**4. Pages/routes included:**
- `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/auth/callback` (Supabase PKCE/confirm redirect handler — technical necessity, not a product route), `/terms`, `/privacy`. Login/signup share an auth layout (card, logo, links between them).

**5. Components/UI that need to be built:**
- `SignupForm`, `LoginForm`, `ForgotPasswordForm`, `ResetPasswordForm`, `UsernameField` (async availability), `PhoneField`, `PasswordRequirements` (live checklist), `StrengthMeter`, `VerifyEmailNotice` (banner + resend), `AuthLayout`, `LegalLayout` (terms/privacy pages), `AuthCallbackPage`.

**6. User flows:**
- New user: signup → success screen "We sent a verification email" → open email → confirm link returns to app (via `/auth/callback`) → session now verified → redirected to `/onboarding`.
- Existing user: login → onboarding if profile incomplete else dashboard.
- Unverified user tries to publish/withdraw later: blocked with banner + verification resend.
- Forgotten password: forgot-password → email → reset → new password → login.
- Username checking: type → debounce → check → feedback; can’t submit while checking/unavailable.
- Terms not accepted: submit disabled + inline error pointing to the checkbox.

**7. Backend functionality:**
- Supabase Auth: `signUp` (with user metadata: username, name, phone), `signInWithPassword`, `resetPasswordForEmail`, `updatePassword`, `resend` (type=signup to resend verification), `updateUser` for changing email-verified state only via Supabase (no direct writes).
- The existing `on_auth_user_created` trigger creates the profile shell; extend the metadata mapping (via the migration workflow) so username/name/phone/terms-accepted land on the profile. Username uniqueness is enforced at the DB layer (unique index) with friendly surface errors.
- Username availability endpoint: a server (RPC-style, security-definer) check reachable from anon clients **without** exposing other profile fields: checks format → reserved list → uniqueness; returns `{ available, reason }`. This is the only auth-related schema/function addition; implement through the project's Supabase workflow.

**8. Authentication/authorization requirements:**
- All §1 requirements. Email verified is read from the session; a `useIsVerified` hook/derived value drives gating.
- Protected/guest routes per §1.5. Role from profile; `is_admin()` server helper guards admin actions.

**9. Business logic:**
- Username rules (§1.1) — single source of truth shared between signup, onboarding, and settings.
- Phone: normalise to digits; validate Indian 10-digit mobile (starting 6–9); stored, never used for OTP.
- Password strength rules (§1.4); reset flow uses Supabase infrastructure only.
- Legal: `terms_accepted_at` recorded at signup; T&C + Privacy links always reachable; no silent acceptance.

**10. Data/state requirements:**
- Auth context (session, profile, isVerified, role).
- TanStack Query: `useUsernameAvailable` (debounced), auth mutations (`useSignUp`, `useLogin`, `useResetPassword`, `useForgotPassword`), auth/profile queries.
- URL state: `?redirect=`/`from` for post-login return.

**11. How the features work:**
- Signup calls Supabase `signUp`; on success, the app navigates to the "check your email" state and can keep the session (Supabase may create an unconfirmed session — verification gating prevents publishing). Once confirmed, the callback route exchanges the code for a session and the auth context refreshes.
- Username input is debounced (~400 ms) and queries the availability RPC; race-safe (ignore stale responses) so the last typed value wins.
- Verification gating helpers (`canPublish`, `canWithdraw`) all read `emailVerified`.

**12. How the feature connects with other parts of the application:**
- Auth context is consumed by route guards (Phase 1), header/profile (Phase 3), publish/withdraw actions (Phases 4/8), checkout prefill (Phase 6), and admin checks (Phase 9).
- Profile created at signup is the join point for Phase 3 (onboarding/profile/settings).

**13. Important validations:**
- Username: format, length, reserved list, availability (both taken and invalid states), race conditions on rapid typing.
- Email: RFC-ish format check; duplicate email → Supabase "already registered" surfaced inline.
- Phone: empty/valid/invalid length/invalid prefix.
- Password: all strength rules; confirm-match; show/hide toggles.
- Terms: must be checked.
- Reset link: valid use; expired/invalid token → friendly "link invalid or expired, request again".

**14. Edge cases:** Email already registered (different message than generic), network failure mid-check, resend throttling, confirming email on a new device/browser, direct navigation to `/reset-password` without a token, already-logged-in user hitting `/signup`, and unverified-user hitting login repeatedly.

**15. Dependencies on previous phases:** Phase 1 (components, guards, client).

**16. Expected result after completing the phase:** A user can fully sign up with the authentication requirements (username availability, phone, strong password, T&C), verify email (no OTP), log in/out, and reset a password; unverified users can't publish or withdraw; all auth routes have proper loading/error/success states.

**17. Important implementation notes for the coding agent:**
- No OTP implementation anywhere. Supabase email verification only.
- The username availability function and profile-trigger metadata mapping are the only schema/function changes here — implement via the Supabase workflow (migration) and keep them minimal.
- Store phone and terms acceptance on the profile; never store passwords outside Supabase.
- Keep auth state refreshing after verification (listen for `SIGNED_IN`/`USER_UPDATED` and re-query the profile).

---

# Phase 3 — Onboarding + User Profile & @username Identity

**1. Phase name:** Onboarding + User Profile & `@username` Identity.

**2. Phase objective:** Complete the creator identity layer: one multi-step onboarding screen, a public profile, editable profile/PayPage/social/payout/account settings, and safe username changes — with `@username` as the identity used consistently across the app.

**3. Features included:**
- **Onboarding (`/onboarding`)** — single route, multi-step (documented §11): Step 1 Profile (photo, name, bio) → Step 2 PayPage (username + availability, social links) → Step 3 Finish ("Your PayPage is ready 🎉", the `paypage.com/@username` URL, Go to Dashboard). Redirected here after signup and whenever profile is incomplete at login.
- **Settings (`/dashboard?view=settings`)** — tabs/sections: Profile (name, avatar, bio, phone), PayPage (username + availability + public URL, storefront visibility toggle), Social Links (Instagram, YouTube, LinkedIn, X), Payout Details (Razorpay payout info: account holder, account number, IFSC — validated shape, used in Phase 8), Account (email display, change password, logout).
- **Username change flow**: real-time availability re-check, atomic change, frontend/backend concurrency safety, immediate refresh of `@username` display and own PayPage link.
- **Public profile identity** everywhere: header (avatar + `@username`), dashboard, seller-facing order/booking displays, admin lists.
- Avatar upload (Supabase Storage) with preview, delete, size/type limits.

**4. Pages/routes included:** `/onboarding`; `/dashboard?view=settings` (already registered in Phase 1). No new routes.

**5. Components/UI that need to be built:** `OnboardingWizard` (+ its 3 steps), `AvatarUploader`, `SettingsTabs` (Profile/PayPage/Social/Payout/Account sections), `SocialLinksEditor`, `PayoutDetailsForm`, `UsernameChangeField` (reuses `UsernameField` from Phase 2), `ConnectedPhoneField`.

**6. User flows:**
- Post-signup → onboarding Step 1 → Step 2 (username editing, live availability) → Step 3 (PayPage URL, go to dashboard).
- Existing user with empty name/username → forced onboarding on login.
- Settings → PayPage → change username → availability check → save → toast "Username updated: @newname"; header/PayPage link refresh; other users' view of old URL now 404.
- Settings → Account → change password → Supabase update; logout.
- Settings → Payout → enter payout details → validated + saved (needed before withdrawals in Phase 8).

**7. Backend functionality:**
- Profile read/update via Supabase (RLS: owner or admin). Avatar upload to a private Storage bucket (owned by user) and saving the resulting public/avatar URL on the profile (avatar may be publicly served via a restricted policy; the main product file bucket is NOT public — see Phase 6).
- Username update: unique constraint + availability RPC (reuse Phase 2); friendly conflict handling on save race.
- Storefront visibility toggle (profile field, honored by public RLS + Phase 5 UI).
- Terms/legal: terms page reachable; acceptance already recorded at signup (§1.5 of the identity requirements).

**8. Authentication/authorization requirements:** Owner-only for own profile edits; admin may view/alter suspensions and role only via the existing patterns. Payout details are owner-only (RLS) and must never be exposed publicly or to other creators. Change-password requires an active session.

**9. Business logic:** Username change must not break ownership (authorization is by user id). `@username` is the display identity in headers, storefronts, orders, bookings, admin views. Storefront visibility: turning it off hides the public PayPage and its offerings from anonymous (Phase 5 honors it). Profile completeness flag = has name + username (drives onboarding redirect).

**10. Data/state requirements:** Profile query key (`profiles/me`), onboarding mutation, settings mutations; the auth context profile is refreshed after username/avatar changes so headers update everywhere. TanStack invalidation: `profiles/me` invalidated post-update.

**11. How the features work:** Onboarding is one component holding step state and persisting progressively (or a single save at each step). Settings sections each have their own save (toast confirmations). Username save validates availability again server-side at save-time, not just at typing time.

**12. Connections:** Profile feeds: storefront (Phase 5), checkout prefill + ledger/displays (Phase 6/7), withdrawal payout info (Phase 8), admin creator detail (Phase 9).

**13. Important validations:** Avatar type/size; name non-empty; username rules (§1.1) incl. re-check; phone format; social link URL format (allow blank); payout details required fields + IFSC pattern; storefront visibility boolean.

**14. Edge cases:** Username taken between check and save (handle server conflict gracefully); avatar upload failure/oversize; leaving onboarding mid-way (profile incomplete → return to onboarding); changing username that other creators' checkout pages reference (they resolve dynamically, no stale data); unverified email users changing profile (allowed).

**15. Dependencies on previous phases:** Phase 2 auth + profile row.

**16. Expected result after completing the phase:** A complete, safe identity system: onboarding done, `@username` shown consistently, username changeable with real-time availability and no authorization breakage, profile/payout/social settings editable.

**17. Important implementation notes for the coding agent:** Reuse `UsernameField` from Phase 2 for the change flow to guarantee identical validation. Ensure the RLS already granted to the client can't let other users update someone else's profile — enforce via the owner policy only.

---

# Phase 4 — Creator Core: Dashboard Shell + Products & Sessions Management

**1. Phase name:** Creator Core — Dashboard + Digital Products & 1:1 Sessions Management.

**2. Phase objective:** Build the creator's working area: the dashboard shell with all documented sections, the overview, and full create/edit/publish/delete management for Digital Products and 1:1 Sessions (including availability slots). Payments come later — this phase is creation and lifecycle management.

**3. Features included:**
- **Dashboard shell** (`/dashboard`, query-based views): overview, products, sessions, orders, bookings, earnings, withdrawals, settings. Desktop sidebar per docs §52; mobile bottom nav (Home/Products/Sessions/Money/More). Header: "View PayPage" + profile.
- **Overview** (`?view=overview`): greeting, stat cards (Available Balance, Total Earnings, Product Sales, Session Bookings — zero-safe until payments exist), recent activity list (orders/bookings/transactions once they exist), quick actions (+ Product, + Session, View PayPage, Withdraw).
- **Products** (`?view=products`): list with search/status filter, each row shows title, ₹price, status pill (draft/published/archived), actions (Edit, Publish, Unpublish, Delete, View public page). Empty state per docs.
- **Product create** (`/dashboard/products/new`): Title, Description, Price, Thumbnail (upload), **Digital file** (upload, private storage).
- **Product view/edit** (`/dashboard/products/:id`, one page for view+edit): details, price, file preview/replace, status; Save, Publish, Unpublish, Delete (confirm dialog), View Public Page.
- **Sessions** (`?view=sessions`): list with status (inactive/active/archived) + actions (Edit, Activate/Deactivate, Delete, View public page). Empty state.
- **Session create** (`/dashboard/sessions/new`): Title, Description, Duration (minutes), Price, Availability (a way to define recurring available windows — see notes).
- **Session view/edit** (`/dashboard/sessions/:id`): details/price/duration/status plus **slots management** (add/cancel available slots; starting/ending times; booked slots shown read-only).
- Loading/empty/error/success states for every list and form.

**4. Pages/routes included:** `/dashboard` (views), `/dashboard/products/new`, `/dashboard/products/:id`, `/dashboard/sessions/new`, `/dashboard/sessions/:id`. All already registered in Phase 1.

**5. Components/UI that need to be built:** `DashboardOverview`, `ProductsList`, `ProductForm` (shared create/edit), `FileUploader`, `ThumbnailUploader`, `ProductStatusActions`, `SessionsList`, `SessionForm` (shared create/edit), `SlotEditor` (list + add/cancel slots), `EmptyState` variants, `ConfirmDialog` usage for deletes, `StatCard`, `RecentActivity`.

**6. User flows:**
- Dashboard → Products → Create → fill form + upload file → Save as draft → list; Publish → appears on public PayPage (Phase 5 shows it).
- Edit a draft/product; replacing the digital file or price updates the record (published items update immediately on the public page).
- Unpublish hides from public; Delete asks confirmation and removes file from storage.
- Dashboard → Sessions → Create → details + set availability → Save → Activate → slot editor → add concrete time slots.
- Cancel an unused available slot; booked slots cannot be edited/deleted (their lifecycle is payment-driven, Phase 6).

**7. Backend functionality:**
- CRUD on `products`, `sessions`, `session_slots` via Supabase (RLS owner-scoped already in the migration).
- File uploads to **private** Supabase Storage bucket (`products-files`) — owned by creator; thumbnail to a separate (optionally public-read) bucket. Product digital files are NOT publicly readable (security §77.8; access is granted to buyers in Phase 6).
- Status transitions validated server-side (only owner may change own items).

**8. Authentication/authorization requirements:** Creator-only routes. Ownership enforced by RLS (creator_id = auth.uid()). **Publishing/activating requires a verified email** (per §1.3 gating) — surface a clear verification prompt otherwise. Draft creation is allowed unverified.

**9. Business logic:**
- Price is in INR, > 0. Products start `draft`; published products are visible on the storefront only when the storefront is visible and the creator isn't suspended (RLS already enforces).
- Sessions start `inactive`; slots: `available` until Phase 6 reservation/booking flows consume them; slots must be in the future and non-overlapping per session; duration comes from the session.
- Deleting a product/session that has orders/bookings: keep it simple and safe — block delete when paid bookings/orders reference it live history (offer "archive" instead), OR archive and soft-hide. (Docs don't specify; choose the least-surprise: disallow hard delete once real purchases exist; allow archive.)
- Overview numbers are computed from existing tables (orders count, bookings count, balance from ledger — all zero until later phases).

**10. Data/state requirements:** TanStack Query keys `products`, `sessions`, `slots`, queries for lists (with status/search filters from query params) and single records; cache invalidation on create/update/status change so dashboard overview and later public storefront refresh. Upload mutation state (progress indicator).

**11. How the features work:** Product/session forms are controlled components with validation; file upload via Supabase storage returns path/URL saved into the row. Lists use the documented query-param filters (`?view=products&status=published`).

**12. Connections:** These records are the storefront data (Phase 5), the checkout validation source (Phase 6), the admin management lists (Phase 9), and the seed of orders/bookings (Phase 6/7).

**13. Important validations:** Title/description required lengths; price > 0 with sane maximum; file present + allowed types (PDF, ZIP, doc, etc.) + size cap (e.g., 100 MB); thumbnail image type/size; duration > 0 integer; slot start in the future; end > start; no overlapping slots for the same session; status values constrained.

**14. Edge cases:** Upload larger than limit; no file on publish (block publish with hint); deleting while files still referenced; slot timezone handling (store UTC, display in creator's and buyer's local time — document the chosen convention, e.g., store UTC and render local); archived items hidden from public but visible to owner; restore from archived (re-publish); very long titles in lists/cards.

**15. Dependencies on previous phases:** Phase 1 (shell/components) and Phase 2/3 (auth + `@username` + profile completeness).

**16. Expected result after completing the phase:** A creator can fully manage their Digital Products and 1:1 Sessions from the dashboard with uploads, statuses, validation, and safe delete — all in the documented dashboard shell with complete UX states.

**17. Important implementation notes for the coding agent:**
- Do NOT build payment code here. Order/booking/ledger views render their empty states until Phases 6–8.
- Use the private file bucket and never expose `file_path` publicly (public storefront excludes it).
- Keep slot editing minimal: creators add discrete time slots (they can be generated from a picked range, e.g., pick start/end of an availability window and generate 30- or 60-min increments matching session duration). Do not over-build scheduling.

---

# Phase 5 — Public Storefront (Link-in-Bio) + Landing

**1. Phase name:** Public Experience — Landing + Link-in-Bio Storefront + Storefront Builder.

**2. Phase objective:** Make PayPage publicly explainable and give creators their shareable storefront: the landing page, `paypage.com/@username`, product detail, and session detail with slot selection — all rendered from published live data, respecting storefront visibility and suspension — plus the creator-side **Storefront builder** (`/dashboard?view=storefront`) that customizes that public page (identity, hero/tagline, accent color, background, banner, section visibility) and publishes it.

**3. Features included:**
- **Landing (`/`)**: Navbar (logo, Login, "Create your PayPage"), Hero + primary CTA → `/signup`, How It Works, a storefront example, Pricing Model (commission 0% upfront; 8% commission + gateway fees on earnings — values read from platform_settings where shown), CTA, Footer (with Terms/Privacy).
- **Storefront (`/@username`)**: profile photo, display name, bio, social links (Instagram, YouTube, LinkedIn, X), sections for Digital Products (published cards: thumbnail, title, price, Buy Now) and 1:1 Sessions (cards: title, duration, price, Book Session). Reads the `profile_storefront` view + public RLS policies. Appearance is driven by the creator's published storefront config (see builder below).
- **Storefront builder (`/dashboard?view=storefront`)**: the creator's customization screen for their link-in-bio — edit hero title + tagline, choose accent color, upload hero/background image, set an announcement banner, toggle which sections are visible (products/sessions), and Publish / Unpublish with a live preview. Persists to the `creator_storefront` config via `save-storefront`; the public page renders only the **published** config.
- **Product detail (`/@username/product/:productId`)**: thumbnail, title, description, price, Buy Now → `/checkout/product/:productId`. Prevents buying your own published product (edge case, see notes).
- **Session detail (`/@username/session/:sessionId`)**: title, description, duration, price, available slots grouped by date; "Continue" passes the chosen slot → `/checkout/session/:sessionId?slot=<slotId>`.
- Public handling of: unknown username, unknown/hidden/archived product or session, suspended creator, storefront visible=false, deactivated session, unpublished product → `@username` 404 variants or "unavailable" states (docs §8/9 + error states §62).
- Share-friendly URL behavior: everything keyed off `@username`; direct linking works; page title/meta use the creator name.

**4. Pages/routes included:** `/`, `/:username` (parsed as `/@username`), `/@username/product/:productId`, `/@username/session/:sessionId`, and `/dashboard?view=storefront` (the builder). All registered in Phase 1.

**5. Components/UI that need to be built:** `PublicHeader`/`Footer`, `LandingHero`, `HowItWorks`, `StorefrontExample`, `PricingSection`, `StorefrontProfileCard`, `ProductCard`, `SessionCard`, `ProductDetail`, `SessionDetail` (+ date-grouped slot picker), `StorefrontUnavailable`, `StorefrontEmpty`; and the builder: `StorefrontBuilderPage`, `StorefrontIdentityForm` (hero title / tagline / banner), `AccentColorPicker`, `HeroImageUploader` (uploads to the `storefront-images` bucket), `SectionVisibilityToggles`, `PublishControls` (Publish/Unpublish + saved state), `StorefrontLivePreview` (renders the storefront from the working config).
- Build these from **HeroUI v3 components** (`@heroui/react`): `Card`, `Button`, `Tabs`, `Switch`, `Input`, `Select`, `Badge`/`Chip`, `Tooltip`, `Spinner`/`Skeleton`, `Toast`. The storefront's chosen accent color is applied as a scoped `--accent`/`--accent-foreground` override on the preview and the public page.

**6. User flows:**
- Visitor opens a creator link → storefront → Buy Now on a product → product detail → Buy Now → checkout.
- Visitor opens a session → picks a slot → Continue → checkout with slot.
- Visitor opens `paypage.com/@someoneunknown` → Not Found copy with suggestion to create a PayPage.
- Creator opens their own published page after publishing → sees their items.
- Creator edits hero/accent/background/banner in the builder, previews live, hits Publish → public page updates immediately.

**7. Backend functionality:** Public reads only, all already permitted by RLS (published products / active sessions / available slots / storefront view). No private fields exposed. `@username` → profile lookup by username (unique index).
- Storefront builder config: the `creator_storefront` row + public `creator_storefront_public` view + `storefront-images` bucket + `save-storefront` Edge Function **already exist as backend work from the Storefront feature task** (migration `20260919000002_storefront.sql`); this phase only builds the frontend that uses them via `fetchMyStorefront`/`saveStorefront`/`uploadPublicFile`/`validateStorefrontConfig` in `src/lib`.

**8. Authentication/authorization requirements:** Fully public (anon). No login required. Logged-in users see the same storefront (bonus: if the visitor is logged in and it's their own storefront, a small "Manage" link can appear, but keep it minimal).

**9. Business logic:**
- Storefront visibility: if `storefront_visible=false` or `is_suspended=true` → show "This PayPage is not available" (no content leak).
- Products shown only when `status='published'`; sessions only when `status='active'`; slots only when `available`.
- Buying your own thing: disallow with a friendly message (docs don't specify; simplest safe rule — a creator can't purchase their own item).
- Storefront builder: config is validated server-side by `save-storefront` (strict per-field shape/limits: hero/tagline/banner lengths, allowed accents, image URL/path within `storefront-images`). Only a **published** config surfaces on the public page; Unpublish hides the customization without deleting saved work. Requires verified email (Phase 2) to publish.

**10. Data/state requirements:** TanStack Query keys `storefront/:username`, `product/:id`, `session/:id`, `slots/:sessionId`, `myStorefront`. When a published state changes, Phase 4 invalidates these keys so the public page updates (Phase 5 builder invalidates `storefront/:username` on publish). Loading skeletons; empty storefront state ("This creator hasn't added anything yet").

**11. How the features work:** URL username param resolves the profile once; the page then queries products/sessions in parallel; detail pages query single records + confirm they belong to the expected username (prevents id-only leaks showing a mismatched page). Slot picker groups available slots by local date. The builder loads the creator's saved config (`creator_storefront`), edits locally with live preview, and Publish calls `saveStorefront` (JWT-authenticated, `is_suspended`-guarded) to atomically upsert + set published.

**12. Connections:** Entry point for checkout (Phase 6). Storefronts surface data created in Phase 4. Landing CTA feeds signup (Phase 2). Admin disable/enable (Phase 9) reflects here automatically via RLS.

**13. Important validations:** Username path handling (only valid `@username`-shaped segments); product/session id must belong to the requested storefront; slot belongs to the session; slots must still be available and in the future when selected (re-validate at checkout start).

**14. Edge cases:** Very long bios/social lists; empty product section vs empty session section; creator with no items (still show profile + empty message); suspending a creator mid-view (next query hides content); deep-link to an old unpublished item; URL case-insensitivity for usernames (store lowercase, match lowercased).

**15. Dependencies on previous phases:** Phase 4 data + RLS; Phase 1 components.

**16. Expected result after completing the phase:** Anyone can open a creator's link-in-bio and browse published Digital Products and active 1:1 Sessions with complete states, ready to hand off to checkout; and each creator can customize + publish their storefront appearance from the dashboard.

**17. Important implementation notes for the coding agent:** No payment UI here (the Buy buttons link to checkout). Keep the storefront performance light (single profile query + one products query + one sessions query + one slots query per page). Do not expose `file_path`, contact details, or payout info publicly.

---

# Phase 6 — Checkout + Razorpay Payment Architecture

**1. Phase name:** Checkout + Razorpay Payment Architecture.

**2. Phase objective:** The financial heart: unified checkout for products and sessions, Razorpay order creation, client-side Razorpay checkout, server-side webhook verification + signature check, idempotent payment processing, secure delivery of digital files, and atomic slot locking — with success/failure/cancelled/pending states.

> **Prerequisite:** Working Razorpay credentials. `VITE_RAZORPAY_KEY_ID` (public, safe) and the **Razorpay key secret (server-side only)** must be provided by the project owner and configured in the Supabase Edge Function secrets / server env. Phase 6 can be developed against Razorpay test mode.

**3. Features included:**
- **Unified checkout (`/checkout/:type/:id`)**: order summary card (product name + ₹price, or session + selected slot date/time + ₹price), buyer Name + Email fields (prefilled when logged in; anonymous buyers allowed), a secure note that payment is processed via Razorpay, total to pay. One page for both types; session checkout requires `?slot=`.
- **Payment initiation (server-side)**: an Edge Function (e.g., `create-checkout-intent`) validates the offering + slot, recomputes amounts from the DB (never trusts client), snapshots fees via the Fee Engine (reads `platform_settings`), creates a Razorpay Order, persists a `payments` row (status `created`/`pending`) plus a pending `orders`/`bookings` row, returns order id + razorpay order data. **Naming note:** the Razorpay "order id" and PayPage's `orders` table ids are distinct — store the razorpay order id on the `payments` row and link by reference.
- **Razorpay checkout (frontend)**: load Razorpay checkout.js with the public key id; amount in **integer paise** (single exact INR→paise conversion; no floating-point money math anywhere); `order_id` from the intent; success handler does NOT trust the popup alone — it triggers server-side verification. **Trust UX:** show a final confirmation with the exact amount before opening the popup; the Pay button disables immediately on click so a double tap can never produce two charges; never claim success based on the popup callback.
- **Webhook (`razorpay-webhook` Edge Function)**: verify `X-Razorpay-Signature` with the secret; handle `payment.captured`, `payment.failed`, `payment.refunded` (and payout events in Phase 8). **Idempotent**: ignore duplicates (keyed on razorpay payment/event id).
  - `payment.captured` → mark payment `captured`, create/confirm the order (`paid`) or booking (`confirmed`), **atomically book the slot for sessions**, create the buyer-access record, run the **Fee Engine snapshot**, then write the **ledger entry** (`sale`, balance_before/after) for the creator's **NET amount (`creator_net_amount` = gross − commission − transaction fee)** and update balances. The gross amount is never credited to the creator.
  - `payment.failed`/cancel → mark original order/booking `failed` (or leave a "failed" payment record for referral).
  - `payment.refunded` → mark order `refunded` (and, per docs, handle refunds/payment issues in admin).
- **Verification endpoint**: a second server call (e.g., `verify-payment`) the frontend invokes after the Razorpay popup closes — it re-fetches the Razorpay payment and/or awaits webhook-processed state so the success page shows **real** state, never fake success.
- **Result pages**: `/payment/success` (real verified state; product → access/download UI; session → booking confirmation details) and `/payment/failed` (reason-aware message, Try Again returned to the item), plus handling for cancelled (treated as failed flow with a neutral message) and pending/processing (poll until resolved).
- **Digital delivery**: buyers who paid get secure access — a server-issued short-lived signed URL to the product file from the private bucket, or a download flow checked against paid status (no public file URLs).
- **Purchases recorded**: logged-in buyers get `buyer_creator_id` set; their purchase appears in their account (Phase 7 makes it visible in the Orders view under buyer tab/filter).
- Loading/error/retry states across intent creation, popup open, verification, webhook lag ("confirming payment…") and timeout handling.

**4. Pages/routes included:** `/checkout/:type/:id`, `/payment/success`, `/payment/failed`. Registered in Phase 1. (Cancelled uses `/payment/failed` with a distinct banner.)

**5. Components/UI that need to be built:** `CheckoutPage` (product vs session variants, distraction-free, no breadcrumbs per docs §54), `OrderSummaryCard`, `BuyerDetailsForm`, `PayButton` (+ amount), `PaymentStatusPage` (shared success/failed w/ variants), `DownloadAccessCard` (product), `BookingConfirmationCard` (session), `ProcessingModal`/polling component.

**6. User flows:**
- Product: detail → Buy Now → checkout (prefill if logged in) → Pay → Razorpay popup → pay → popup closes → verify → success page shows download. Failure/cancel → failed page with Try Again.
- Session: detail → pick slot → Continue → checkout (slot shown) → Pay → Razorpay → verified → booking confirmation; slot now booked for everyone.
- Duplicate webhook or double-tap Pay: no double charge, no duplicate order (idempotency).
- Anonymous buyer: name + email required; after payment the success page explains delivery to that email/on this page (record has buyer email).

**7. Backend functionality:**
- Edge Functions: `create-checkout-intent`, `razorpay-webhook`, `verify-payment` (Phase 8 adds payout functions). Secrets: `RAZORPAY_KEY_SECRET`, `RAZORPAY_KEY_ID`, Supabase service role — never in the client.
- Database interactions carried out with service-role from Edge Functions: read catalog price, write payment/order/booking/ledger atomically, update slot status (`available → booked`) with an atomic guard so two buyers can't claim the same slot (Phase 3 §"critical"). Idempotency enforced by unique keys on payment records and a **unique constraint on `razorpay_payment_id`** (via the Supabase workflow) so a replayed webhook can never create a second ledger credit or a second order.
- Financial writes are validated against the exact money rules: server-verified `numeric` amounts only, single INR↔paise boundary conversion, all-or-nothing transaction per mutation, no floats.

**8. Authentication/authorization requirements:** Checkout is available to anon and logged-in users (docs §21–23). Logged-in users are identified (buyer_creator_id) purely from their authenticated session by the backend; anonymous buyers provide name+email. No customer role ever.

**9. Business logic:**
- Amount is always recomputed server-side from the catalog row; the intent endpoint rejects tampered amounts.
- **Commission is deducted BEFORE the creator credit:** the Fee Engine computes commission_rate/amount, transaction_fee_rate/amount, and `creator_net_amount` from current `platform_settings` and snapshots them on the order/booking row at capture time (docs §38). The ledger `sale` entry then credits the creator **`creator_net_amount` only** — never `gross_amount`. Historical rows untouched when settings change later.
- Payment success (server-verified) → fee snapshot + ledger `sale` entry crediting `creator_net_amount` (creator balance_before → balance_after). Ledger is append-only. Reaching the `/payment/success` UI never credits earnings by itself — the webhook/server verification does.
- Slot locking: only the verified, captured payment releases the slot change; concurrent attempts to book the same slot: one wins, second gets a clear "slot no longer available" error at intent time or graceful post-payment refund/error (choose: reserve at intent stage with short TTL + cancel on non-payment, OR validate at capture with atomic guard. Document whichever is implemented; docs require "atomically reserve/confirm").
- Refund events (payment.refunded) → order `refunded`; creator balance not credited again; admin reconciles (Phase 9).
- Zero-amount/protected items: reject purchases of unpublished/inactive/hidden/suspended items server-side at intent time.

**10. Data/state requirements:** Query keys `checkout`, `payments`, `orders`, `bookings`, `ledger`, `balance`, `access`. After payment, invalidate: orders, bookings, earnings, balance, dashboard (docs §58). Realtime on payment status for the seller's dashboard (Phase 7).

**11. How the features work:** Intent → Razorpay order → checkout popup → webhook captures → backend confirms → frontend verify confirms → success page renders from verified records (order/booking + access). The success page never renders based on the popup callback alone.

**12. Connections:** Consumes catalog (Phase 4/5), profile for prefill (Phase 3), feeds orders/bookings/ledger/balance (Phase 7), admin payment reconciliation + refunds (Phase 9), and withdrawal payouts (Phase 8).

**13. Important validations:** Buyer name/email required & email format; slot present + belongs to session + still available + in future; item published/active & storefront visible & owner not suspended; amount > 0; razorpay signature valid; webhook event id unique; buyer ≠ seller (self-purchase blocked).

**14. Edge cases:** Webhook delivered twice; webhook arrives before frontend verify (race — pending state and polling); popup closed (cancelled); payment authorized but not captured (pending → resolve via webhook/fetch); network loss after paying (verify endpoint + success page reconciliation); timeout waiting for webhook; slot becomes booked by another buyer while in checkout (intent-time failure + friendly retry on a different slot); product file missing/failed upload (delivery shows helpful error and flags for creator); refund event for abandoned orders; currency mismatch (INR only).

**15. Dependencies on previous phases:** Phase 5 catalog + Phase 4 data + Phase 2/3 auth; the Fee Engine module (Phase 1) is now fully realized.

**16. Expected result after completing the phase:** Real money can move: a buyer (anonymous or creator) pays via Razorpay for a product or session; payment is verified server-side; only verified payments produce orders/bookings, **NET ledger credits**, delivery access, and slot locks; duplicates and tampering are impossible; all payment states are handled.

**17. Important implementation notes for the coding agent:**
- Razorpay secret must never appear in `VITE_*` or client code — only the public key id is used for the checkout popup; all signing/verification is in Edge Functions.
- Use the project's established Supabase Edge Function workflow (local `supabase/functions/*`, secrets set via Supabase CLI/dashboard).
- Keep the success page honest: it renders from DB records, and shows a "processing" pending state until webhook state resolves rather than lying about success.
- Never credit a Creator based on the frontend success/popup state. The only path to a creator credit is the server-verified capture: Fee Engine → **net** ledger entry. No code path (client or server) may ever write a ledger `sale` for the gross amount.
- **Require** idempotency keys on payment intents and a **unique constraint on `razorpay_payment_id`** (implemented via the Supabase workflow, not in this doc). Keep every financial mutation in a single server-side transaction; never write partial financial state that a retry could duplicate.

---

# Phase 7 — Financial Engine + Earnings / Orders / Bookings

**1. Phase name:** Financial Engine + Creator Earnings, Orders & Bookings.

**2. Phase objective:** Make the money visible and correct: the Fee Engine fully wired to snapshots; creator Orders and Bookings views (as seller and as buyer); the Earnings center (balance, pending, total, per-sale breakdown, transaction history from the ledger); dashboard overview now live. **Every earnings/balance figure shown is the Creator's NET amount after PayPage fees.**

**3. Features included:**
- **Fee Engine (final form)**: single shared function server-side used by intent/webhook that reads `platform_settings` and returns commission, transaction fee, creator net. Only source of fee math. It computes the split **before** any creator ledger credit: `gross → commission − transaction fee → creator net`.
- **Net-only ledger credits**: every `sale` ledger entry credits `creator_net_amount`. The ledger never records a credit of the gross amount; commission/fee amounts are captured on the order/booking row (snapshot) for display and admin visibility, not as debits against the creator afterward.
- **Orders view (`/dashboard?view=orders`)**: seller's product orders (docs §16) with buyer display (`@username` when buyer is a creator, else name), product, ₹, status pill (pending/paid/failed/refunded), created date; **buyer tab/filter** showing the user's own purchases (docs §7 purchase visibility).
- **Bookings view (`/dashboard?view=bookings`)**: seller's session bookings (docs §17): date/time, buyer, session, ₹, status (confirmed/completed/cancelled/failed); upcoming first; buyer side shows their booked sessions.
- **Earnings (`/dashboard?view=earnings`)**: Available to Withdraw, Pending, Total Earned; transaction history from ledger (sale → `+₹n`, withdrawal → `-₹n`, reversal/adjustment) with gross/commission/transaction-fee/**net** breakdown per sale; link to Withdrawals. The breakdown shows, per sale:
  `Gross sale → PayPage commission → Transaction fee (if applicable) → Creator Earnings (net)`. "Creator Earnings" always labels the final net amount credited, never the gross (e.g., `Gross ₹1,000 → Commission ₹80 → Transaction fee ₹30 → Creator Earnings ₹890`).
- **Dashboard overview live**: balance, total earnings, sales count, bookings count, recent orders/bookings/transactions (docs §13).
- Realtime: seller sees new orders/bookings/payment status/balance changes appear (selective realtime per docs §59).

**4. Pages/routes included:** `/dashboard` views only (overview/orders/bookings/earnings). No new routes. Withdrawals view renders now but full functionality is Phase 8.

**5. Components/UI that need to be built:** `OrdersTable/List`, `BookingsTabs` (upcoming/past/status filter), `EarningsSummaryCards`, `TransactionHistory` (grouped by day), `SaleBreakdown` (gross − commission − fee = net), `BuyerIdentifier` (@username vs name/email), `StatusPill` variants, `RealtimeNotice` (e.g., "new order").

**6. User flows:** Creator opens Orders/Earnings; sees every verified sale immediately (realtime); opens a sale → breakdown; withdraws from Earnings link (Phase 8). Buyer: finds their purchases in the Orders view via the Purchases filter/tab and can download again.

**7. Backend functionality:** Read queries (RLS already scoped to seller OR buyer). Optionally an RPC to compute a creator's balance summary from ledger (available = sum of `sale` + `withdrawal_reversal` + `adjustment` entries minus `withdrawal` entries) — the summary is *derived*, never a stored number. Realtime subscriptions authorized per user on orders/bookings/ledger/withdrawals.

**8. Authentication/authorization requirements:** Owner-only for own orders/bookings/ledger. Admin sees everything in Phase 9. Buyers can view only orders where they are buyer_creator_id; anonymous purchases are only visible to seller + admin.

**9. Business logic:** Balance is always `sum(ledger_entries.amount)` per creator — display from here. Because every `sale` entry is the creator's **net** amount, the available balance and total earnings are net figures by construction (commission is never part of them). **Ledger invariant:** every entry must satisfy `balance_after = balance_before + amount`; expose a balance-summary RPC that validates this and surfaces any violation in dev/QA (Phase 10 also audits it). Pending vs available: pending can represent in-flight payments prior to capture (if intent-time orders are "pending"). Historical displays always use snapshot columns, never current platform_settings (docs §38). Completed bookings (a session that happened) can be marked completed by the seller (simple action) for lifecycle clarity; cancelled bookings only via admin/refund handling.

**10. Data/state requirements:** Query keys `orders`, `bookings`, `ledger`, `balance`, `overview`. Invalidation wired to Phase 6 mutations + realtime.

**11. How the features work:** Earnings totals = ledger-derived sums rendered from cached queries; sale breakdown reads snapshot columns on the order/booking row. Realtime subscriptions push immediate refresh to the currently-open view.

**12. Connections:** Feeds from Phase 6 (verified payments); feeds withdrawal eligibility (Phase 8); reviewed by admin (Phase 9); display @username via Phase 3 identity.

**13. Important validations:** Buyer tab shows only own purchases; amounts display in INR; ledger divisible into sale/withdrawal/reversal/adjustment types; no mutation of financial rows from client (RLS restricts insert/update to admin + Edge Functions only for financial tables).

**14. Edge cases:** Empty history; pending transactions hovering between intent and webhook; refunded orders shown distinctly; a creator with zero balance; very long history (pagination or infinite scroll); timezone display for bookings; buyer who later changes `@username` (buyer display updates because it resolves the profile).

**15. Dependencies on previous phases:** Phase 6 (data), Phase 3 (identity), Phase 1 (components).

**16. Expected result after completing the phase:** Creators see every sale/booking/earnings movement accurately with full fee breakdowns and derived balances; purchases made across the platform appear in the buyer's view; the dashboard overview is live.

**17. Important implementation notes for the coding agent:** Never expose raw `file_path` here either. Keep the ledger query aggregated server-side (function) to avoid leaking other creators' data. Use one shared `Amount` component for all money rendering.

---

# Phase 8 — Withdrawals

**1. Phase name:** Withdrawals.

**2. Phase objective:** Let creators move earnings out: request a withdrawal validated against the derived available balance, server-side Razorpay payout, status lifecycle (pending → processing → completed/failed), and safe restoration of balance on failure via ledger reversal.

**3. Features included:**
- **Withdrawals view (`/dashboard?view=withdrawals`)**: show available balance, amount input, minimum/whole-rupee constraints, payout details summary (editable in Settings, Phase 3), Withdraw button, withdrawal history (amount, status pill, date).
- **Withdrawal request flow**: validate amount (≤ available, ≥ minimum, matches payout details), **atomically** create a withdrawal row + `withdrawal` ledger entry (balance_before → balance_after, debiting the amount), then call server-side Razorpay payout (Phase 9 admin can also process).
- **Status lifecycle**: pending → processing (payout initiated) → completed (Razorpay payout succeeded) | failed (with failure_reason). On **failure**, write a `withdrawal_reversal` ledger entry restoring the amount to available balance (docs §19, §77.10).
- **Admin interplay**: admin can review/process/retry on the withdrawal detail page (Phase 9); status changes recorded (docs §36).
- **Webhook/status sync**: Razorpay payout events update the withdrawal status; idempotent like payments.
- Realtime status updates in the creator view; success toast "Withdrawal request submitted."

**4. Pages/routes included:** `/dashboard?view=withdrawals` (list + request form in one page). Admin detail route in Phase 9.

**5. Components/UI that need to be built:** `WithdrawalRequestForm` (available balance, amount input, validation, submit), `WithdrawalHistory`, `PayoutDetailsStatus` (complete vs incomplete → prompts to Settings), `WithdrawalStatusPill`, reversal notice display (failed + refunded-back-to-balance state).

**6. User flows:** Earnings → Withdraw → enter amount → validate → submit → confirmation → history shows pending → the payout is processed → completed (balance reflects deduction already from the reservation). If payout fails → status failed + reversal entry → balance restored → user can retry.

**7. Backend functionality:**
- Edge Function `create-withdrawal` (or server action): validates available balance from ledger, creates withdrawal + ledger debit atomically, creates Razorpay payout (using stored payout details / fund account on Razorpay), updates status.
- Edge Function/`razorpay-webhook` handles payout events (initiated/processing/processed/failed) idempotently; on failure writes the reversal entry.
- Admin actions (process/retry): service-side with RLS admin policies.
- Payout details stored on profile (owner/admin only), validated format (account number, IFSC, name).

**8. Authentication/authorization requirements:** Creator-only. Requires verified email (§1.3). Only owner can create a withdrawal for themselves; admin can process it. Balance computation and reservation are server-side only (client cannot alter balance).

**9. Business logic:**
- **Net-only withdrawals:** withdrawals operate on the Creator's **NET available balance** (sum of ledger credits, which are net of commission/fees). The platform commission is never part of the balance and is **never withdrawable**. Example: buyer pays ₹1,000, commission ₹80 → creator balance ₹920 → creator can withdraw up to ₹920, not ₹1,000.
- Available balance = ledger-derived (per Phase 7, already net).
- Reservation: withdrawal ledger entry debits immediately at request time so balance can't be double-spent; reversal restores on failure.
- Minimum withdrawal amount (e.g., ₹100) and whole-rupee amounts — documented as config; keep server-enforced.
- No negative balances ever (validate against available).
- Razorpay payout amount in paise.

**10. Data/state requirements:** Query keys `withdrawals`, `balance`, `ledger`; realtime subscription; invalidate balance+earnings+withdrawals on any withdrawal status change (docs §58).

**11. How the features work:** The request form shows live available balance; submit → optimistic processing → server creates reservation + payout → status flows update via realtime/polling → final state (completed/failed) reflected with clear messaging.

**12. Connections:** Uses payout details from Settings (Phase 3); consumes ledger balance (Phase 7); admin supervises (Phase 9); payment architecture reuse (Phase 6 verification/idempotency patterns).

**13. Important validations:** Amount > 0, integer rupees, ≥ minimum, ≤ available; payout details complete (else inline prompt); verified email; not already withdrawing the same amount simultaneously (idempotent request token).

**14. Edge cases:** Balance changes between load and submit (server rechecks); simultaneous withdraw attempts (atomic guard); payout webhook delayed (status stays processing; polling/realtime); payout fails (reversal + retry); admin retry while another is in flight; payout details invalid at Razorpay (capture error → failed → reversal); double-click on Withdraw (disable after submit).

**15. Dependencies on previous phases:** Phase 6/7 (balance + payments), Phase 3 (payout details), Phase 1 (components).

**16. Expected result after completing the phase:** Creators can withdraw verified earnings via Razorpay payouts with correct, auditable balance behavior — including failure reversal — and see live status.

**17. Important implementation notes for the coding agent:** Never send a payout from the client. Razorpay payout secrets flow through Edge Functions only. Keep the ledger append-only: status changes are events, reversals are new entries.

---

# Phase 9 — Admin Platform Management

**1. Phase name:** Admin Platform Management.

**2. Phase objective:** Full documented admin surface: overview metrics, management of creators/products/sessions/orders/bookings/payments/withdrawals, detail pages, and dynamic fee configuration — enforcing the admin role end-to-end.

**3. Features included:**
- **Admin shell** (`/admin`, query-based views): Overview, Creators, Products, Sessions, Orders, Bookings, Payments, Withdrawals, Settings (docs §28/§53). Search box per list; status filters via query params (docs §55/§56).
- **Overview** (`?view=overview`): Total Creators, Gross Transaction Value, PayPage Commission, Transaction Fees, Pending Withdrawals; recent payments/orders/withdrawals/new creators (docs §29).
- **Creators** (`?view=creators`): searchable list (avatar, display name, `@username`, joined, status); actions View / Suspend / Reactivate (docs §30). Creator detail (`/admin/creators/:id`): profile + their products, sessions, orders, bookings, earnings, withdrawals — inspect-only (no impersonation).
- **Products & Sessions** (`?view=products`/`sessions`): search, status filter, view/disables per row; admin can Disable/Enable an offender item (not alter prices/amounts — docs §31).
- **Orders** (`?view=orders`): all product orders with Seller, Buyer, Gross, Commission, Transaction Fee, Creator Net, Payment Status, Created (docs §33). **Creator Net is the only figure credited to the creator (the ledger amount); Gross is never labelled or treated as the creator's earnings.** Order detail (`/admin/orders/:id`): buyer, seller, product, payment, fee breakdown, creator earnings, timeline.
- **Bookings** (`?view=bookings`): all bookings (seller/buyer/session/date/time/amount/status). Booking detail (`/admin/bookings/:id`): buyer, creator, session, slot, payment, status history.
- **Payments** (`?view=payments`): reconciliation list — Payment ID, linked order/booking, amount, Razorpay status, PayPage status, created (docs §35). Reconciliation rule surfaced here: every captured payment must map to exactly one order/booking and exactly one **NET** ledger credit; flag any payment that is captured but has no matching ledger entry or a mismatched amount (this is the admin reconciliation surface).
- **Withdrawals** (`?view=withdrawals`): all withdrawals (creator, amount, status, razorpay payout id, created); detail (`/admin/withdrawals/:id`): creator, amount, requested, payout status/reference, transaction/balance impact, Process / Retry actions (docs §36). Status changes recorded/history.
- **Settings** (`?view=settings`): Platform Commission + Transaction Fee edit form (docs §37) — values read from `platform_settings`; on save, new rates apply to new transactions only (snapshot rule preserved); optionally a version audit trail.
- **Refund handling**: admin can mark refunded orders/issue refunds through Razorpay (where applicable) — documented admin responsibility ("handle refunds/payment issues").

**4. Pages/routes included:** `/admin` (views), `/admin/creators/:id`, `/admin/orders/:id`, `/admin/bookings/:id`, `/admin/withdrawals/:id`. Registered in Phase 1. No other admin routes.

**5. Components/UI that need to be built:** `AdminOverview`, `CreatorsTable`, `CreatorDetail` (tabs: overview/products/sessions/orders/bookings/earnings/withdrawals), `AdminProductsTable`, `AdminSessionsTable`, `AdminOrdersTable`, `OrderDetail`, `AdminBookingsTable`, `BookingDetail`, `PaymentsTable`, `AdminWithdrawalsTable`, `WithdrawalDetail` (process/retry actions + history), `FeeSettingsForm`, plus reusable list-filters/search.

**6. User flows:**
- Admin logs in → `/admin` → overview → drill into each list → search/filter → detail pages → take actions (suspend/reactivate creator, disable/enable item, process/retry withdrawal, adjust fees, mark refund).
- Fee change: Settings → edit commission/transaction fee → save → confirmation showing change applies to new transactions only.

**7. Backend functionality:** Admin-scoped reads/writes across all platform tables using the existing `is_admin()` RLS policies (admin writes must pass `public.is_admin()`). Server-side actions for: suspend/reactivate (profiles), disable/enable products & sessions, withdrawal process/retry (via payout Edge Function), refund issuance (Razorpay API server-side), fee settings update (with version tracking). Every admin financial action leaves an audit trace (status history / ledger `adjustment` types when applicable).

**8. Authentication/authorization requirements:** Strictly `admin` role. Admin pages are guarded client-side AND server-side (`is_admin()` in RLS + edge functions). Admin never becomes a creator and never impersonates a creator (inspect-only). Non-admins hitting `/admin` → `/403`.

**9. Business logic:**
- Overview metrics computed from platform tables (creators count, GTV = sum gross of paid orders + confirmed bookings, commission/fee sums, pending withdrawals sum).
- Disable/enable items: maps to archived/active or a suspension flag that toggles public visibility — simplest consistent approach: switch product/session status so RLS hides it (choose explicitly and apply everywhere).
- Fee changes: only current settings row updated; all displays of old transactions use snapshot columns (docs §38, §73).
- Refunds: a `payment.refunded` event reverses the creator's **net** credit. Because the original `sale` ledger entry credited `creator_net_amount` (e.g., +₹920 from a ₹1,000 sale with ₹80 commission), the refund reversal removes exactly that net amount (a matching `adjustment` ledger entry of **-₹920**) — never a gross-based reversal — so earnings/balance are not double-credited (docs §77). Mark the order/booking `refunded`; keep the ledger correct and auditable.

**10. Data/state requirements:** Query keys `admin/:domain` lists + details; query-param search/filters; invalidation after admin mutations so creator dashboards also refresh. Realtime on payments/withdrawals/orders/bookings per docs §59.

**11. How the features work:** Admin lists query with admin RLS; detail pages compose related child records (e.g., creator detail groups their products/orders/etc. via creator_id); actions call server endpoints; fee form reads/writes platform_settings only.

**12. Connections:** Consumes/oversees everything from Phases 3–8; reflects into public storefront (suspension/hiding), creator dashboards (status changes), and financial correctness (withdrawal processing, fees, refunds).

**13. Important validations:** Search input lengths; filter values whitelisted; fee values within sane bounds (e.g., 0–50); withdrawal process only on `pending`/`failed`; no altering of historical amounts; admin-only server checks on each action.

**14. Edge cases:** Empty admin lists; pending withdrawals with insufficient funds at payout time (already reserved server-side — surface failure + reversal); admin changes fees while a checkout intent is in flight (intent captured amount/settings snapshot at capture time); suspended creator's existing paid orders remain viewable (financial history is immutable); concurrent admin sessions both processing the same withdrawal (idempotent guard).

**15. Dependencies on previous phases:** Everything (Phases 2–8 data + identity + financial core).

**16. Expected result after completing the phase:** An admin can see and manage the whole platform per the docs — creators, offerings, orders, bookings, payments, withdrawals, and fee settings — with secure, auditable, correct-by-construction financial behavior.

**17. Important implementation notes for the coding agent:** Reuse the creator tables/components where sensible via a "platform vs owner" mode, but keep the code readable — a shared data table component with columns config is the pragmatic middle ground. Never let admin edit creator-owned amounts on historical orders. Do not impersonate creators.

---

# Phase 10 — Security + Authorization + Edge Cases Audit

**1. Phase name:** Security + Authorization + Edge Cases Audit.

**2. Phase objective:** A full pass over the application for the documented architecture gaps (§77) and general security, fixing every discovered issue.

**3. Features included (audit & fix):**
- Payment idempotency (webhook duplicates) — a replayed webhook must not create a second **net** ledger credit.
- Ledger integrity (append-only, derived balances, no blind balance edits); verify every `sale` credit equals `creator_net_amount` (never gross).
- Fee snapshot correctness (settings changes never rewrite history).
- Refund/reversal correctness: a refund reverses the exact **net** amount previously credited (never gross).
- Withdrawal correctness: withdrawals are validated against the **net** available balance and can never draw from the commission.
- Slot concurrency (no double-booking at DB/backend level).
- Payment verification (no frontend-trust; signature verification; secret key server-side).
- Creator isolation (RLS enforce creator→own, admin→all, public→published only; no sensitive data in client bundles).
- Withdrawal safety (atomic available-balance validation + reservation).
- Product file security (private bucket, signed/authorized downloads only).
- Payment/order consistency (one payment → exactly one financial outcome) and failed-payout reversal.
- **Ledger invariant audit**: every row satisfies `balance_after = balance_before + amount`; no entry ever stores `numeric` values with float rounding; every `sale` credit equals `creator_net_amount`; balances never go negative.
- **Reconciliation**: payments ↔ orders/bookings ↔ ledger ↔ Razorpay payouts match; every captured payment has exactly one net credit; withdrawals are reserved/reversed consistently.
- **Audit trail**: every financial status change (order/booking/payment/withdrawal) and every admin financial action leaves a recorded, immutable history (status history rows / ledger `adjustment` entries).
- Auth edge cases: invalid/expired sessions, unverified email gating, username collisions on change, form tampering, unauthorized resource access (check every query/action), network failures, race conditions in username availability and payments, deleted/unavailable content, invalid URLs.

**4. Pages/routes included:** No new routes. All existing routes verified.

**5. Components/UI that need to be built (as fixes):** Where audit finds missing 401/403/404/500 handling, add inline states; add retry/offline awareness where missing; add confirmation dialogs for destructive admin/creator actions if absent.

**6. User flows:** Attempt each documented flow with adversarial variations: tampered amounts, expired tokens, stale sessions, duplicate webhooks, simultaneous slot clicks, changing username mid-checkout, accessing another user's records via crafted ids.

**7. Backend functionality:** Hardening of Edge Functions (input validation, secret handling, signature verification, idempotency keys), index/RLS review via the Supabase workflow, optional rate limiting on auth endpoints and intent creation.

**8. Authentication/authorization requirements:** Verify every access control decision again against the matrix (docs §65) and the RLS model; ensure no client-side-only checks gate financial actions.

**9. Business logic:** Confirm all documented gaps from docs §77 have explicit handling and tests; document chosen implementations (reserve-then-capture slot strategy, refund ledger behavior, admin disable semantics).

**10. Data/state requirements:** Confirm no sensitive data (payout details, emails of sellers, file paths) reaches public queries or the client bundle; confirm cache invalidation on all money events.

**11. How the features work:** Devise + execute a checklist mapped to §77 and the auth requirements; fix everything found; add regression notes.

**12. Connections:** All systems.

**13. Important validations:** Authorization probes (creator A tries B's rows), tampered checkout payloads, webhook replay, expired/reset links, username update races, superseded sessions.

**14. Edge cases:** Everything in the previous phases' edge cases plus cross-user attempts.

**15. Dependencies on previous phases:** All.

**16. Expected result after completing the phase:** A security-audited application where the documented architecture gaps are demonstrably closed.

**17. Important implementation notes for the coding agent:** Do not rely on frontend checks for authorization (docs §66). Keep secrets server-side. Record each audit item and its fix in the checklist.

---

# Phase 11 — Complete UI/UX Polish

**1. Phase name:** Complete UI/UX Polish.

**2. Phase objective:** Go through every page and state so the product feels like one coherent, production-quality, responsive, accessible application.

**3. Features included:**
- Desktop + mobile layouts for every page (dashboard sidebar↔bottom nav, admin sidebar↔drawer, storefront, checkout, auth).
- Loading states (skeletons) on every data view; empty states per docs §62; error states with retry; success toasts per docs §63; disabled states; inline validation messages.
- Accessibility: semantic labels, focus-visible styles, keyboard-friendly modals/drawers, aria attributes on interactive components, sufficient contrast, reduced-motion respect.
- Consistency: spacing/typography scale, buttons/forms/modals/alerts unified across creator, public, checkout, admin; no placeholder text, no dead buttons, no broken responsive tables (card-style tables on mobile).
- Micro-polish: brand colors per existing tokens, consistent iconography (lucide), smooth but restrained transitions, currency/date formats everywhere.

**4–6. Pages/routes, components, flows:** Same route set; every page reviewed and refined; shared polish components (e.g., responsive DataTable→cards).

**7. Backend functionality:** None new (read-side only). Possibly minor query optimization (pagination, select column lists).

**8. Authentication/authorization requirements:** Polish the auth-related UX: verification banners prominent, protected-route redirects obvious, profile menu clear.

**9. Business logic:** None changes; polish strictly UI/UX.

**10. Data/state requirements:** Consistent query keys; optimistic UI where safe (username change, status toggles) with rollback on error.

**11. How the features work:** Systematic pass list of every page × state; address mobile/tablet/desktop; run through interactions.

**12. Connections:** All surfaces.

**13. Important validations:** Keyboard navigation end-to-end on auth and checkout; focus trap in modals; touch targets ≥ 44px; text doesn't overflow in tables/cards at 320px width.

**14. Edge cases:** Long names/bios/usernames; many statuses; very small viewports; reduced motion; high contrast; browser zoom 200%.

**15. Dependencies on previous phases:** All.

**16. Expected result after completing the phase:** Every page is detailed, responsive, accessible, and consistent — no placeholder or fake functionality remains.

**17. Important implementation notes for the coding agent:** Work from a shared checklist of pages; keep the diff reviewable per page.

---

# Phase 12 — Full End-to-End QA

**1. Phase name:** Full End-to-End QA + Final Docs Comparison.

**2. Phase objective:** Test the finished application as a real user, fix every issue, and re-read `/docs` to confirm nothing documented is missing.

**3. Features included (test matrix):**
- **Auth:** new signup; username available/unavailable/invalid; weak/strong password; existing email; email verification; login before/after verification; logout; forgot/reset password; invalid/expired reset link; session persistence; invalid auth states; T&C blocked without acceptance.
- **Account:** profile editing; avatar; username change + availability + collision; settings (social, payout, account/password); storefront visibility; onboarding redirect.
- **Core product:** create/edit/delete/publish/unpublish products & sessions; slot management; public views; unauthorized access; empty states.
- **Payments:** checkout (product + session w/ slot); intent creation; Razorpay order; successful payment; failed; cancelled; pending/processing; signature verification; webhook duplicate; retry scenarios; correct final order/booking + ledger + balance + slot state; refund handling (admin).
- **Withdrawals:** request valid/invalid amounts; reservation; payout success/failure; reversal; admin process/retry; **verification that the platform commission is never withdrawable (withdraw only up to the net balance).**
- **Financial correctness (net-earnings rule):**
  1. A ₹1,000 product sale with 8% commission and no additional configured transaction fee: verify commission = ₹80, and the creator **earnings credit = ₹920** (before any configured transaction fee).
  2. Same ₹1,000 sale with the default transaction fee (3%): verify Gross ₹1,000, Commission ₹80, Transaction Fee ₹30, **Creator earnings = ₹890**.
  3. Verify the creator balance/ledger shows the **net** credit only — the gross amount is never credited and never shown as earnings.
  4. Verify a creator cannot withdraw the commission portion (max withdrawable = net balance = ₹920/₹890 in the cases above, never ₹1,000).
  5. Verify historical transactions retain their original fee snapshot after admin changes the commission rate (no recalculation of past sales).
  6. Verify a duplicate payment/webhook (replay) does not create duplicate creator earnings (exactly one net ledger credit).
  7. Verify a refund reverses the correct **NET** creator credit (e.g., a `-₹920`/`-₹890` adjustment for a refunded ₹1,000 sale), not a gross-based reversal.
  8. Verify the **ledger invariant** (`balance_after = balance_before + amount`) across a mixed set of sales/withdrawals/reversals, and that no balance ever goes negative.
  9. Verify **no floating-point money**: amounts across many intended values reconcile exactly at the paise boundary (e.g., ₹99.99 sales, ₹0.01 fees, large values) with no rounding drift.
  10. Verify **reconciliation**: payments ↔ orders/bookings ↔ ledger ↔ payouts all match for the test set; a captured payment with a missing/mismatched net credit is flagged in the admin Payments view.
  11. Verify **double-submit protection** on the Pay and Withdraw buttons (a double tap produces exactly one charge / one withdrawal, and exactly one confirmation).
- **Admin:** every list/detail/action incl. fee changes (new transactions only).
- **Responsiveness:** mobile/tablet/desktop across all pages.
- **Quality:** console errors, TypeScript/build errors, broken imports/routes/Supabase calls/payment flows, missing loading/error states, accessibility problems, security problems.

**4–10.** Follow the matrix above; each defect fixed in-place and re-tested.

**11. How the features work:** Scripted pass in order (signup → sell → buy → withdraw → admin) plus adversarial cases; use the built app against the configured Supabase project (test mode Razorpay).

**12. Connections:** Whole application end-to-end.

**13. Important validations:** The 20 final acceptance criteria from the project brief — build passes, minimal routes, real Supabase auth, email verification (no OTP), `@username` identity, availability flows, T&C/Privacy flows, strong passwords, secure Razorpay (server-side secrets + verification), ownership enforced, all states implemented, responsive, no fake/mock production functionality, no unnecessary routes, docs comparison.

**14. Edge cases:** Re-run the consolidated edge cases from Phases 2–9 to guard regressions.

**15. Dependencies on previous phases:** All.

**16. Expected result after completing the phase:** The complete, production-ready PayPage that satisfies every documented requirement.

**17. Important implementation notes for the coding agent:** Re-read `/docs` one final time and compare feature-by-feature against the finished app. Document any intentional deviations (with justification rooted in the docs' own "keep it simple" principle) in the final handoff summary.

---

## Final Acceptance Checklist (excerpted from the project brief)

1. Application builds successfully (`npm run build`) with no obvious runtime errors.
2. Every documented feature in `/docs` is implemented; route count remains minimal.
3. Authentication is fully connected to Supabase; email verification uses email verification, **not OTP**.
4. `@username` is the primary public identity; availability works at signup and on username change.
5. Terms & Conditions and Privacy Policy flows exist with recorded acceptance.
6. Strong password validation on the frontend and via Supabase; show/hide + confirmation.
7. Razorpay integrated securely: secrets server-side, verification server-side, idempotent.
8. Authorization/ownership enforced server-side/RLS — never frontend-only.
9. All loading, empty, error, and success states implemented; mobile responsive.
10. No fake/mock production functionality and no unnecessary routes or over-engineered systems remain.