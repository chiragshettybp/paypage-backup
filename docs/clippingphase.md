# PayPage — Clipping Implementation Phase Plan (dependency-ordered build plan)

> **Source of Truth:** `docs/clippingfeature.md`
>
> **Architecture References:** `docs/architecture.md`, `docs/adminarchitecture.md`, `docs/adminfeatures.md`,
> `docs/adminphase.md`
>
> `docs/clippingfeature.md` defines **WHAT** the Clipping feature must do. `docs/clippingphase.md` defines **HOW**
> the implementation must be sequenced, and what must be completely finished before progressing to the next
> phase.
>
> **Status: documentation only. No Clipping code, migration, RPC, page, component or test exists yet.** This
> document plans the work; it does not perform it. Nothing here may be implemented until this plan is reviewed
> and explicitly approved.

## 1. How to read this plan

### 1.1 A phase is a complete vertical slice

Each phase delivers a working capability end to end — database, backend, security, UI, validation, states and
tests — not a horizontal layer. There is no phase whose output is "the tables" or "the buttons" with the rest
deferred. The only deliberate exception is **Phase 1**, which is a pure foundation with no user-facing surface;
it is isolated because every later phase's RLS, grants, triggers and money invariants are written against it,
and because retrofitting constraints onto tables that already hold money rows is unsafe.

A phase is complete only when its **Phase Completion Gate** is fully satisfied. Code that compiles, a page that
renders, or a migration that applies is explicitly **not** sufficient.

### 1.2 Source-of-truth priority

Inherited from `adminarchitecture.md` §3 and applied unchanged:

```
running code  →  migrations  →  business/financial logic  →  adminfeatures.md  →  documentation
```

If a verified fact in this plan conflicts with the code at build time, **the code wins** — update this document
rather than forcing the plan. Deviations must be recorded in that phase's report with the reason.

### 1.3 Global build rules (apply to every phase, not restated per phase)

**Front end**

- TypeScript strict; no `any` for money, ids or status strings — status unions live in `src/lib/types.ts`.
- Primitives come from `@heroui/react` (v3, already a dependency). No raw `<select>`, `<input>`, `<button>`,
  hand-rolled modal, drawer or confirm.
- Every money figure renders through `Amount`. The only literal `₹` allowed is inside prose meant to be read as
  prose.
- Money is `numeric(12,2)` (INR, paise) except the rate, which is `numeric(14,4)`. **No client-side money
  arithmetic** — the client may *preview* a documented formula for feedback, but the server is the sole
  arbiter and the persisted value is always the server's.
- Every list handles four states: `ListSkeleton` / `EmptyState` (contextual copy) / `ErrorState` / populated.
  An empty result must never look like an error, and navigation must never block on a load.
- Accessibility floor: skeletons `aria-hidden`, full keyboard reachability, roving tabindex on tab bars, labels
  on icon-only buttons, 390 px usable.
- No new design system, no inline styles in place of tokens, no new animation vocabulary.

**Back end**

- Every new RPC is `SECURITY DEFINER`, `set search_path = public`, returns `jsonb` shaped `{ok, …}` — never raw
  rows — and follows the existing `admin_add_adjustment` / `create_withdrawal_reservation` style.
- Guards are the established inline forms, verbatim (there is no `is_creator()` helper in this codebase):
  - admin: `if public.is_admin() is not true or auth.uid() is null then raise exception 'not_authorized' using errcode = '42501'; end if;`
  - PIN, immediately after and before any write: `if not public.admin_token_valid(p_pin_token) then … end if;`
  - creator: inline `exists (select 1 from public.profiles where id = auth.uid() and role = 'creator' and is_suspended = false)`
- `revoke all on function … from public, anon;` then `grant execute … to authenticated;` — explicitly, per
  signature, every time.
- Parameter-bound SQL only. No dynamic SQL. `limit` capped at the RPC. Totals via `count(*) over ()`.
- Every multi-row writer takes row locks in the fixed order **clip → participation → campaign** and re-reads
  status *after* locking.
- Every admin write writes its `public.admin_audit(...)` row **in the same transaction** as the change.
- No RPC accepts a client-supplied amount, rate, budget or creator id.

**Migrations**

- One migration file per phase, named `YYYYMMDDHHMMSS_clipping_p<N>_<slug>.sql`, continuing the existing
  `20260930…` sequence (the plan uses `20261001…`).
- Idempotent: `create table if not exists`, `create or replace function`, `add column if not exists`,
  `drop … if exists` before any signature change, explicit grants, named RLS policies, a `comment on` every
  function.
- Wrapped in `begin; … commit;` where the file is a single logical unit, matching the recent house style.

**Testing**

- **Vitest** (`npm test`) for pure logic and components: URL state, status/label meta, canonicalisation and
  platform-pattern helpers, the reward preview, csv/export.
- **SQL regression** (`supabase/tests/clipping_regression.sql`, run via
  `node supabase/tests/run-regression.mjs supabase/tests/clipping_regression.sql`) for schema, constraint, RLS
  and RPC behaviour. Created in Phase 1 and **extended with new assertion groups every phase** — it is one
  growing file, in the `begin; … rollback;` + `pg_temp.t_results` + `pg_temp.ok()` shape of its 14 siblings,
  seeding its own dataset and depending on no other suite.
- **Playwright** (`npm run test:e2e`) for page flows, created in Phase 2 and extended every phase after.
- `npm run typecheck`, `npm run lint` and `npm run build` green at every gate.

### 1.4 Why this plan has 12 phases rather than the 5 in `clippingfeature.md` §21

`clippingfeature.md` §21 is a correct *summary* of the build order, but at the phase granularity it is not
safe to execute, for three concrete reasons:

1. **Its Phase 2 is a dead end.** It puts creator browse/join (`clip_browse_campaigns`,
   `clip_join_campaign`, `clip_my_campaigns`) *before* `admin_clip_create_campaign`, which it defers to its own
   Phase 3. A creator would be shipped a Clips tab with nothing to browse and nothing to join. This plan moves
   all campaign authoring to **Phase 2** and starts the creator surface at **Phase 3**, so every creator phase
   consumes campaigns that already exist.
2. **Its Phase 3 mixes four independent concerns** — creator submission, the admin queue, the campaign admin
   screen and manual view entry — behind a single gate. This plan splits them (Phases 4, 5, 6) so a failure
   localises, and so the review queue never exists before real submissions.
3. **Its Phase 4 is one enormous gate** spanning the entire money path, the ledger, the budget lock, the rate
   freeze, the lock/unlock model, PIN wiring, the close dialog, plus the full regression and E2E suites. This
   plan separates reward creation (Phase 7), unlocking (Phase 8), withdrawal eligibility (Phase 9) and
   hardening (Phase 12), because the task's own financial chain
   `views → reward → budget → idempotency → reward event → ledger → locked → unlock → withdrawal` requires
   **budget protection to ship with reward creation**, not with the final gate.

Nothing in `clippingfeature.md` is dropped, deferred or redesigned by this split. Section 20 of this document
maps every one of its 50 requirements to a phase.

### 1.5 Terminology

Campaign / participation / clip / clip code / clip reward / review, and the five financial states
CALCULATED → APPROVED → LOCKED → UNLOCKED → WITHDRAWN, are defined once in `clippingfeature.md` §2 and used
with exactly those meanings here. "PIN" is the Admin PIN token (`public.admin_token_valid`). "Money path" means
any code path that can create, move or free creator money.

## 2. Phase map and dependency chain

### 2.1 The chain

```
Phase 1  schema + RLS + settings foundation
   │     5 tables, policies, triggers, clip-banners, ledger type, default-rate column
   ▼
Phase 2  Admin campaign management          ← first usable product surface
   │     create / edit / banner / publish / pause / resume / delete
   ▼
Phase 3  Creator discovery + participation + the 6-digit code
   │     browse, join, code issuance, my-campaigns, admin participant tab, rotate, remove
   ▼
Phase 4  Creator clip submission
   │     submit URL, platform validation, canonicalisation, dedupe, my-clips, history
   ▼
Phase 5  Admin review queue + claim + non-money decisions
   │     queue, drawer, claim/release, reject, defer, review trail
   ▼
Phase 6  Manual valid-view verification
   │     set_views, before/after history, CALCULATED preview, creator sees views
   ▼
Phase 7  Reward engine + budget + ledger + LOCKED earnings     ← the money path
   │     formula, cap/threshold, rate freeze, for update budget lock, ledger, idempotency
   ▼
Phase 8  Stop Campaign + Campaign Close + UNLOCK
   │     creator stop, admin close, lapse, three unlock reasons, no ledger row at unlock
   ▼
Phase 9  Withdrawal eligibility + creator money surfaces
   │     creator_spendable_balance wired into create_withdrawal_reservation, locked_clips
   ▼
Phase 10 Admin financial monitoring, reporting, reconciliation, audit labels, settings field
   │
   ▼
Phase 11 Realtime (creator hook extension + admin registry)
   │
   ▼
Phase 12 Full regression, E2E, performance, production hardening
```

The money spine never skips a step, and no phase may implement a later step out of order:

```
Phase 6  admin-entered valid views
   ▼
Phase 7  reward calculation → budget check → idempotency check → reward row → ledger row → LOCKED
   ▼
Phase 8  creator Stop  /  admin Campaign Close  →  UNLOCK  (no ledger row)
   ▼
Phase 9  existing withdrawal consumes the unlocked amount only
```

### 2.2 The twelve phases

| Phase | Name | Ends with |
| --- | --- | --- |
| 1 | Clipping schema, RLS foundation & platform settings | 5 tables enforced, no data path exposed |
| 2 | Admin campaign management | An admin can build and publish a real campaign |
| 3 | Creator discovery, participation & the 6-digit clip code | A creator can join and hold a unique code |
| 4 | Creator clip submission | A creator can submit a validated, deduped video |
| 5 | Admin review queue, claim & non-money decisions | An admin can work the queue and reject/defer |
| 6 | Manual valid-view verification | Authoritative valid views exist with history |
| 7 | Reward engine, budget, ledger & locked earnings | Approving pays exactly once, within budget |
| 8 | Stop Campaign, Campaign Close & unlock | Rewards become withdrawable, correctly |
| 9 | Withdrawal eligibility & creator money surfaces | Locked money is provably not withdrawable |
| 10 | Admin financial monitoring, reporting & reconciliation | Operators can see and reconcile clipping |
| 11 | Realtime integration | Live updates without duplicating architecture |
| 12 | Full regression, E2E & production hardening | Release gate green |

### 2.3 Why this order (summary; per-phase reasoning is in each "Why This Phase Comes Here")

- **1 before everything:** RLS, grants, immutability triggers and the money columns must exist before any
  client can reach them. The default-rate column also ships here so Phase 2's form can pre-fill it.
- **2 before 3:** creators must have something real to browse and join. Campaign authoring first removes the
  dead end that `clippingfeature.md` §21 would otherwise create.
- **3 before 4:** submission requires a participation id, a campaign id and a code to snapshot. The code is not
  split from its security model, because a code nobody can verify is worse than no code.
- **4 before 5:** the queue must consume real submissions. No mock or seeded review data anywhere.
- **5 before 6:** a clip must be claimable and inspectable before a view count attached to it means anything.
- **6 before 7:** the reward engine's only input is the admin-entered view count. Building rewards first would
  mean inventing a views source.
- **7 before 8:** unlocking is meaningless before anything is locked, and the budget lock must ship *with*
  reward creation — never in the final phase.
- **8 before 9:** the withdrawal system must not be modified until the clipping financial state is correct,
  otherwise a premature change either over- or under-blocks real money.
- **10 after 9:** reporting reads the money model; it cannot summarise a state that does not exist yet.
- **11 after 10:** realtime is an enhancement over stable mutations and queries, never a scaffold for them.
- **12 last:** the release gate needs every surface live to be meaningful.

---

## 3. PHASE 1 — Clipping schema, RLS foundation & platform settings

### 1. Objective

Create the complete, enforced data and security foundation for Clipping so that every later phase writes
against a schema that already refuses bad money: the five tables with their constraints, indexes, RLS policies
and immutability triggers; the `clip_reward` ledger type; the `clip-banners` storage bucket; and the
`clip_default_rate_per_1k_views` platform setting (column **and** the settings-RPC signature bump it forces).

After this phase the repository holds a fully governed but entirely unreachable schema: correct, tested, and
exposing no RPC and no UI.

### 2. Why This Phase Comes Here

**Before:** nothing. It depends only on existing PayPage infrastructure.
**After:** Phase 2, because a campaign form cannot persist a row that has no table, no RLS and no storage
bucket, and because the default-rate column it pre-fills must already exist.

This is the one phase with no user-facing slice, and it is deliberately so: retrofitting an immutability
trigger or a `numeric(12,2)` money column onto tables that already hold credited rewards is unsafe, whereas
adding them to empty tables is free.

### 3. Dependencies

- **Previous clipping phases:** none.
- **Existing PayPage systems:** `supabase/migrations/20260919000000_init.sql` (profiles, INR default, role
  helpers), `20260919000001_identity_payments.sql` (`ledger_entries` shape, `is_admin()`, realtime publication
  pattern, storage-bucket pattern), `20260919000002_storefront.sql` (bucket + policy style),
  `20260927000000_admin_settings.sql` (`platform_settings`, `update_platform_settings`,
  `bump_platform_settings_version()`), `20260919000014_finance_hardening.sql` §4 (`on delete restrict`
  convention for money FKs), `supabase/tests/run-regression.mjs`.
- **Required infrastructure:** a Supabase project the regression runner can post to; a linked remote for
  `run-regression.mjs`.

### 4. Scope

Migration `20261001000001_clipping_schema.sql`:

1. The five tables — `clip_campaigns`, `clip_campaign_participants`, `clips`, `clip_reviews`, `clip_rewards` —
   exactly as specified in `clippingfeature.md` §7.1–§7.5.
2. Every index listed in §7.
3. Every check constraint, including the status vocabularies, the code format, the platform array subset, the
   8-key verification `?&` check, the URL length, the views range, and the `on delete restrict` money FKs.
4. RLS enabled on all five tables with the exact policies in §15, named per §15.
5. `revoke insert, update, delete` from `anon, authenticated` on all five (select-only policies plus
   function-owned writes), matching the `autodm_requests` precedent.
6. Triggers: `set_updated_at` on the four mutable tables, `clips_url_guard` (canonicalisation + rejection),
   `clip_campaigns_lifecycle_guard` (state machine + budget lock), `clip_code_immutable_guard` (campaign
   participation immutability), `clips`/`clip_code_snapshot` identity immutability inside `clip_reviews_guard`
   and the clip-code immutability guard, `clip_reviews_guard` (no update/delete), `clip_rewards_guard`
   (immutability + delete refusal + lock-shape consistency).
7. `alter table public.ledger_entries … ` extension of the `type` check to include `clip_reward`, **and** of the
   amount sign check so `clip_reward` requires `amount > 0` (a creator credit is always positive).
8. Storage: `clip-banners` bucket (public read, 5 MB, png/jpeg/webp/gif) + the 4 policies in §7.8.
9. `platform_settings.clip_default_rate_per_1k_views numeric(14,4) not null default 50.0000` + its positive
   check constraint.
10. `update_platform_settings` re-created with the 12-parameter signature, preceded by the `drop function` of
    the live 11-parameter form, followed by explicit re-grants and a `comment on`.
11. `bump_platform_settings_version()` extended with the new column in its explicit change-detection list, so
    a clip-rate-only edit still bumps `version`.
12. `supabase/tests/clipping_regression.sql` created with the harness preamble and the **Schema** and
    **Constraint integrity** assertion groups from `clippingfeature.md` §20.1.

### 5. Out of Scope

- **Any clipping RPC.** No `clip_*` or `admin_clip_*` function is created in this phase.
- Any UI, nav entry, route, component or query key.
- `clip-banners` being written to by the app (policies exist; the uploader is Phase 2).
- The **settings form field** for the new rate (Phase 10) — only the column and the RPC parameter ship here.
- Adding the five tables to the `supabase_realtime` publication (Phase 11).
- Any change to `creator_balance_summary`, `create_withdrawal_reservation`, `admin_profit`, or any report.

### 6. Database

**Tables.** Five, per §7. Money is `numeric(12,2)`; the rate is `numeric(14,4)`; view counts are `bigint`.

- `clip_campaigns` — `id uuid pk`, `title text` (3–120 trimmed), `banner_url text` (nullable, must match the
  `clip-banners` public URL shape), `description text` (≤2000), `instructions text` (≤4000),
  `drive_url text` (`~ '^https://drive\.google\.com/'`), `budget_total numeric(12,2) > 0`,
  `budget_committed numeric(12,2) not null default 0`, `payout_per_1k_views numeric(14,4) > 0 and <= 1000`,
  `platforms text[]` (non-empty subset of `{instagram,youtube,tiktok}`), `starts_at timestamptz not null
  default now()`, `ends_at timestamptz null`, `status text not null default 'draft'` (5-value check),
  `min_reward_threshold numeric(12,2) >= 0 default 0`, `max_reward_per_submission numeric(12,2) > 0 null`,
  `participant_limit integer > 0 null`, `max_clips_per_creator integer > 0 null`, `published_at`,
  `closed_at`, `rate_locked_at`, `created_by uuid` FK `profiles(id) on delete restrict`, timestamps.
  Check `ends_at is null or ends_at > starts_at`.
- `clip_campaign_participants` — `id`, `campaign_id` FK cascade, `creator_id` FK restrict,
  `clip_code text check ~ '^[0-9]{6}$'`, `status text` (4-value check, default `active`), `joined_at`,
  `stopped_at`, `stop_reason`, `code_rotated_at`, timestamps. **Unique `(campaign_id, clip_code)`** and
  **unique `(campaign_id, creator_id)`**.
- `clips` — `id`, `campaign_id` FK cascade, `participation_id` FK cascade, `creator_id` FK restrict,
  `clip_code_snapshot text` (server-copied), `platform text` (3-value check), `url text` (≤500),
  `canonical_url text`, `status text` (6-value check, default `pending`), `valid_views bigint null` with
  range 1…2000000000, `reviewer_id`, `reviewed_by`, `reviewed_at`, `rejection_reason`, `rejection_note`,
  `lapse_reason`, `note`, `submitted_at`, timestamps. **Unique `(campaign_id, canonical_url)`**.
  Checks tying `approved` to views+reviewer+timestamp, `rejected` to a reason, `lapsed` to a lapse reason, and
  clearing `reviewer_id` on any terminal decision.
- `clip_reviews` — `id`, `clip_id` FK **restrict**, `campaign_id` FK restrict, `creator_id` FK restrict,
  `admin_id` FK restrict, `action text` (7-value check: claim, release, set_views, approve, reject, defer,
  lapse), `valid_views_before`, `valid_views_after`, `reward_amount numeric(12,2)`,
  `verification jsonb`, `rejection_reason`, `note`, `created_at`. **Unique `(clip_id, created_at, id)`** is
  *not* used; ordering is `(clip_id, created_at desc, id)`.
- `clip_rewards` — `id`, `clip_id` FK restrict **unique**, `participation_id` FK restrict,
  `campaign_id` FK restrict, `creator_id` FK restrict, `ledger_entry_id` FK restrict **unique**,
  `reward_amount numeric(12,2) > 0`, `valid_views bigint`, `payout_per_1k_views numeric(14,4)` (snapshot),
  `capped boolean not null default false`, `status text not null default 'locked'` (locked/unlocked),
  `unlock_reason text`, `unlocked_at`, `credited_at`, timestamps. Partial index
  `(creator_id) where status = 'locked'`.

**Server-controlled fields.** `clip_campaigns.budget_committed`, `published_at`, `closed_at`,
`rate_locked_at`, `created_by`; `clip_campaign_participants.creator_id`, `clip_code`, `joined_at`;
`clips.creator_id`, `campaign_id`, `participation_id`, `clip_code_snapshot`, `canonical_url`, `valid_views`,
`reviewer_id`, `reviewed_by`, `reviewed_at`, `rejection_*`, `lapse_reason`; every `clip_reviews` column; every
`clip_rewards` column. None is ever accepted from a client.

**Immutable fields.** Enforced by triggers, per §7: `clips.campaign_id/creator_id/participation_id/
clip_code_snapshot/canonical_url/submitted_at`; `clip_reviews` entirely (update and delete both refused);
`clip_rewards.reward_amount/valid_views/payout_per_1k_views/creator_id/clip_id/ledger_entry_id/campaign_id/
credited_at`, with only `status`, `unlock_reason`, `unlocked_at`, `updated_at` mutable and only through the
Phase 8 unlock RPCs.

**Storage.** `clip-banners`: public bucket, 5 MB cap, mime types `png/jpeg/webp/gif`, 4 policies —
public select; admin insert/update/delete on the bucket prefix.

### 7. Backend / RPC

None. This phase creates no function except the re-created `update_platform_settings`.

The **only** behavioural change to existing code is `public.update_platform_settings`, which must be handled as
an ordered sequence (§13.4): `alter table` + constraint → `drop function if exists` the live 11-parameter form
(it already carries `p_razorpay_fee_rate`, added by `20260928000000_admin_reporting.sql`; the 10-parameter form
named in older notes no longer exists) → `create or replace` the 12-parameter form with
`p_clip_default_rate_per_1k_views numeric` inserted before `p_version` and included in the existing
`v_before`/`v_after` audit objects → re-assert `revoke all … from public, anon` and `grant execute … to
authenticated` for the **new** signature → `comment on function`.

`bump_platform_settings_version()` does need a change: it detects edits with an explicit column list rather
than by comparing the whole row, so it must gain
`new.clip_default_rate_per_1k_views is distinct from old.clip_default_rate_per_1k_views`. Without it, an admin
editing only the clip rate would not bump `version`. This must be asserted, not assumed — the regression suite
updates the clip rate alone and requires `version + 1`.

### 8. Security / RLS

| Table | Read | Write |
| --- | --- | --- |
| `clip_campaigns` | creator: `published` **or** holds a participation **or** `is_admin()` | admin only, via RPC |
| `clip_campaign_participants` | own row **or** `is_admin()` | admin only, via RPC |
| `clips` | own row, plus campaign-brief read for participants, plus `is_admin()` | admin only, via RPC |
| `clip_reviews` | own row **or** `is_admin()` | admin insert only; **no** update/delete policy for any role |
| `clip_rewards` | own row **or** `is_admin()` | admin only, via RPC |

- RLS **enabled** on all five. No `for all to public` shortcut. Nothing readable by `anon`.
- `revoke insert, update, delete on <table> from anon, authenticated` on all five, so direct DML is
  structurally impossible for every client — the `autodm_requests` pattern.
- `clip_reviews` update/delete refused twice over: revoked grants *and* the guard trigger.
- `clip_rewards` delete refused twice over: revoked grants *and* the guard trigger.
- The third `clip_campaigns` read clause (`holds a participation`) is what keeps §5.2's read-only history
  reachable after close; dropping it silently breaks creator history.
- No service-role operations are introduced. The clipping feature has **no** edge function — every RPC is
  called directly from the authenticated client, exactly like `admin_review_autodm_request`.

### 9. Creator Side

None. No route, view, component, hook or query key. The creator cannot observe that this phase happened.

### 10. Admin Side

None beyond the database. The Admin surface does not change; the settings **column** exists but has no form
field until Phase 10.

### 11. Business Logic

- Campaign `status` is `draft` on insert; nothing publishes automatically.
- `budget_committed` starts at `0` and is only ever changed by the Phase 7 approve path.
- `ends_at` in the past does **not** transition anything — the campaign stays `published` until an admin closes
  it (Phase 8). No scheduled job, no trigger, no auto-close.
- `clip_code` and `clip_code_snapshot` are `^[0-9]{6}$` from the moment the row exists; no code is ever
  `null`.
- `verification jsonb`, when present, must contain **all eight** keys (§9.2) — enforced by the `?&` operator so
  a partial object is rejected even on a hand-written insert.
- `creator_balance_summary`, the ledger and every existing report are untouched. The only existing-behaviour
  change in the whole phase is the additive settings parameter.

### 12. Financial Logic

No money moves in this phase, but the money **shape** is fixed here and must be right the first time:

- `reward_amount numeric(12,2)` — paise precision, no float anywhere in the chain.
- `payout_per_1k_views numeric(14,4)` — a rate can express ₹0.0001/1K, and the snapshot column guarantees a
  historical reward can never be reinterpreted by a later rate change.
- `clip_reward` added to `ledger_entries.type`. The value is additive; `sale`, `withdrawal`,
  `withdrawal_reversal` and `adjustment` are untouched, so every existing sum, report and reconciliation check
  keeps its meaning. Because `clip_reward` is a **positive** credit like `sale`, the existing
  `sum(ledger_entries.amount)` totals include it automatically — which is why Phase 10 needs no change to
  `admin_balances_totals()`'s existing tiles.
- Every `profiles` FK and every money FK is `on delete restrict` (the
  `20260919000014_finance_hardening.sql` §4 convention), so no cascade can ever reach a credited reward or its
  review trail.
- No reward row is insertable except by the Phase 7 function; nothing in this phase makes money.

### 13. Realtime

None, deliberately. The five tables are **not** added to the `supabase_realtime` publication in this phase —
that is Phase 11's job, together with the client subscriptions, so that the publication and the client registry
always change in the same commit. A consequence to accept consciously: through Phase 10 no clipping table
emits realtime events, which is correct, because no clipping screen is live yet.

### 14. Validation

Client validation does not exist yet, so every rule is enforced server-side by a constraint, which is the
strongest form available:

| Rule | Enforcement |
| --- | --- |
| title 3–120 trimmed chars | check constraint |
| description ≤2000, instructions ≤4000 | check constraints |
| `drive_url` is a Google Drive link | check constraint (prefix regex) |
| budget > 0, rate in (0,1000], threshold ≥0 | check constraints |
| `platforms` non-empty and a subset of the 3 | check constraint |
| `ends_at > starts_at` | check constraint |
| `clip_code` exactly 6 digits | check constraint, both tables |
| platform ∈ 3 values | check constraint |
| `url` ≤500 chars | check constraint |
| `valid_views` in 1…2000000000 or null | check constraint |
| verification has all 8 keys | check constraint with `?&` |
| `banner_url` matches the bucket URL shape | check constraint |
| default rate in (0,1000] | check constraint on `platform_settings` |

### 15. Error Handling

No user-facing errors yet. The rejection paths that will surface later are already shaped here: an invalid
insert raises a PostgreSQL constraint-violation error, which is exactly what the Phase 2+ RPCs translate into
the specific `clippingfeature.md` §14.4 codes rather than surfacing raw.

### 16. Testing

**SQL regression** — `supabase/tests/clipping_regression.sql`, created now in the sibling-suite shape (header
comment, `begin; … rollback;`, `pg_temp.t_results … on commit drop`, `pg_temp.ok()`, self-seeded dataset):

- *Schema group:* all 5 tables exist with RLS enabled; no `anon` grants; `ledger_entries_type_check` includes
  `clip_reward`; `clip-banners` bucket + its 4 policies exist; `platform_settings.clip_default_rate_per_1k_views`
  exists; `update_platform_settings` carries the new parameter **and the old 10-argument signature is gone**.
- *Constraint integrity group:* `clip_reviews` update and delete both raise; `clip_rewards` delete raises; a
  `reward_amount` mutation raises; each of `unique (campaign_id, clip_code)`, `(campaign_id, creator_id)`,
  `(campaign_id, canonical_url)`, `unique (clip_id)`, `unique (ledger_entry_id)` rejects a duplicate; the
  `clips` identity columns reject mutation; the 8-key `?&` check rejects a partial `verification` object;
  `on delete restrict` actually blocks a cascade delete of a parent row.

**Vitest:** none — no client code.

**Playwright:** none.

### 17. Regression

- `supabase db reset` applies the migration set cleanly, sequentially, with no ordering dependency.
- The full existing SQL regression set passes — in particular `admin_settings_regression.sql` (the settings RPC
  changed) and `admin_finance_regression.sql` (the ledger type check changed). These two are the phase's real
  risk and must be run, not assumed.
- `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` green.
- No creator-visible behaviour changes: dashboard, storefront, checkout, earnings and withdrawals are
  byte-identical.

### 18. Definition of Done

- [ ] Migration `20261001000001_clipping_schema.sql` applies on a fresh `supabase db reset` and is idempotent
      on re-run.
- [ ] All 5 tables, every §7 index and every §7 constraint exist; verified by `pg_indexes`/`pg_constraint`
      queries in the suite, not by reading the file.
- [ ] RLS enabled on all 5 with the named policies; `anon` can select nothing; `authenticated` holds no
      insert/update/delete on any of the 5.
- [ ] `clip_reviews` is append-only and `clip_rewards` is undeletable, proven by attempted DML in the suite.
- [ ] `clip_reward` is in the `ledger_entries` type check.
- [ ] `clip-banners` bucket + 4 policies exist and are idempotent.
- [ ] `platform_settings.clip_default_rate_per_1k_views` exists with its constraint; `update_platform_settings`
      has exactly one writable signature; `bump_platform_settings_version()` still increments `version` when the
      new column changes; a settings write still writes its before/after audit row including the new key.
- [ ] Schema + Constraint integrity assertion groups pass in `clipping_regression.sql`.
- [ ] `admin_settings_regression.sql` and `admin_finance_regression.sql` still pass.
- [ ] Zero clipping RPCs, routes, components or nav entries exist (verifiable by `rg clip_` over `src/`).
- [ ] Phase report written, including any deviation and its reason.

### Phase Completion Gate

```
✓ supabase db reset clean, migration idempotent
✓ 5 tables + indexes + constraints verified present by query
✓ RLS enabled on all 5; anon sees nothing; authenticated has no direct DML
✓ clip_reviews append-only; clip_rewards undeletable — proven by attempted DML
✓ ledger_entries.type includes clip_reward
✓ clip-banners bucket + 4 policies present
✓ clip_default_rate_per_1k_views column + constraint + 11-param RPC; old signature gone
✓ version optimistic lock still fires on the new column
✓ clipping_regression.sql schema + constraint groups pass
✓ admin_settings_regression.sql + admin_finance_regression.sql pass (no regression)
✓ npm test / typecheck / lint / build green
✓ no clipping RPC, route, component or nav entry exists yet
```

### Next Phase Readiness

**Phase 2 can begin because:**

- `clip_campaigns` exists with every column the campaign form binds, including `banner_url`,
  `drive_url`, `budget_total`, `payout_per_1k_views`, `platforms`, `starts_at`/`ends_at` and all four optional
  caps.
- The RLS policies and revoked grants are in place, so Phase 2's admin write RPCs are the only possible write
  path — no client DML path exists to accidentally rely on.
- The `clip-banners` bucket and its admin write policies exist, so the banner uploader has somewhere to upload.
- `platform_settings.clip_default_rate_per_1k_views` is readable, so the campaign form can pre-fill the rate and
  show the "platform default ₹X" hint.
- `created_by` is FK-restricted and `status` defaults to `draft`, so `admin_clip_create_campaign` has a defined
  insert contract.
- The reward/budget columns exist but are unreachable and unwritten, so no money can move before Phase 7.

---

## 4. PHASE 2 — Admin campaign management

### 1. Objective

Deliver the first usable Clipping product surface: an admin can create a campaign with every configured field
including a banner image, edit it, publish it, pause and resume it, and delete an empty draft — and can list
and inspect campaigns with live budget figures. This is the slice that makes Phases 3–8 possible, because until
a campaign exists there is nothing for a creator to browse, join or submit against.

### 2. Why This Phase Comes Here

**Before:** Phase 1 (schema + storage + settings column).
**After:** Phase 3, which needs published campaigns with target platforms, budgets and rates to browse and join.

Campaign authoring deliberately precedes the entire creator surface. `clippingfeature.md` §21 would have put
creator join first and campaign creation second, which ships a creator UI with an empty list and an inert Join
button. Fixing that ordering is the single most important structural decision in this plan.

### 3. Dependencies

- **Previous clipping phases:** Phase 1 (all five tables, RLS, `clip-banners`, settings column).
- **Existing PayPage systems:** `src/features/admin/pages/AdminPage.tsx` (`?view=` switch, now 17 cases),
  `src/lib/nav.ts` (`adminNavSections` Platform group + `adminMoreNav`), `AdminForbiddenGate`,
  `AdminPinModal` (`src/features/admin/pin/components/AdminPinModal.tsx`) and `useAdminPin`,
  `public.admin_token_valid(p_token)` + `public.admin_audit(...)`, `DataTable`, `FilterBar`, `SearchInput`,
  `PageMetaBar`, `TabPanel`/`SlidingTabs`, `useAdminPagedQuery`, `EmptyState`/`ErrorState`/`ListSkeleton`,
  `src/features/admin/lib/api.ts` (per-action named exports), `adminQueryKeys` in
  `src/features/admin/lib/invalidation.ts`, the `lib/*UrlState.ts` convention, HeroUI v3, `lucide-react`,
  the existing storage-upload pattern.
- **Required infrastructure:** none beyond the above.

### 4. Scope

**Database** — migration `20261001000002_clipping_campaign_admin.sql`: no schema change beyond Phase 1; only
functions. (The one exception, if the Phase 1 suite surfaced a missing index on
`clip_campaigns(status, starts_at)`, is added here and noted as a deviation.)

**Backend / RPC** — seven functions:

| Function | PIN | Notes |
| --- | --- | --- |
| `admin_clip_create_campaign(p_payload jsonb)` | no | Validates every §4.3 field server-side, inserts as `draft`, returns `{ok, campaign_id}`; audits `campaign.create` |
| `admin_clip_update_campaign(p_campaign_id uuid, p_patch jsonb, p_pin_token text default null)` | **conditional** | Non-financial fields (title, banner, description, instructions, drive_url, platforms) without PIN; any patch touching `budget_total`, `payout_per_1k_views`, `min_reward_threshold`, `max_reward_per_submission`, `participant_limit`, `max_clips_per_creator` requires a valid PIN, because they are financial terms |
| `admin_clip_publish_campaign(p_campaign_id uuid, p_pin_token text)` | yes | Requires a complete campaign (§4.3) and `rate > 0`; sets `published_at` once; audits `campaign.publish` |
| `admin_clip_pause_campaign(p_campaign_id uuid, p_pin_token text)` | yes | `published ⇄ paused`, reversible; audits `campaign.pause` |
| `admin_clip_delete_campaign(p_campaign_id uuid, p_pin_token text)` | yes | Only `draft` **and** 0 participations, else `campaign_not_deletable`; hard delete; audits `campaign.delete` |
| `admin_clip_list_campaigns(p_status text default null)` | no | Campaign list with computed `budget_remaining`, participant count, pending-review count |
| `admin_clip_get_campaign(p_campaign_id uuid)` | no | Drawer payload: campaign + participants + budget summary (Clips and Audit tabs arrive in Phases 5 and 10) |

`campaign.resume` is not a new function: resume is `publish` on a `paused` campaign, so
`admin_clip_publish_campaign` accepts both `draft` and `paused` and audits `campaign.publish` for the latter.

**Admin side** — `?view=clips` with two screens:

- **Screen A — Campaigns.** `ClipCampaignTable` over `DataTable`: banner thumb (or the deterministic
  placeholder), title, `ClipStatusPill`, platform badges, budget committed/total with `ClipBudgetBar`,
  participants, pending reviews, starts/ends, created-by, created-at. `FilterBar` (status) + `SearchInput`
  writing through `clipsUrlState.ts`. `PageMetaBar` marks computed columns **DERIVED**. Row actions: Edit,
  Publish, Pause/Resume, Close (disabled, with "available from Phase 8" tooltip), Delete (draft only).
- **Screen B — Campaign form.** `ClipCampaignForm` + `ClipBannerUploader`: title, banner (drag-drop, preview,
  replace, remove; PNG/JPEG/WEBP/GIF ≤5 MB to `clip-banners`), description, instructions, Drive link with an
  inline prefix hint, budget, ₹/1K rate pre-filled from `clip_default_rate_per_1k_views` with a "platform
  default ₹X" hint, three platform checkboxes, start/end date, min threshold, max per submission, participant
  cap, clips-per-creator cap. Cannot save without title, description, instructions, Drive link, budget, rate
  and ≥1 platform.
- **Drawer shell.** `?view=clips&screen=campaign&id=<uuid>` renders the Budget tab now; Participants arrives in
  Phase 3, Clips in Phase 5, Audit in Phase 10.

**Nav.** `adminNavSections` Platform group gains
`{ key: 'clips', label: 'Clipping', to: '/admin?view=clips', icon: Video, view: 'clips' }` (`Video` from
`lucide-react`), plus the matching `adminMoreNav` entry. `AdminPage.tsx` gains `case 'clips'`. The case is
wrapped in `AdminForbiddenGate` like every other admin view.

**Query keys.** `adminClipCampaigns(search, status, page)`,
`adminClipCampaign(id)` in `queryClient.ts`; mirrored into `adminQueryKeys` in `invalidation.ts`.

### 5. Out of Scope

- **Campaign Close** — it lapses clips and unlocks rewards, both of which need money that does not exist until
  Phase 7. The button renders disabled with a reason.
- Participant rows and the Participants tab (Phase 3 — creators have not joined yet).
- The Clips queue tab in the drawer, and every clip-related RPC (Phase 5).
- The Audit tab in the drawer and audit **label** metadata (Phase 10 — `admin_audit_log` rows are written from
  this phase, they just render with the fallback label until then).
- Any creator-facing surface, browse or join.
- Money: no reward, no ledger write, no budget commitment. `budget_remaining` is displayed but always equals
  `budget_total`.
- Realtime (Phase 11) — the campaign list does not live-update yet.
- The `clip_default_rate_per_1k_views` **settings form field** (Phase 10).

### 6. Database

No new tables, columns or constraints. Every campaign field and constraint already exists from Phase 1.

**Server-controlled.** `status`, `published_at`, `budget_committed`, `rate_locked_at`, `created_by`,
`closed_at` are never taken from the payload. `admin_clip_create_campaign` accepts only the §4.3 configuration
fields and writes `status='draft'` itself.

**Immutable in this phase.** Nothing new; `created_by` and `published_at` are write-once (a second publish on
an already-`published` campaign returns `unchanged` and does not move `published_at`).

**Writable by admins.** `title`, `banner_url`, `description`, `instructions`, `drive_url`, `budget_total`,
`payout_per_1k_views`, `platforms`, `starts_at`, `ends_at`, `min_reward_threshold`,
`max_reward_per_submission`, `participant_limit`, `max_clips_per_creator` — the last seven subject to the PIN
condition on update.

### 7. Backend / RPC

Every function is `SECURITY DEFINER`, `set search_path = public`, `jsonb` in/out, granted explicitly.

- **Authorization.** `is_admin()` + `auth.uid() is not null` first, verbatim. The four PIN functions then
  require `public.admin_token_valid(p_pin_token)` **before any write**.
- **Validation.** `p_payload` / `p_patch` keys are allow-listed; an unknown key is rejected rather than ignored.
  Each value is validated against the Phase 1 check constraints explicitly so the admin gets
  `invalid_*`-style feedback instead of a raw constraint-violation message. `payout_per_1k_views` must be
  `> 0 and <= 1000`; `platforms` must be a non-empty subset of the 3 values; `budget_total > 0`.
- **Transaction boundary.** `create` is a single insert + audit row in one transaction. `update` locks the
  campaign `for update`, applies the patch, writes one audit row per changed field group, commits.
- **Idempotency.** `publish` on an already-`published` campaign returns `{ok, unchanged: true}` and writes no
  second audit row. `pause` on a non-`published` campaign is refused. `delete` on a non-draft or non-empty
  campaign is refused with `campaign_not_deletable`.
- **Error handling.** `not_authorized`, `campaign_not_found`, `campaign_not_deletable`, plus validation codes
  for each field. No generic failure path.
- **Audit.** `campaign.create`, `campaign.update` (with the changed field names and before/after for financial
  terms), `campaign.publish`, `campaign.pause`, `campaign.delete` — one `public.admin_audit(...)` row per call,
  same transaction, `actor = auth.uid()`.

### 8. Security / RLS

- Only `is_admin()` may create, edit, publish, pause or delete a campaign. A creator receives `42501` from
  every one of the seven functions — asserted in the suite, not assumed.
- The creator read policy is untouched and already correct: a creator sees `published` campaigns (so Phase 3 can
  browse them) plus any campaign they hold a participation in.
- **PIN discipline.** `publish`, `pause`, `delete` and any financial-term `update` require
  `admin_token_valid`. The test must prove a financial-term edit is refused without a token *and* that a
  non-financial edit succeeds without one, because that conditional split is the whole point of the design.
- The PIN token is passed as a parameter, held in React state only, never in `localStorage` and never in a URL.
- An expired or forged token fails exactly as it does for every other FIN write in PayPage.
- **No self-escalation:** `admin_clip_update_campaign` cannot change `created_by`, `status` or
  `budget_committed`; those keys are not in the allow-list.
- The banner uploader writes only to `clip-banners`, which has no `authenticated` write policy — admin-only by
  policy, so a creator cannot upload a campaign banner even though the bucket is publicly readable.

### 9. Creator Side

None. No creator route, view, component or query key is touched in this phase. The creator's Clips tab arrives
in Phase 3 with the data to populate it.

### 10. Admin Side

- **Route:** `/admin?view=clips` via `case 'clips'` in `AdminPage.tsx`, wrapped in `AdminForbiddenGate`;
  sub-screen state in the URL through `clipsUrlState.ts` so the drawer is linkable and back-button safe.
- **Table:** `ClipCampaignTable` over the shared `DataTable`, sortable headers via the existing `sort.ts`
  `sortRows`/`toggleSortDirection`, `row-link` into the campaign drawer.
- **Filters/search:** status `FilterBar` + debounced `SearchInput` (title), both writing to the URL; page and
  filters reset through the shared `useAdminPagedQuery` envelope.
- **Detail:** the drawer shell with the Budget tab (committed vs total vs remaining, `ClipBudgetBar`).
- **Form:** `ClipCampaignForm` with `ClipBannerUploader`; inline validation mirroring the DB checks;
  `FormField`/`TextareaField` wiring; `DatePicker` for the schedule.
- **Actions:** Publish, Pause, Resume, Delete — each PIN-gated through `AdminPinModal`; Delete uses the
  typed-input `ConfirmDialog` mode because it is destructive and irreversible.
- **Permissions:** all seven RPCs re-assert `is_admin()`; the UI hides actions the caller cannot perform but the
  server is the authority.
- **Admin PIN:** `useAdminPin` → `AdminPinModal` for every PIN action, including the conditional financial-term
  edit.
- **Audit events:** written from this phase (see §7). Labels land in Phase 10.
- **States:** `ListSkeleton` while the list loads; `EmptyState` ("No campaigns yet — create your first one")
  when there are none; `ErrorState` with a retry on failure; per-field inline errors in the form; `PageMetaBar`
  timestamp on every screen.

### 11. Business Logic

- A campaign is created as `draft` and is invisible to creators. Only `publish` exposes it.
- **Publish preconditions:** title, description, instructions, `drive_url`, `budget_total > 0`,
  `payout_per_1k_views > 0`, ≥1 platform, and a valid schedule. A campaign missing any of these cannot be
  published and the admin is told which field.
- `published_at` is set once and never moved, even across pause/resume cycles.
- **Pause is reversible and unlocks nothing.** `published ⇄ paused`; while paused, joins and submissions are
  refused but the queue stays reviewable and budget stays enforceable (§4.1). Pausing is implemented here as
  state only; its effect on join/submit lands with those functions in Phases 3 and 4 and is asserted there.
- **Delete is draft-only and empty-only.** Any participation or any non-`draft` status →
  `campaign_not_deletable`. Delete is a hard delete and is therefore irreversible — hence the typed confirm.
- **Schedule is advisory until Phase 3/4 consume it:** `starts_at`/`ends_at` are stored and displayed here; the
  "Starts on / Ended — awaiting close" badges become meaningful once creators browse in Phase 3.
- **Budget is display-only in this phase:** `budget_remaining = budget_total − budget_committed`, and
  `budget_committed` is still always `0`.

### 12. Financial Logic

No money moves. But two financial guarantees are established here because they are *terms*, not movements:

- **The PIN boundary for financial terms.** `budget_total` and `payout_per_1k_views` are platform-money terms;
  changing either after publication requires a PIN and an audit row with before/after values. This is the
  pattern the Phase 7 rate freeze builds on.
- **`budget_committed` is not admin-writable.** It appears in no allow-list, so no RPC and no client can inflate
  or deflate committed budget. It moves only through the Phase 7 approve transaction.
- `payout_per_1k_views > 0` is a publish precondition, which is what makes §10.5's "no runtime fallback"
  decision safe: there is no state in which an approvable campaign lacks a rate.
- All money renders through `Amount`. The rate renders at its `numeric(14,4)` precision.
- No ledger interaction of any kind in this phase.

### 13. Realtime

None. The campaign list and drawer do not live-update yet. `clip_campaigns` is deliberately **not** in the
`supabase_realtime` publication (Phase 11), and no admin registry entry is added. A second admin's publish is
visible on next navigation or manual refresh. This is the accepted cost of keeping realtime behind stable
data flows.

### 14. Validation

Client validation mirrors the DB checks for fast feedback; the constraint is the authority and the RPC error is
what the user finally sees.

- **Form:** title trimmed 3–120; description required ≤2000; instructions required ≤4000; `drive_url` must
  match `^https://drive\.google\.com/` with an inline hint rather than a generic error; budget numeric > 0;
  rate numeric in (0,1000]; ≥1 platform checked; `ends_at > starts_at` when both set; optional caps positive
  integers when present.
- **Banner:** client-side type/size pre-check (png/jpeg/webp/gif, ≤5 MB) for fast feedback; the storage policy
  and bucket constraint are the real gate, and an upload failure must surface as a field error, not a toast
  that vanishes.
- **Publish:** disabled with the missing field names listed when preconditions are unmet.
- **Delete:** typed-input confirm; the server independently refuses a non-draft or non-empty campaign.
- **Rate change:** an admin changing the rate of a campaign whose `rate_locked_at` is set will be refused by
  the Phase 7 trigger with `rate_locked`; in this phase no campaign can have `rate_locked_at` set, so the
  affordance is simply absent.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Non-admin calls any function | `not_authorized` | `AdminForbiddenGate` should already have blocked it; the error surfaces as a permission message, not a crash |
| Missing/expired PIN on a FIN action | `not_authorized` | `AdminPinModal` reopens with the attempts-remaining and expiry note |
| Publish with an incomplete campaign | validation code | Field-level errors; the form does not clear the admin's input |
| Publish/pause an already-`published`/non-`published` campaign | `unchanged` or refusal | Idempotent success toast; no duplicate audit row |
| Delete a non-draft or non-empty campaign | `campaign_not_deletable` | Explicit message naming the reason (has participants / not draft) |
| Unknown campaign id | `campaign_not_found` | `ErrorState` with a back-to-list action |
| Invalid field value | specific validation code | Inline field error |
| Upload rejected | storage error | Field error on the banner input |
| List/network failure | transport error | `ErrorState` + retry; navigation never blocked |

### 16. Testing

**Vitest**

- `src/features/admin/clips/lib/clipsUrlState.test.ts` — parse/format/serialise round-trip, invalid enum and
  date values dropped, `page >= 0`, filter change resets page, unknown view falls back (following
  `transactionsUrlState.test.ts`).
- `campaignMeta.test.ts` — status label/variant map, budget-derived label, publish-readiness selector
  (pure functions, following `transactionsMeta.test.ts`).
- Component smoke tests — `ClipCampaignTable` renders rows and the budget bar, `ClipBannerUploader` rejects an
  oversized/wrong-type file before upload, `ClipCampaignForm` blocks submit when required fields are empty.

**SQL regression** — extend `clipping_regression.sql` with:

- *Campaign CRUD group:* create returns a `draft` id; every §4.3 validation refuses; unknown payload key refused;
  update applies a non-financial patch; update of a financial term without a PIN raises; with a valid token it
  succeeds and writes a before/after audit row.
- *Authorization group:* a creator and an anonymous caller get `42501` on all seven functions; publish preconditions
  enforced; publish twice → `unchanged` and one audit row; pause/resume legal, pause a `draft` refused; delete
  refused with participations and refused when not draft; delete of an empty draft succeeds.
- *RLS group:* anon selects nothing; a creator can select a `published` campaign but not a `draft` one; a creator
  cannot insert/update/delete a campaign row directly.

**Playwright** — create `e2e/clipping.spec.ts` with the first two flows: *admin campaign lifecycle* (create with
banner → publish → pause → resume) and *role separation* (a creator cannot reach `/admin?view=clips`; the nav item
is absent for a creator).

### 17. Regression

- Every existing admin view (17 cases) still routes and renders; the new `case 'clips'` is additive.
- `adminNavSections` grouping and the mobile `adminMoreNav` overflow still render correctly with one more item;
  active-state highlighting still works through `isNavItemActive`.
- `useAdminPagedQuery`, `FilterBar` and `SearchInput` behaviour unchanged for the 15 pre-existing admin lists.
- The withdrawals queue, its PIN flow and its audit trail unchanged.
- Existing storage buckets and their policies untouched; `clip-banners` is purely additive.
- `admin_settings_regression.sql` and `admin_finance_regression.sql` still pass (Phase 1 changed both areas).
- All 14 existing SQL suites pass; all existing Vitest files pass; `npm run typecheck`/`lint`/`build` green.

### 18. Definition of Done

- [ ] An admin can create a campaign with banner + all required fields, and it appears in the list as `draft`.
- [ ] The campaign is invisible to creators while `draft`, and browsable once published (the RLS half is
      asserted here even though the creator UI is Phase 3).
- [ ] Publish, Pause, Resume, Edit and Delete all work and each writes exactly one audit row.
- [ ] Financial-term edits require a PIN and are refused without one; non-financial edits do not require one.
- [ ] `budget_committed` is 0 and unreachable from any client path.
- [ ] Every field-level validation from §14 is enforced server-side and reflected inline in the form.
- [ ] Delete is refused for non-draft and for any campaign with a participation; typed confirm used.
- [ ] Banner upload works to `clip-banners` with preview/replace/remove, and rejects bad type/size.
- [ ] `?view=clips` renders Screen A and Screen B and the drawer's Budget tab; loading/empty/error states all
      present and distinct.
- [ ] Nav entry present for admins in the Platform group + mobile overflow; absent for creators.
- [ ] Vitest: `clipsUrlState` + `campaignMeta` + 3 component tests pass.
- [ ] SQL: Campaign CRUD + Authorization + RLS groups pass.
- [ ] E2E: admin campaign lifecycle + role separation pass.
- [ ] Regression: full existing suite green; no existing view, list or query key changed behaviourally.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ campaign create / edit / publish / pause / resume / delete all work end to end
✓ draft invisible to creators; published visible via RLS
✓ financial-term edit requires PIN; non-financial edit does not
✓ budget_committed is 0 and not client-writable
✓ banner upload to clip-banners works; bad type/size rejected
✓ every §4.3 validation enforced server-side
✓ delete refused when not draft or when participants exist
✓ loading / empty / error states distinct on both screens
✓ nav entry correct for admin, absent for creator
✓ clipping_regression.sql campaign + authorization + RLS groups pass
✓ e2e admin campaign lifecycle + role separation pass
✓ all pre-existing admin views, lists and suites still green
```

### Next Phase Readiness

**Phase 3 can begin because:**

- Real campaigns exist with `published` status, budgets, rates, target platforms, schedules and banners.
- `clip_campaigns_creator_read` lets a creator select published campaigns, so `clip_browse_campaigns` has rows to
  return.
- `clip_campaign_participants` exists with `unique (campaign_id, creator_id)` and `unique (campaign_id,
  clip_code)` already enforced, so code issuance has a uniqueness guarantee to rely on.
- The creator Clips tab can be added as one `case 'clips'` in `DashboardPage.tsx` plus a nav entry, following
  the same pattern used here.
- `clip_code text check ~ '^[0-9]{6}$'` is already enforced, so the generator cannot write a malformed code.
- Admin PIN, audit and the drawer/tabs shell are proven, so Phase 3's participant tab and rotate/remove actions
  reuse them unchanged.
- Still no money: `budget_committed` is 0 and no reward can exist, so Phase 3 cannot accidentally create a
  financial state.

---

## 5. PHASE 3 — Creator discovery, campaign participation & the 6-digit clip code

### 1. Objective

Give creators the whole participation surface and give the platform its clip-code mechanism, complete with its
security model rather than split from it: a creator can browse joinable campaigns, read every campaign detail,
join, receive a **unique 6-digit code**, see and copy that code, understand what is required of them, and stop
participating later (Phase 8 owns stop's money effect). Admins get the campaign **Participants** tab with each
creator's code, join date, status and submission count, plus code rotation and force removal.

### 2. Why This Phase Comes Here

**Before:** Phase 2 (published campaigns exist to browse and join).
**After:** Phase 4, because submitting a clip requires a `participation_id`, a `campaign_id` and a
`clip_code_snapshot` to copy — none of which exist until a creator joins.

The code is delivered **here, whole**, because a code that cannot be verified is worse than no code: generation,
uniqueness, storage, RLS, both-sides visibility and immutability are one mechanism and are tested together.
The two halves that *use* the code necessarily land later — the submission snapshot in Phase 4 and the
review-time comparison in Phase 5 — and this plan tracks that explicitly in the gates rather than pretending
the feature ends here.

### 3. Dependencies

- **Previous clipping phases:** Phase 1 (participation table + code constraints), Phase 2 (published campaigns,
  drawer shell, nav, PIN, audit).
- **Existing PayPage systems:** `DashboardPage.tsx` (`searchParams.get('view') ?? 'overview'` switch, now 9
  cases), `src/lib/nav.ts` (`creatorNavSections` Money group + `creatorMoreNav`), `CreatorLayout`,
  `src/lib/api.ts` (creator named exports + `PROFILE_COLUMNS` discipline), `queryKeys` in `queryClient.ts`,
  `Amount`, `StatusPill`, `EmptyState`/`ErrorState`/`ListSkeleton`, `FormField`, `ConfirmDialog`, `TabPanel`,
  `admin_query`/paged read patterns, `public.is_creator_suspended(uuid)` as a read helper, `Video` icon from
  `lucide-react`.
- **Required infrastructure:** none new.

### 4. Scope

**Backend / RPC** — six functions:

| Function | Volatility | Notes |
| --- | --- | --- |
| `clip_browse_campaigns()` | `stable` | All joinable campaigns for the current creator, with `can_join` + `reason_unavailable`, budget remaining, participant count, schedule badges. **Every joinable published campaign is listed to every creator** — no targeting, no invite list |
| `clip_join_campaign(p_campaign_id uuid, p_notes text default null)` | `volatile` | §8.2 — issues the code, idempotent |
| `clip_my_campaigns()` | `stable` | Every participation row + campaign snapshot + clip counts by status |
| `admin_clip_rotate_code(p_participation_id uuid, p_pin_token text)` | `volatile` | New code, `code_rotated_at`, one `admin.clip.code_rotate` audit row carrying the previous code |
| `admin_clip_remove_participant(p_participation_id uuid, p_reason text, p_pin_token text)` | `volatile` | Sets `removed_by_admin`; **does not void, reverse or unlock anything** (§12.5) |
| `admin_clip_get_campaign` | `stable` | *(extended in this phase)* — now returns the participants array the Participants tab needs |

**Creator side** — `?view=clips` shell with two of its three tabs:

- **Tab 1 — Browse.** `ClipCampaignCard` grid: banner or deterministic placeholder gradient, title, platform
  badges, ₹/1K rate, `ClipBudgetBar` ("₹980 of ₹1,000 committed"), participant count, ends-on date, and a
  Join button that is disabled **with the reason shown** (`Starts on <date>` / `Ended — awaiting close` /
  `Full` / `campaign_full`). Joining opens a `ConfirmDialog` explaining the code obligation, then copies the code
  to the clipboard and shows "this code is your fingerprint — put it in your video caption".
- **Tab 2 — My campaigns.** One row per participation: campaign title + banner thumb, **`ClipCodeBadge`** (the
  6 digits + copy button), `ClipStatusPill` (Active / Paused / Stopped / Removed / Completed), clip count by
  status, earned/locked totals (both `0.00` until Phase 7), and the campaign requirements summary. The **Stop
  campaign** button appears here but is disabled with "available from Phase 8" — the money effect does not exist
  yet and a half-working stop would be worse than none.

**Admin side** — the drawer's **Participants tab** (`ClipParticipantsTable`): creator, code (`ClipCodeBadge`,
copyable), joined-at, status, stopped-at, submission count (0 until Phase 4), earned, locked (0.00), and a
**Remove** action (PIN + reason + typed confirm). Plus **Rotate code** per row (PIN + confirm).

**Nav.** `creatorNavSections` **Money** group gains
`{ key: 'clips', label: 'Clips', to: '/dashboard?view=clips', icon: Video, view: 'clips' }`, plus the matching
`creatorMoreNav` entry. `DashboardPage.tsx` gains `case 'clips'`.

**Query keys.** `clipCampaignsBrowse`, `clipCampaignsMine(userId)` in `queryClient.ts`.

### 5. Out of Scope

- **Clip submission** and everything about clips — Phase 4.
- **Stop campaign's money effect.** `clip_stop_campaign` itself is Phase 8, because it must unlock rewards; the
  button ships disabled here rather than half-wired.
- **Any reward, ledger or budget movement.** Earned/locked columns render `₹0.00` because no reward can exist.
- `creator_clipped_summary` / `creator_clipped_locked_total` / `creator_spendable_balance` — all Phase 8, since
  each is defined against money.
- The admin Clips/queue tab and the review drawer — Phase 5.
- Code **verification at review time** and the `clip_code_snapshot` write — Phases 4 and 5 respectively.
- Campaign Close — Phase 8.
- Realtime (Phase 11). The My-campaigns tab does not live-update when an admin pauses or closes.
- Any change to the creator's withdrawal or earnings surfaces.

### 6. Database

No new tables or columns. Phase 1 already provides everything, including
`unique (campaign_id, clip_code)` and `unique (campaign_id, creator_id)`.

**Code storage.** `clip_campaign_participants.clip_code text not null check ~ '^[0-9]{6}$'` — numeric digits
only, uppercase-insensitive at comparison time on the client, never editable. `code_rotated_at timestamptz null`
records the last rotation. There is deliberately **no** `previous_code` column: rotation history lives in
`admin_audit_log` (which does carry the previous code in its details), so the participation row keeps exactly one
current code and cannot drift.

**Server-controlled.** `creator_id` comes from `auth.uid()` and is never a parameter. `clip_code` is generated
server-side. `joined_at`, `stopped_at`, `stop_reason`, `code_rotated_at`, `status` are all written only by
their RPCs.

**Immutability.** `creator_id`, `campaign_id`, `clip_code`, `joined_at` are immutable after insert — a code is
replaced only by the rotate function, which writes a *new* code through the same guarded column and audits the
old value. `status` is mutable only through `clip_stop_campaign` (Phase 8) or
`admin_clip_remove_participant` (this phase).

### 7. Backend / RPC

**`clip_join_campaign` — the code generator, in order:**

1. Inline creator guard: `auth.uid()` non-null **and** an existing `profiles` row with `role='creator'` and
   `is_suspended = false`, else `not_authorized` (42501). There is no `is_creator()` helper to call.
2. Lock and read the campaign: `status='published'` **and** `now() >= starts_at` **and**
   `coalesce(ends_at,'infinity') > now()`, else `campaign_not_open`. A `paused` campaign fails here, which is
   what makes Phase 2's pause meaningful.
3. `participant_limit` reached → `campaign_full`. Also `budget_remaining <= 0` → `campaign_full` (§17.1 #8: a
   creator never joins something that cannot possibly pay).
4. Existing participation → return `{ok, unchanged: true, clip_code: <existing>}` and **do not insert**.
5. Generate: loop up to **20 attempts** of
   `floor(random() * 900000) + 100000` (i.e. `100000…999999`, always exactly 6 digits), each attempt
   `insert … on conflict (campaign_id, clip_code) do nothing`, with the whole loop inside the one transaction so
   a collision simply rolls back that attempt. After 20 collisions → `code_generation_failed`. A deterministic
   error beats an infinite loop.
6. Return `{ok, campaign_id, clip_code, joined_at, unchanged: false}`.

**No admin audit row is fabricated for a creator's own join** — that is an explicit decision (§8.2 step 6). The
`joined_at` on the participation row *is* the record.

**`clip_browse_campaigns`** lists every joinable published campaign (not only ones the creator has not joined —
`can_join` carries that fact) so the Browse tab can show a joined campaign with a disabled button and a reason.
Returns `budget_remaining` as a **DERIVED** figure; the client labels it as such.

**`admin_clip_rotate_code` / `admin_clip_remove_participant`** — `is_admin()` then
`admin_token_valid(p_pin_token)` before any write; lock the participation `for update`; audit in the same
transaction (`admin.clip.code_rotate` carrying the previous code, `campaign.remove_participant` with the
reason). `remove_participant` sets `removed_by_admin` and **only** that: no reward is voided, no lock state
changes, `budget_committed` is untouched. Re-removing an already-removed participant returns `unchanged`.

**Transaction boundaries / idempotency.** One transaction per call. Repeat joins return `unchanged` and write
nothing — proven by `unique (campaign_id, creator_id)` *and* the explicit early return, so a double-click cannot
create two codes or two rows.

**Error handling.** `not_authorized`, `campaign_not_found`, `campaign_not_open`, `campaign_full`,
`code_generation_failed`, `already_under_review` is not applicable here; `already_stopped` arrives in Phase 8.

### 8. Security / RLS

- **The code is a secret the creator must publish, not a credential.** It is not an auth token: it grants nothing
  and is safe to display to the creator and to admins. It is still protected from other creators.
- `clip_participants_creator_read`: `creator_id = auth.uid()` **or** `is_admin()`. **Creator B cannot read
  Creator A's participation row, and therefore cannot read A's code** — asserted directly in the suite, because
  a leaked code would let B submit A's video.
- No insert/update/delete policy for creators on the participation table: reads are direct, writes are RPC-only.
- `revoke insert, update, delete … from anon, authenticated` (Phase 1) means a creator cannot insert a
  participation row with a code of their choosing, cannot change their own code, and cannot change their status.
- **A suspended creator can neither read nor join**: the read RPCs start with the same inline guard that requires
  `is_suspended = false`, so suspension hides campaigns, participations and codes alike. Asserted.
- **Admin actions are PIN-gated** and audited; `admin_clip_get_campaign`'s participants array is admin-only by
  both the RPC guard and the RLS policy.
- The clip code appears in **no** public RPC, no storefront, no export and no URL. Only the two read paths
  (own participation, admin participant list) return it.
- `clip_code` is not a PIN and is never validated with `admin_token_valid` — the two must not be confused in
  code review; the reviewer function is the only place a code is compared.

### 9. Creator Side

- **Route/view:** `/dashboard?view=clips` as one `case 'clips'` in `DashboardPage.tsx`; tab state in the URL
  (`&tab=browse|mine`) so it is linkable and back-button safe, via `SlidingTabs`/`TabPanel`.
- **Components:** `ClipCampaignTabs`, `ClipCampaignCard`, `ClipCodeBadge`, `ClipStatusPill`, `ClipBudgetBar`.
- **Forms/actions:** Join (confirm dialog → RPC → copy code + toast), Copy code (clipboard with a copied-state
  affordance), Stop (disabled this phase).
- **Validation:** join is client-pre-checked for `can_join` but the RPC is authoritative; clipboard write failure
  degrades to a selectable text field rather than losing the code.
- **Loading states:** `ListSkeleton` per card grid; the join button shows a pending state and is disabled while in
  flight (double-click safety is also enforced server-side).
- **Empty states:** Browse — "No campaigns are open right now — check back soon."; My campaigns — "You haven't
  joined a campaign yet — browse and join one to get your 6-digit code."
- **Error states:** `ErrorState` + retry per tab; a failed join shows the specific server code's message
  (`campaign_full` reads "This campaign is full", not "something went wrong").
- **Responsive:** one-column card grid at 390 px; the code chip stays legible and tappable; the copy button has a
  44 px touch target.
- **Accessibility:** tab bar uses roving tabindex; the code badge is `aria-label`ed and the copy action announces
  success to screen readers.

### 10. Admin Side

- **Detail screen:** the drawer's **Participants tab**, reached from the Phase 2 campaign drawer; tab state in the
  URL.
- **Table:** `ClipParticipantsTable` over `DataTable` — creator, code (copyable `ClipCodeBadge`), joined-at,
  status pill, stopped-at, submission count, earned, locked, actions.
- **Filters/search:** status filter and creator/code search through `clipsUrlState.ts`.
- **Actions:** **Rotate code** (PIN + `ConfirmDialog` naming the leak risk; success replaces the chip in place and
  toasts "new code issued — update any videos that still show the old one"), **Remove** (PIN + reason +
  typed-input confirm, with a dialog that states explicitly: "This does not remove or refund any money this
  creator has already earned").
- **Permissions:** `is_admin()` + PIN on both mutations; the RPC re-asserts ownership of the participation.
- **Admin PIN:** required for rotate and remove.
- **Audit events:** `admin.clip.code_rotate` (with the previous code in details) and
  `campaign.remove_participant` (with the reason). Labels render from the existing fallback until Phase 10.
- **States:** `EmptyState` ("No creators have joined this campaign yet"), `ListSkeleton`, `ErrorState`; per-row
  pending states on rotate/remove so one row's action cannot be double-fired.

### 11. Business Logic

- **Join eligibility** is exactly: campaign `published`, within schedule, not at `participant_limit`, and budget
  remaining > 0. Any failure surfaces as `reason_unavailable` on the card *before* the creator clicks, and as the
  specific error code if they click anyway.
- **One participation per creator per campaign, for life.** `unique (campaign_id, creator_id)` — there is no
  rejoin. A stopped or removed creator keeps the row and its history permanently.
- **The code is exactly six numeric digits**, generated server-side, unique within the campaign, and displayed
  uppercase for legibility while compared case-insensitively.
- **The code is the creator's obligation, surfaced honestly:** the UI states that PayPage never edits their
  video, never sees a draft, and that the code must appear in the published description or caption.
- **Rotation does not invalidate history.** Existing clips keep `clip_code_snapshot`, so previously approved work
  is never invalidated and past reviews still compare against the code that was current then.
- **Removal is not a refund mechanism.** It blocks new clips and marks the row; money already earned stands and
  unlocks exactly like anyone else's, at campaign close (since a removed creator cannot self-stop). Abuse is
  handled by the existing audited, PIN-gated `adjustment` tool — never by clipping.
- **Paused campaigns reject joins** but keep existing participations and their codes intact and readable.
- **Ended campaigns** (`now() > ends_at`) stop accepting joins and stay `published`; the card reads "Ended —
  awaiting close". Nothing auto-transitions.

### 12. Financial Logic

No money in this phase, and three financial facts are nevertheless fixed here because participation is where
they are decided:

- **Joining costs the creator nothing and reserves nothing.** A participation is not a commitment to earn and
  not a claim on budget.
- **A creator may not join a campaign that cannot pay.** `budget_remaining <= 0` → `campaign_full`, so the
  platform does not accumulate participants who can never be paid. This is a Phase 7 concern enforced early.
- **`budget_committed` still only moves in Phase 7.** Removing a participant does **not** release committed
  budget, because removal does not remove rewards.
- Earned/locked columns display `₹0.00` through `Amount`; no arithmetic is done on the client.
- No ledger row is written by join, rotate or remove.

### 13. Realtime

None. `clip_campaign_participants` is not in the `supabase_realtime` publication and no creator/admin
subscription is added. Consequences accepted: an admin pause/removal or a code rotation is not pushed to an open
creator tab until refresh. Phase 11 adds `clip_campaign_participants` to the creator hook precisely so this
becomes live.

### 14. Validation

- **Join (server, authoritative):** campaign exists; `published`; `now() >= starts_at`;
  `coalesce(ends_at,'infinity') > now()`; under `participant_limit`; `budget_remaining > 0`; creator role
  `creator`; `is_suspended = false`; no existing participation.
- **Join (client mirror):** Join button disabled with `reason_unavailable` shown inline; pending state on click.
- **Code:** `^[0-9]{6}$` by constraint; 20-attempt collision budget; `code_generation_failed` after exhaustion.
- **Rotate:** PIN valid and unexpired; participation exists and is not already rotating (row lock).
- **Remove:** PIN valid; reason non-blank; typed confirm matches; participation not already `removed_by_admin`
  (`unchanged` otherwise).
- **Drive link** and platform restrictions are campaign-level and already validated in Phase 2; the Browse card
  renders them read-only.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Not a creator / suspended | `not_authorized` | Message names suspension where applicable; no data leaked |
| Campaign not found or invisible | `campaign_not_found` | Card-level message; no list refetch storm |
| Draft / paused / closed / outside schedule | `campaign_not_open` | Join disabled with the matching reason ("Starts on 12 Oct", "This campaign is paused") |
| At participant cap or no budget left | `campaign_full` | Join disabled; card shows "Full" |
| 20 code collisions | `code_generation_failed` | Explicit message; no partial participation row |
| Double join / double click | `unchanged: true` | Existing code returned and displayed; no duplicate row |
| Rotate/remove without valid PIN | `not_authorized` | `AdminPinModal` reopens with attempts remaining |
| Remove with a blank reason | validation | Field error; dialog stays open |
| Read of another creator's participation | RLS → 0 rows | Never reachable from the UI; asserted server-side |
| Browse/mine list failure | transport | `ErrorState` + retry per tab |

### 16. Testing

**Vitest**

- `src/features/clips/lib/clipsUrlState.test.ts` — tab parse/format round-trip, unknown tab → `browse`, invalid
  values dropped.
- `clipMeta.test.ts` — participation status labels/variants, join-reason copy map, platform label map.
- `codeFormat.test.ts` — the display/compare helpers: always 6 digits, case-insensitive comparison, clipboard
  fallback path.
- Component smoke tests — `ClipCodeBadge` renders 6 digits and fires copy; `ClipCampaignCard` shows the disabled
  Join reason; `ClipCampaignCard` placeholder gradient when `banner_url` is null.

**SQL regression** — extend `clipping_regression.sql`:

- *Code issuance group:* a join returns a code matching `^[0-9]{6}$`; two creators in one campaign get different
  codes; a double join returns `unchanged` and inserts no second row; a join against a `draft`/`paused`/`closed`
  campaign raises `campaign_not_open`; a join at `participant_limit` raises `campaign_full`; a join with
  `budget_remaining <= 0` raises `campaign_full`; a suspended creator's join raises `not_authorized`.
- *Participation authorization group:* creator B cannot select creator A's participation or code; `authenticated`
  cannot insert/update/delete a participation directly; a non-admin gets `42501` on rotate and remove.
- *Rotation group:* rotate returns a different code, sets `code_rotated_at`, writes exactly one
  `admin.clip.code_rotate` audit row containing the previous code, and leaves existing `clip_code_snapshot`
  values untouched.
- *Removal group:* remove sets `removed_by_admin`, writes one audit row with the reason, is idempotent, and —
  asserted even though no rewards exist yet — leaves `budget_committed` and any reward rows untouched.
- *RLS group:* anon sees nothing; a suspended creator can read neither campaigns nor participations.

**Playwright** — extend `e2e/clipping.spec.ts`: *creator join* (browse a published campaign → join → code is 6
digits and copyable → appears in My campaigns → Join now unavailable); *admin participants* (open the campaign
drawer → Participants tab shows the creator, code and join date → rotate the code → the new code appears).

### 17. Regression

- The creator dashboard's 9 existing views are untouched; `case 'clips'` is additive and unknown `view` values
  still fall back to `overview`.
- `creatorNavSections` Money group and `creatorMoreNav` still render with the extra item; mobile overflow and
  active-state highlighting unaffected.
- Creator earnings, transactions, balance and withdrawal surfaces unchanged — no money surface is touched.
- Admin surfaces unchanged apart from the additive Participants tab inside the clipping drawer.
- Phase 2's campaign CRUD, PIN conditional-edit behaviour and banner upload unchanged.
- All existing Vitest files pass (note `nav`-derived snapshots, if any, must be updated deliberately rather than
  by blanket regeneration); all existing SQL suites pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] A creator can browse, see every joinable campaign with budget/schedule/platforms, and understand why a
      campaign is not joinable.
- [ ] Joining issues a 6-digit numeric code, unique per campaign, inside 20 attempts.
- [ ] The code is copyable, displayed in My campaigns, and never editable.
- [ ] Double join is idempotent — one row, one code, no second audit or error.
- [ ] A creator cannot read another creator's participation or code; a suspended creator can read nothing.
- [ ] `authenticated` has no direct insert/update/delete on the participation table.
- [ ] The admin Participants tab shows creator, code, join date, status, submission count and zeroed money.
- [ ] Rotate issues a new code, audits the previous one, and does not touch existing snapshots.
- [ ] Remove marks the row, audits the reason, is idempotent, and changes no money.
- [ ] Stop Campaign is visible but disabled with a stated reason (Phase 8).
- [ ] Loading/empty/error states present and distinct on both tabs; 390 px usable.
- [ ] Vitest: url-state + meta + code-format + 3 component tests pass.
- [ ] SQL: code issuance + participation authorization + rotation + removal + RLS groups pass.
- [ ] E2E: creator join + admin participants pass.
- [ ] Regression: full existing suite green; no money surface changed.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ published campaigns browsable with budget, schedule, platforms
✓ join issues unique 6-digit code (^[0-9]{6}$) within 20 attempts
✓ code visible + copyable to its creator and to admins only
✓ no RPC exists to edit a code
✓ creator B cannot read creator A's code; suspended creator reads nothing
✓ no direct DML on clip_campaign_participants for authenticated
✓ admin Participants tab complete with code, join date, status, counts
✓ rotate + remove PIN-gated, audited, idempotent, money-neutral
✓ stop button present but disabled (Phase 8)
✓ clipping_regression.sql code issuance + participation auth + rotation + removal + RLS groups pass
✓ e2e creator join + admin participants pass
✓ no money surface changed; budget_committed still 0
```

### Next Phase Readiness

**Phase 4 can begin because:**

- Creators hold a `participation_id` for a published, in-schedule campaign.
- The campaign's `platforms` array, `min_reward_threshold` and `max_clips_per_creator` are readable by the
  submission function to validate against.
- `clips.clip_code_snapshot` exists and the participation's current code is retrievable server-side, so
  submission can copy it without trusting the client.
- `unique (campaign_id, canonical_url)` is enforced, so dedupe has a hard guarantee.
- The canonicalisation trigger exists, so `canonical_url` is server-derived and cannot be spoofed.
- Admin review does **not** exist yet, so Phase 4 must state plainly in the UI that submissions await review —
  the creator slice is complete on its own and nothing is faked.

---

## 6. PHASE 4 — Creator clip submission & URL/platform validation

### 1. Objective

Complete the creator's contribution path: submit a public video URL against a participation, with the platform,
URL shape, campaign targets, schedule, caps and duplicate rules all validated server-side, and the resulting clip
visible to its creator with status, snapshot code, view count and reward preview. A clip submitted here is real,
auditable data that Phase 5's queue consumes — no mock submissions anywhere.

### 2. Why This Phase Comes Here

**Before:** Phase 3 (participation + code to snapshot).
**After:** Phase 5, whose review queue must show genuine creator submissions. Building the queue first would
mean seeding fake clips, which the plan forbids.

### 3. Dependencies

- **Previous clipping phases:** Phase 1 (`clips` + `clip_reviews` tables, canonicalisation and identity
  triggers), Phase 2 (campaign fields), Phase 3 (participation, code, creator `?view=clips` shell).
- **Existing PayPage systems:** `src/lib/api.ts`, `queryKeys`, `DataTable`-equivalent table styling for the
  creator's own list, `ExpandableRow` patterns from existing creator tables, `Amount`, `StatusPill`,
  `EmptyState`/`ErrorState`/`ListSkeleton`, `FormField`, `Select` from HeroUI, clipboard helper from Phase 3.
- **Required infrastructure:** none new. **No social API, no scraping, no headless browser** — validation is
  structural (pattern matching on the submitted URL), never a network fetch.

### 4. Scope

**Backend / RPC** — three functions plus one pure helper set:

| Function | Volatility | Notes |
| --- | --- | --- |
| `clip_submit_clip(p_participation_id uuid, p_platform text, p_url text, p_note text default null)` | `volatile` | The whole validation chain; returns `{ok, clip_id, status, submitted_at, code_snapshot}` |
| `clip_my_clips(p_campaign_id uuid default null, p_status text default null)` | `stable` | Own clips with review history and reward state |
| `clip_clip_history(p_clip_id uuid)` | `stable` | Own clip + its `clip_reviews` trail — the creator's own read of the verification record |

**Pure SQL/TS helpers** (unit-testable, no I/O): per-platform URL patterns and host matching, canonicalisation
(lowercase scheme + host, strip `www.`, **keep path case**, strip query/fragment, strip trailing slash), and
platform display labels.

**Creator side** — Tab 3 of `?view=clips`:

- **Submit form.** Platform `Select` limited to the campaign's target platforms; URL `Input` with an inline
  pattern hint per platform and a live host check; optional note; disabled while in flight; success returns to
  the clips list with the new row visible.
- **My clips table** (`ClipSubmissionTable`): video thumbnail/link, platform icon, campaign, submitted date,
  code chip, `ClipStatusPill`, `valid_views`, reward amount **or** a greyed `ClipRewardPreview` labelled
  "pending review", lock badge, and an **expandable row** rendering the full `ClipReviewTrail`
  (who, when, action, views before → after, reason, note). Rejected rows show the reason and the admin's note.
- **Empty/pending copy:** "No videos submitted yet — publish a video with your code in the caption, then submit
  the link here." and, for a clip awaiting review, "Your video is in the review queue. We verify every submission
  manually, so this usually takes a little time."

### 5. Out of Scope

- **All admin review** — queue, claim, drawer, checklist, decisions: Phase 5.
- **Valid views** — the creator sees the column but it is `—` until Phase 6: nothing can write it yet.
- **Any money.** `ClipRewardPreview` shows the documented formula's result as a clearly-labelled CALCULATED
  preview; it is never persisted and never shown as earned.
- Approve/reject/defer, `clip_reviews` writes by an admin, audit labels.
- Creator stop campaign — Phase 8.
- URL reachability checks, oEmbed, thumbnail scraping, platform API calls — deliberately never (§17.2 #20).
- Realtime (Phase 11).
- Editing or withdrawing a submitted clip — not in the specification; a clip is immutable after submission except
  by admin decision.

### 6. Database

No schema change. Phase 1 provides `clips`, its constraints, `unique (campaign_id, canonical_url)`, the
`clips_url_guard` canonicalisation trigger, and the identity immutability enforced by `clips_url_guard` (clip
identity columns) together with `clip_code_immutable_guard` (the participation's `clip_code`).

**Server-controlled at insert.** `creator_id` (from `auth.uid()`), `campaign_id` and `participation_id` (derived
from the participation, never accepted separately — this removes a whole class of cross-campaign mismatch),
`clip_code_snapshot` (copied from the participation), `canonical_url` (trigger), `status='pending'`,
`submitted_at`, `url` (as submitted, ≤500).

**Client-supplied and accepted.** Only `p_platform`, `p_url`, `p_note` (≤1000 chars).

**Immutable.** `campaign_id`, `participation_id`, `creator_id`, `clip_code_snapshot`, `canonical_url`,
`url`, `submitted_at` — enforced by `clips_url_guard`. Only `status`, `valid_views`, `reviewer_id`, `reviewed_by`,
`reviewed_at`, `rejection_reason`, `rejection_note`, `lapse_reason`, `note` change afterwards, and each change
only through its owning admin RPC.

### 7. Backend / RPC

**`clip_submit_clip` validation chain, in order — every step raises a specific code:**

1. Inline creator guard (`role='creator'`, `is_suspended = false`) → `not_authorized`.
2. Participation exists and `creator_id = auth.uid()` → `not_participant` (never leak another creator's
   participation id's contents).
3. Participation `status = 'active'` → `not_participant` (a stopped or removed creator cannot submit — §17.1 #2).
4. Campaign is `published` and within `starts_at`/`ends_at` → `campaign_not_open` (this is where Phase 2's pause
   takes effect).
5. `p_platform` ∈ `{instagram, youtube, tiktok}` → `invalid_platform`.
6. Platform ∈ the campaign's `platforms` → `platform_not_in_campaign`.
7. URL matches that platform's pattern (https only, exact host match, no lookalike hosts) → `invalid_url`.
8. `max_clips_per_creator` not exceeded → `clip_limit_reached`.
9. `unique (campaign_id, canonical_url)` → `duplicate_clip`.
10. Insert `pending`; return the row.

**Authorization.** The function derives `campaign_id` and `creator_id` from the locked participation, so a
creator cannot submit against a campaign they did not join, and cannot submit as anybody else.

**Transaction boundary.** One transaction: lock the participation `for update` (serialises the cap check), check,
insert, commit.

**Idempotency.** There is no idempotency key; dedupe is by `canonical_url`, so a double-click returns
`duplicate_clip` rather than creating a second row — the creator sees "you've already submitted this video",
which is the correct message.

**No writes to `clip_reviews`** on submission. The trail begins with the admin's first action, so the creator's
history has exactly one entry per real admin act and never a fabricated submission row.

**Error handling.** All nine codes above plus `not_authorized`; no generic path.

### 8. Security / RLS

- `clips_creator_read`: `creator_id = auth.uid()` **or** `is_admin()`. A creator sees only their own clips and
  cannot enumerate others'.
- `clip_campaigns_brief_read`: a participant can read the campaign brief their clip belongs to, so the history
  stays meaningful after the campaign closes.
- No creator insert policy on `clips` — submission is RPC-only, and `revoke insert, update, delete … from
  authenticated` (Phase 1) makes direct DML impossible.
- **The creator cannot influence any money-bearing or decision-bearing field**: `valid_views`, `reviewer_id`,
  `reviewed_by`, `reviewed_at`, `rejection_*`, `lapse_reason` are not parameters, and the identity trigger
  refuses to change them outside the admin functions.
- **The snapshot cannot be spoofed.** `clip_code_snapshot` is copied server-side from the participation row, so
  the comparison an admin makes in Phase 5 is against a value the creator could not have set.
- **No SSRF / no fetch.** The function never requests the submitted URL, so a malicious URL cannot be used to
  reach internal infrastructure. Validation is pure pattern matching.
- **URL length is capped at 500** and only https is accepted, which bounds what is stored and rendered.
- A suspended creator can neither submit nor read their clips.
- `clip_reviews` read is creator-scoped, so a creator sees the admin's notes about **their** clip and nothing
  else.

### 9. Creator Side

- **Route/view:** Tab 3 of `/dashboard?view=clips` (`&tab=clips`).
- **Components:** submit form (inline in `ClipCampaignsView`), `ClipSubmissionTable`, `ClipReviewTrail`,
  `ClipRewardPreview`, `ClipCodeBadge`, `ClipStatusPill`.
- **Forms/actions:** platform select (only the campaign's targets, with the others absent rather than disabled —
  a disabled option invites confusion), URL input with per-platform hint, optional note, submit with pending
  state and double-click protection.
- **Validation:** client mirrors the server chain for feedback — required URL, https, host matches the selected
  platform, ≤500 chars. The server code is what the user finally sees.
- **Loading states:** table skeleton; per-row pending when expanding; submit button pending.
- **Empty states:** per-campaign and global, in plain language, telling the creator what to do next (publish a
  video with the code, then submit the link).
- **Error states:** each server code mapped to specific copy — `duplicate_clip` names the campaign, `campaign_not_open`
  says the campaign is paused or ended, `clip_limit_reached` names the cap.
- **Responsive:** the table collapses to stacked cards at 390 px; the video link is a full-width tappable target;
  the expandable trail stays readable.
- **Accessibility:** expandable rows use `aria-expanded`/`aria-controls`; the platform select has a visible label;
  status is conveyed by text, not colour alone.

### 10. Admin Side

None in this phase. No admin view, table, drawer or action changes. Submissions are invisible to admins until
Phase 5 opens the queue — accepted deliberately, so that the queue is built against real rows and real edge
cases (odd URLs, duplicate attempts, cap breaches) rather than fixtures.

### 11. Business Logic

- **A clip is submitted against a participation, never against a campaign id chosen by the client.**
- **Platform scope is exactly three**, each with its own accepted patterns: Instagram Reel
  (`instagram.com/reel/…`, `/reels/…`, `/p/…`, `/tv/…`), YouTube Short (`youtu.be/<id>` or
  `youtube.com/shorts/<id>`), TikTok video (`tiktok.com/@<user>/video/<digits>`). A normal YouTube video is
  **not** a Short and is refused.
- **Dedupe is per campaign, not global.** The same video may be submitted to two different campaigns (two
  briefs) but never twice to one campaign. A repost with a different URL is allowed.
- **Canonicalisation is server-side and idempotent**: lowercase scheme/host, strip `www.`, keep the path,
  remove query and fragment, strip a trailing slash. Two links differing only in tracking parameters are the
  same clip.
- **A new clip starts `pending` with no reward and no views.** It cannot become anything else without an admin
  act.
- **Optional caps are enforced:** `max_clips_per_creator` (nullable = unlimited within budget).
- **The code obligation is restated at submit time** so the creator is confirming they actually placed the code
  in the caption.
- **The creator cannot withdraw or edit a submission.** Only an admin decision changes a clip's fate.

### 12. Financial Logic

No money moves, and nothing in this phase can:

- `valid_views` is `null` and there is no RPC that writes it yet (Phase 6).
- No `clip_rewards` row and no `ledger_entries` row is created; `clip_reward` exists as a type only.
- `budget_committed` is untouched by submission — **budget is consumed by approval, not by intent** (§11.1).
- `ClipRewardPreview` computes `round(valid_views / 1000.0 * payout_per_1k_views, 2)` **for display only**, is
  labelled "preview — not yet credited", is greyed, and is never persisted. It must use the same rounding
  discipline as the server (`numeric`, half-up) and is covered by a Vitest test against the §10.2 table so the
  client can never disagree with the server about a paise.
- Because no views can exist, the preview renders its "enter views" empty state rather than a fabricated number.

### 13. Realtime

None. `clips` is not in the `supabase_realtime` publication yet, so a creator's own list does not live-update —
which is harmless here, because the only changes to a creator's clips in this phase are ones they just made.

### 14. Validation

**Server (authoritative), in order:** creator role and not suspended → own active participation → campaign open
(paused/closed/out of schedule refused) → platform in enum → platform in campaign targets → URL pattern for that
platform → clip cap → canonical dedupe.

**URL patterns** (structural only):

| Platform | Accepted |
| --- | --- |
| Instagram Reel | `https://instagram.com/reel/<id>`, `/reels/<id>`, `/p/<id>`, `/tv/<id>` |
| YouTube Short | `https://youtu.be/<id>`, `https://youtube.com/shorts/<id>` |
| TikTok | `https://tiktok.com/@<user>/video/<digits>` |

Rejected: `http://`, non-www lookalikes (`instagram.com.evil.tld`), missing path segments, extra query-only
links, whitespace-only input, >500 chars.

**Client mirror:** required, https, host matches the selected platform, per-platform hint text. Note: the client
mirror is a convenience; the DB/RPC is the authority, and the UI must show the server's message.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Not a creator / suspended / not the owner | `not_authorized` / `not_participant` | Clear message; no cross-creator information leaked |
| Campaign paused, closed, or outside schedule | `campaign_not_open` | "This campaign isn't accepting videos right now" |
| Platform not in the 3 | `invalid_platform` | Field error on the select |
| Valid platform, wrong campaign target | `platform_not_in_campaign` | Names the campaign's allowed platforms |
| URL does not match | `invalid_url` | Field error with the accepted patterns shown |
| Cap reached | `clip_limit_reached` | Names the cap and the count |
| Same video already submitted here | `duplicate_clip` | "You've already submitted this video to this campaign", with a link to the existing clip |
| Clip insert/list failure | transport or constraint | `ErrorState` + retry; form retains input |

### 16. Testing

**Vitest**

- `src/features/clips/lib/platformRules.test.ts` — the accepted/rejected URL corpus: every pattern in §14, plus
  `http://`, lookalike hosts, wrong-platform URLs, trailing slashes, query/fragment stripping, unicode hosts,
  and canonicalisation **idempotence** (canonicalise(canonicalise(x)) == canonicalise(x)).
- `rewardPreview.test.ts` — the preview against the full §10.2 table (100, 999, 1000, 1450, 1999, 2000,
  **12000 → 600.00**, 12001, 25400, 100000) plus cap and threshold application order.
- Component smoke tests — submit form disables invalid hosts, shows the per-platform hint, and blocks
  double-submit; `ClipSubmissionTable` renders the expanded trail; `ClipRewardPreview` renders its
  "not yet credited" label.

**SQL regression** — extend `clipping_regression.sql`:

- *Submission group:* a valid Instagram Reel URL inserts `pending` with the code snapshot copied from the
  participation; each platform's accepted patterns pass; `http://`, a lookalike host and a wrong-platform URL
  raise `invalid_url`/`platform_not_in_campaign`; a duplicate canonical URL raises `duplicate_clip`; the same
  video in a **different** campaign succeeds; exceeding `max_clips_per_creator` raises `clip_limit_reached`;
  submitting on a `stopped` participation raises `not_participant`; submitting to a paused campaign raises
  `campaign_not_open`; `canonical_url` is identical for two links differing only by query string.
- *Snapshot group:* `clip_code_snapshot` equals the participation's code at submit time even if the code is later
  rotated (no rotation function yet in-file order — seed both states directly).
- *RLS group:* creator B cannot select creator A's clips or reviews; `authenticated` cannot insert/update/delete
  a clip directly; anon sees nothing.

**Playwright** — extend `e2e/clipping.spec.ts`: *creator submit* (join → open My clips → submit an Instagram Reel
URL → row appears `pending` with the code chip and a greyed preview → a bad URL shows a field error and no row is
created).

### 17. Regression

- Creator dashboard views, earnings, transactions and withdrawals untouched — no money surface is modified.
- Phase 3's browse/join/code surfaces unchanged; the new tab is additive to the same view.
- Admin surfaces unchanged.
- `src/lib/api.ts` and `queryKeys` extended additively; no existing export's signature changed.
- All existing Vitest files and all 14 existing SQL suites pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] A creator can submit a URL against a participation and see the resulting `pending` clip immediately.
- [ ] Platform, URL pattern, campaign-target, schedule, cap and dedupe rules are all enforced **server-side** and
      each returns its specific error code.
- [ ] `clip_code_snapshot` is copied server-side and proven to survive a code rotation.
- [ ] Canonicalisation is server-derived, strips query/fragment/trailing slash, and is idempotent.
- [ ] The same video is refused twice in one campaign and accepted in two different campaigns.
- [ ] The creator sees status, views column (empty), code chip and a clearly-labelled non-persisted preview, plus
      the full review trail once it exists.
- [ ] `valid_views`, reward and status cannot be influenced by the client in any way.
- [ ] No creator DML path exists on `clips`; creator isolation proven.
- [ ] No network request is ever made to a submitted URL.
- [ ] Vitest: platform-rules corpus + reward-preview table + 3 component tests pass.
- [ ] SQL: submission + snapshot + RLS groups pass.
- [ ] E2E: creator submit passes.
- [ ] Regression: full existing suite green; no money surface changed.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ submit works end to end and creates a real pending clip
✓ platform + URL pattern + campaign-target + schedule + cap + dedupe all enforced server-side
✓ clip_code_snapshot copied server-side, survives rotation
✓ canonicalisation server-derived and idempotent
✓ duplicate refused per campaign, allowed across campaigns
✓ creator cannot write valid_views, reward or status
✓ no creator DML on clips; creator isolation proven
✓ no network call to any submitted URL
✓ preview is labelled, greyed and never persisted
✓ clipping_regression.sql submission + snapshot + RLS groups pass
✓ e2e creator submit passes
✓ no money surface changed; budget_committed still 0
```

### Next Phase Readiness

**Phase 5 can begin because:**

- Real `pending` clips exist, submitted by real creators, with platform, URL, canonical URL and code snapshot.
- `admin_clip_list_clips` / `admin_clip_get_clip` have genuine rows to filter, search and paginate over.
- `clip_reviews` exists with its 7-value action check and its append-only guard, so claim/release/reject/defer
  can write real trail rows.
- `clips.reviewer_id` / `reviewed_by` / `reviewed_at` exist, so the soft claim and the decision record have
  columns to write.
- The rejection-reason enum and the mandatory-note rule have a home in `clip_reviews`/`clips`.
- No money can move and views cannot be set, so Phase 5's decisions are all money-free: reject, defer, claim and
  release only.

---

## 7. PHASE 5 — Admin clip review queue, claim & non-money decisions

### 1. Objective

Give admins the real review surface over real submissions and let them take every decision **except the money
one**: filter/search/sort a paginated queue, open a clip drawer with a verification checklist and checklist
outcome, soft-claim a clip so two admins do not work the same item, release a claim, defer a clip back to the
queue, and reject it with a mandatory reason plus optional note — all PIN-gated and all written to an
append-only `clip_reviews` trail the creator can already read.

### 2. Why This Phase Comes Here

**Before:** Phase 4 (genuine `pending` clips with platform, URL, canonical URL and code snapshot).
**After:** Phase 6, whose set-views action requires an existing, opened, verified clip whose checklist outcome is
already recorded — a view count must not be settable on a clip nobody has actually opened.

Deliberately excluded: `admin_clip_approve_clip`. Approval is where money is created, budget is consumed and the
ledger is written; splitting it means Phase 5 ships a queue in which the most important button does not exist yet,
which is exactly the correct state — the admin can do the verification work, and Phase 6 adds the second half of
the verification, and only then Phase 7 pays.

### 3. Dependencies

- **Previous clipping phases:** Phase 1 (`clips`, `clip_reviews`), Phase 2 (Admin shell, nav, drawer, PIN, audit,
  `clipsUrlState`), Phase 3 (participants, code), Phase 4 (real submissions, creator review trail).
- **Existing PayPage systems:** `src/features/admin/pages/AdminPage.tsx` query-view switch, `adminNavSections`
  **Platform** group + `adminMoreNav`, `getAdminData`/paged read patterns (`admin_query`-style), Admin API
  conventions in `src/features/admin/lib/api.ts`, `src/features/admin/components/Drawer.tsx`, `TabPanel`,
  `DataTable`, `FilterBar`, `SearchInput`, `ListSkeleton`, `EmptyState`, `ErrorState`, `ConfirmDialog`,
  `AdminPinModal`, `public.admin_token_valid(p_pin_token)`, `public.admin_audit(...)`, `ActionMenu`,
  `StatusPill`, `Amount`, `formatDate` from `@/lib/formatDate`.
- **Required infrastructure:** none new.

### 4. Scope

**Backend / RPC** — six functions:

| Function | Volatility | Notes |
| --- | --- | --- |
| `admin_clip_list_clips(p_campaign_id uuid default null, p_status text default null, p_platform text default null, p_checklist_outcome text default null, p_claimed text default null, p_search text default null, p_limit int default null, p_offset int default null)` | `stable` | Counted, filtered, sorted, paginated queue. Sort is server-fixed: `pending` first, then oldest `submitted_at` |
| `admin_clip_get_clip(p_clip_id uuid)` | `stable` | Clip + creator + campaign + participation + full `clip_reviews` trail |
| `admin_clip_claim_clip(p_clip_id uuid, p_pin_token text)` | `volatile` | Soft claim via `clips.reviewer_id`; second claimer gets `already_claimed` |
| `admin_clip_release_clip(p_clip_id uuid, p_pin_token text)` | `volatile` | Clears `reviewer_id`; returns the clip to the queue. Claim and release are **not** audited** (§8.2) |
| `admin_clip_reject_clip(p_clip_id uuid, p_reason text, p_note text default null, p_pin_token text)` | `volatile` | Status → `rejected`, mandatory reason, optional note, trail row, audit |
| `admin_clip_defer_clip(p_clip_id uuid, p_note text, p_pin_token text)` | `volatile` | Status stays `pending`, claim cleared, mandatory note, trail row, audit. **Not a rejection** |

**New admin surface** — the `?view=clips` Clips tab (one of three) plus the `ClipReviewDrawer`:

- **Clips tab.** Summary tiles (Pending / In review / Approved / Rejected totals), `FilterBar` (campaign,
  status, platform, checklist outcome, claimed-by-me/unclaimed/all), `SearchInput` (URL, campaign title,
  creator name), and `ClipReviewQueueTable` over `DataTable` with columns: creator, campaign, platform icon,
  thumbnail link, submitted date, code chip, status pill, checklist outcome pill, valid views, reward, claimed-by,
  and an **Open** action opening `ClipReviewDrawer`.
- **`ClipReviewDrawer`** — the verification surface:
  - Clip header: platform, status pill, submitted-at, claim banner ("Claimed by you" / "Claimed by <name> at
    <time>" / unclaimed), Open video button (new tab, `rel="noopener noreferrer"`), Copy URL.
  - **Code verification block:** the clip's `clip_code_snapshot` next to the participation's **current** code,
    with a "Code matches" / "Code differs" indicator, an explanation that a rotated code does not invalidate
    existing clips, and the audit history available in the drawer.
  - **Checklist block (client-computed, stored per clip):** content/video-quality, and one checkbox per
    campaign platform ("video targets platform X", "no watermark", "correct code in caption", "video publicly
    visible"), each Yes/No/N.A., plus the derived **outcome**: `not_reviewed` (nothing chosen),
    `failed` (any `No`), `passed` (all Yes/N.A.), `partial` (no `No` but at least one unchecked).
  - **Decision actions:** Claim, Release, Defer (mandatory note), Reject (mandatory reason + optional note) —
    Approve is visibly absent here and labelled "Step 2: after views are verified".
  - **Trail:** `ClipAdminReviewTrail` rendering every `clip_reviews` row newest-first.

### 5. Out of Scope

- **Approve** and all money: reward row, `budget_committed`, ledger, lock — Phase 7.
- **Setting valid views** — Phase 6; the drawer shows the column read-only with "not set yet".
- **Creator-facing changes.** A rejected or deferred clip becomes visible to its creator automatically through
  Phase 4's trail; no creator code changes.
- Campaign Close, stop, unlocking — Phase 8.
- Reporting/reconciliation labels for these decisions — Phase 10.
- Realtime queue updates — Phase 11.
- Bulk approve/reject, CSV export, automated video fetching or a link-preview embed. The "Open video" button is a
  plain link; PayPage never loads the creator's video.
- **Automated view counting, AI fraud scoring or platform API checks.**

### 6. Database

No schema change; Phase 1 supplies `clip_reviews`, `clips.reviewer_id`, and `rejection_reason`.

**`clip_reviews` rows written here** use actions `claim`, `release`, `defer`, `reject`. `approved` is Phase 7.
`action text not null check (action in (7 values))` — the check is already in place, so the trail's vocabulary is
fixed before any code exists.

**Soft claim, not a lock.** Claiming sets `clips.reviewer_id = auth.uid()` while `status = 'pending'`. It is a
coordination aid between humans, **not** a concurrency guarantee — a row lock still guards the write (§7), and two
admins can both see "unclaimed" before either saves, in which case the second gets `already_claimed`. A claim is
never a lock row, never a status and never money.

**Immutable.** `clips_url_guard` keeps `creator_id`, `campaign_id`, `participation_id`, `clip_code_snapshot`,
`canonical_url`, `url`, `submitted_at` immutable through all of this phase's writes.

**`clip_reviews` is append-only** — no update or delete path exists, so the trail cannot be rewritten.

**Rejected clip's shape.** `status='rejected'`, `rejection_reason` set, `rejection_note` optional,
`reviewed_by`/`reviewed_at` set, `reviewer_id` cleared, `valid_views` left `null`, and **no** `clip_rewards` row
ever. Deferred clips keep `status='pending'` with a cleared `reviewer_id`.

### 7. Backend / RPC

**`admin_clip_list_clips`** is a single counted, filtered statement returning `{ok, data, count}` — the existing
Admin paged-read shape, so the shared pagination component works unchanged. Filters compose with `and` and are
all parameterised; `p_search` is a trimmed, escaped `ilike` across `clips.url`, `clips.canonical_url`, the
creator's name and the campaign title. `p_claimed` accepts `'me' | 'unclaimed' | 'claimed' | 'all'`; `'all'` is the
default so a newly opened tab is never silently filtered. Sort is fixed server-side:
`status='pending'` first, then `submitted_at` ascending, `id` as tiebreak — deterministic pagination.

**`admin_clip_get_clip`** returns the clip joined to creator name/email, campaign title/platforms/rate,
participation code and `stopped_at`, and the ordered `clip_reviews` trail (oldest first for display).

**`admin_clip_claim_clip`** — `is_admin()`, then `admin_token_valid(p_pin_token)`, then lock the clip `for
update`; `status` must be `pending` (`invalid_status`); `reviewer_id` must be null or the same admin, else
`already_claimed`; set `reviewer_id`, insert a `claim` trail row, return `{ok, claimed: true, claimed_at}`. No
audit row (a claim writes no money and no business state an auditor needs).

**`admin_clip_release_clip`** — lock, `reviewer_id` must be this admin or null; clear it, insert a `release` trail
row. No audit row. Release after rejection is not possible (status guard).

**`admin_clip_reject_clip`** — lock; `status='pending'` or `rejected` (re-rejection is `unchanged`);
`p_reason` ∈ `metadata | content` else `validation_error`; set `status='rejected'`, `rejection_reason`,
`rejection_note`, `reviewed_by=auth.uid()`, `reviewed_at=now()`, `reviewer_id=null`; insert a `reject` trail row
carrying reason and note; `public.admin_audit('admin.clip.reject', ...)` in the same transaction. Return
`{ok, status, rejection_reason}`. **No reward row, no ledger row, no `budget_committed` change** — asserted.

**`admin_clip_defer_clip`** — lock; `status='pending'`; `p_note` non-blank (trimmed length ≥3) else
`validation_error`; insert a `defer` trail row with the note; clear `reviewer_id`. Status stays `pending`.
Audit `admin.clip.defer` with the note. A defer is a legitimate "the video was deleted, ask again", never a soft
rejection, and the trail keeps it distinguishable.

**Transaction boundaries.** One transaction per function, with the row lock inside it. Two admins rejecting the
same clip: both lock, the first writes `rejected`, the second observes `status='rejected'` and returns
`unchanged` — no lost update and no double audit.

**Error handling.** `not_authorized`, `clip_not_found`, `invalid_status`, `already_claimed`, `not_claimed`,
`validation_error`; never a generic failure.

### 8. Security / RLS

- Every function starts with `public.is_admin()`; the four mutations additionally require
  `public.admin_token_valid(p_pin_token)`. A non-admin gets `42501`; a valid admin without a current PIN token gets
  `not_authorized` and the client reopens `AdminPinModal`.
- **The claim is an optimisation, never a permission.** No admin is *blocked* from opening a clip someone else
  claimed — the drawer shows the claim banner and the claim button is unavailable, but read access and the
  decision RPCs do not depend on the claim, so a stalled claim cannot wedge a queue item.
- `admin_clip_get_clip` is admin-or-`clip_campaign_participants_creator_read` scoped for the clip's creator only;
  an admin sees any clip, a creator sees only their own. **A creator can never call the list function.**
- `clip_reviews` insert is admin-only and happens only inside these functions, so no admin (let alone a creator)
  can fabricate trail rows with an arbitrary `admin_id`.
- **`admin_id` in the trail is always `auth.uid()`** — never a parameter — so the audit trail cannot be forged.
- Submitted URLs are rendered as text and as a link with `rel="noopener noreferrer"`; they are never fetched,
  embedded, or passed to an internal service, so no SSRF surface exists.
- `p_note`/`p_reason` are length-capped (500/1000) and rendered as **text only**, never as HTML or markdown —
  an admin note is attacker-adjacent content that the creator will read.
- **Privacy:** the drawer shows the creator's name and email because an admin must be able to contact them about
  a broken video; it does **not** expose the creator's phone, UPI or any KYC field, and the queue's default
  columns are limited to what review requires.

### 9. Creator Side

No UI changes are required. A rejection or deferral becomes visible through the Phase 4 mechanisms:

- the clip's status pill changes to Rejected (on next fetch),
- `ClipReviewTrail` gains a row with the action, the reason in plain language, and the admin's note,
- a rejected clip's preview stays greyed and `—` forever, because no reward can exist.

Copy already shipped in Phase 4 ("we verify every submission manually") is now literally true, and the rejection
reason must be written by the admin so the creator can act on it — a rejection without a usable reason is treated
as a bug in review, not a rejection.

### 10. Admin Side

- **Route/view:** `/admin?view=clips`, the Clips tab. `AdminPage.tsx` gains `case 'clips'`; `adminNavSections`
  **Platform** group gains `{ key: 'clips', label: 'Clips', to: '/admin?view=clips', icon: Video }`, with the
  matching `adminMoreNav` entry.
- **State:** all filters, search, sort and page live in the URL through `clipsUrlState.ts` so a queue view is
  shareable and back-button safe.
- **Table:** `ClipReviewQueueTable` over the shared `DataTable`; column visibility follows the pattern of
  `CreatorReviewQueueTable`, with the video shown as a small thumbnail-less link row (no media loading).
- **Row actions:** `ActionMenu` → Open, Claim, Release, Defer, Reject; Approve absent with the "Step 2" hint.
- **Drawer:** `ClipReviewDrawer` with header, claim banner, code-verification block, checklist, decision bar and
  trail; the checklist outcome is stored per clip and persisted with the first decision in this phase
  (`clips.checklist_*` columns from Phase 1).
- **Admin PIN:** required for claim, release, defer and reject.
- **Audit events:** `admin.clip.defer`, `admin.clip.reject` (details: clip id, campaign id, reason, note).
  Labels render from the existing fallback until Phase 10 adds them to `auditMeta.ts`.
- **States:** `EmptyState` per filter combination ("No pending clips match these filters" ≠ "No clips submitted
  yet"), `ListSkeleton` matching the row height, `ErrorState` with retry, per-row pending on Claim/Release,
  and modal-pending on Defer/Reject.
- **Pagination:** the shared server-pagination component, page size from `adminQueryState` conventions.

### 11. Business Logic

- **The queue is a work list, not a decision engine.** Nothing is auto-approved, auto-rejected or auto-escalated.
- **Claim is soft and human-cooperative** (see §6). It exists to stop two admins verifying the same 40-second
  video, not to enforce correctness.
- **Checklist outcomes are `not_reviewed` / `failed` / `passed` / `partial`** and are derived, never typed by the
  admin. Outcome is a filter dimension so a supervisor can find clips that were never actually checked.
- **Reject vs defer are genuinely different:** *reject* is a final judgement about the video
  (`metadata` — wrong platform/watermark/link; `content` — quality/content rules); *defer* is "this cannot be
  judged yet" and leaves the clip in the queue. A defer never counts as a rejection against the creator and never
  appears as a rejection in reporting.
- **Rejection requires a reason** and always lands in the creator-visible trail. A rejection never deletes the
  clip, never touches views and never touches money.
- **Defer requires a note** so the next admin knows what to wait for.
- **A rejected clip cannot be approved later in this phase**, and even after Phase 7 a rejected clip cannot be
  approved without an explicit admin path — re-submission is the creator's route, and the URL is immutable.
- **No automatic expiry.** Nothing ages a clip out of `pending`; campaigns and their queues are closed by
  admins, not by timers.
- **The reviewer trail is the source of truth for "who decided what, when, and why"**, and it is readable by the
  creator, so decisions must be written for a third party.

### 12. Financial Logic

No money can be created, changed or destroyed in this phase, and this is asserted in SQL:

- **No `clip_rewards` row is written by claim, release, defer or reject.** Only `admin_clip_approve_clip`
  (Phase 7) inserts one.
- **`budget_committed` is unchanged by every function in this phase.** Participation is not a commitment.
- **No `ledger_entries` row exists for any clip decision in this phase**, so `locked_clips` (Phase 8) cannot
  change here.
- Rejection is **money-free in both directions**: no reward to void, no ledger reversal. The later claim that
  "rejection never reverses money" is true from this phase onward.
- The queue displays `valid_views` and reward columns as `—`/greyed "set in step 2"; the `Amount` component is
  used for real values only once Phase 6/7 populate them.
- **No reward preview is computed for admins in this phase** — only the creator's labelled Phase 4 preview exists,
  and an admin-facing number before views are set would invite approval on a guess.

### 13. Realtime

None. `clips` and `clip_reviews` are not in the publication, so a second admin's claim or rejection does not
appear live in an open drawer. Consequence accepted: two admins can begin the same item and one will get
`already_claimed` on save — a visible, correct error rather than a silent conflict. Phase 11 makes claims and
decisions live.

### 14. Validation

**Checklist (per clip, client-computed then stored):** at least one item answered for a decision to be recorded;
`Yes`/`No`/`N.A.` per item; outcome derived as §11.

**Reject:** `p_reason ∈ {metadata, content}`; `p_note` ≤1000; PIN valid; clip `pending` or `rejected`
(`unchanged` otherwise).

**Defer:** `p_note` trimmed length ≥3, ≤1000; PIN valid; clip `pending`.

**Claim/Release:** PIN valid; clip exists; claim requires `pending` + null-or-self `reviewer_id`; release
requires null-or-self `reviewer_id`.

**List filters:** `p_status`/`p_platform`/`p_checklist_outcome` must be valid enum values or null (invalid →
`validation_error`, never a silent empty list); `p_limit` clamped to 1…100; `p_offset` ≥0; `p_search` trimmed to
≤200 chars and escaped.

**Drive link / campaign-target compatibility** is read-only context in this phase: the drawer shows the campaign's
platforms and drive link, and the checklist covers "targets platform X", but the RPC does not re-derive campaign
rules — it stores the admin's observed answers.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Not an admin | `42501` | Route-level error state |
| Admin without valid/expired PIN | `not_authorized` | `AdminPinModal` reopens, attempts remaining |
| Clip not found | `clip_not_found` | Drawer closes with a message; list refetch |
| Claim on a non-pending clip | `invalid_status` | "This clip has already been decided" |
| Clip claimed by another admin | `already_claimed` | Banner updates with the claimer's name and time |
| Release when unclaimed | `not_claimed` | Row actions refresh; nothing changes |
| Reject with a bad/missing reason | `validation_error` | Dialog stays open on the reason field |
| Defer with a blank note | `validation_error` | Note field error |
| Invalid filter enum | `validation_error` | Filter resets to `all` and toasts once |
| List/drawer load failure | transport | `ErrorState` + retry, filters preserved |

### 16. Testing

**Vitest**

- `src/features/clips/lib/clipMeta.test.ts` (extended) — status/checklist-outcome/reason label maps and HeroUI
  variants.
- `checklistOutcome.test.ts` — the derivation table: no answers → `not_reviewed`; any `No` → `failed`;
  all answered, no `No` → `passed`; no `No` with some unanswered → `partial`; `N.A.` does not block `passed`;
  order of precedence between `failed` and `partial`.
- `codeMatch.test.ts` — snapshot vs current-code comparison: identical, different, rotated-then-unchanged, and
  the "rotation does not invalidate history" copy.
- Component smoke tests — `ClipReviewDrawer` renders the "Step 2" hint with no Approve button; a `No` renders
  `failed`; `Claim` is hidden while another admin holds the claim; reject dialog blocks submission without a
  reason.

**SQL regression** — extend `clipping_regression.sql`:

- *Queue group:* filters compose (status + platform + campaign + claimed + search); `p_search` matches URL,
  creator name and campaign title; `p_claimed='me'` and `'unclaimed'` are correct; sort is pending-first then
  `submitted_at` ascending with a stable tiebreak; `p_limit`/`p_offset` paginate with an accurate `count`;
  `p_limit` is clamped; an invalid enum raises `validation_error`.
- *Claim group:* first claim sets `reviewer_id` and writes one `claim` trail row; a second admin's claim raises
  `already_claimed`; re-claiming as the same admin returns `unchanged`; release clears `reviewer_id` and writes a
  `release` row; release when unclaimed raises `not_claimed`; **no `admin_audit_log` row is written by claim or
  release** (asserted with a count).
- *Decision group:* reject sets `status/rejection_reason/rejection_note/reviewed_by/reviewed_at`, clears
  `reviewer_id`, writes a `reject` trail row with reason and note, writes one audit row — and creates **zero**
  `clip_rewards` and **zero** `ledger_entries`, with `budget_committed` unchanged; reject with an invalid reason
  raises `validation_error`; re-rejection returns `unchanged` and writes no second trail/audit row; defer keeps
  `status='pending'`, clears the claim, writes a `defer` row and an audit row, and creates no reward/ledger row;
  defer without a note raises `validation_error`; a decision on a non-pending clip raises `invalid_status`.
- *Authorization group:* creator cannot select from `admin_clip_list_clips` and cannot call any decision function;
  non-admin gets `42501`; admin with a bad PIN token gets `not_authorized`; the trail's `admin_id` always equals
  the caller's uid.
- *Append-only group:* `clip_reviews` rows cannot be updated or deleted by anyone.

**Playwright** — extend `e2e/clipping.spec.ts`: *admin queue* (two seeded clips → filter by status → open the
drawer → claim → the queue shows "claimed by you" → defer with a note → the clip returns to Pending with a trail
row → reject with reason and note); *claim conflict* (admin A claims, admin B opens the same clip and sees the
claim banner with no Claim button).

### 17. Regression

- Admin dashboard views, finance screens, reconciliation and audit screens unchanged apart from the additive
  Clips view; the query-view switch's fallback behaviour is preserved.
- `adminNavSections` / `adminMoreNav` render with the extra Platform item; existing active-state logic unaffected.
- Creator surfaces unchanged — a trail row is data, not a code change.
- Phase 2's campaign drawer and Phase 3's Participants tab unchanged.
- Admin API and `invalidation.ts` extended additively; no existing export changed signature.
- All existing Vitest files and all 14 existing SQL suites pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] The Clips tab shows a counted, filtered, searchable, paginated queue over real submissions with four
      summary tiles.
- [ ] `ClipReviewDrawer` shows the code-snapshot vs current-code comparison with an explicit "rotation does not
      invalidate history" explanation.
- [ ] The checklist stores per-item answers and derives one of four outcomes, filterable as `not_reviewed`.
- [ ] Claim/release are soft, PIN-gated, idempotent-for-self, and produce `already_claimed` / `not_claimed`
      correctly.
- [ ] Reject requires a reason, writes a trail row and one audit row, and creates no reward, no ledger entry and
      no budget movement.
- [ ] Defer keeps the clip `pending`, requires a note, and is distinguishable from rejection everywhere.
- [ ] Approve does not exist in the UI or in any RPC shipped by this phase.
- [ ] A creator can read the resulting trail but can never call an admin function.
- [ ] Notes and reasons are length-capped and rendered as text only.
- [ ] Empty/loading/error states are distinct and per-filter; 390 px usable.
- [ ] Vitest: checklist-derivation + code-match + clip-meta + 4 component tests pass.
- [ ] SQL: queue + claim + decision + authorization + append-only groups pass, including the "no money, no audit
      on claim/release" assertions.
- [ ] E2E: admin queue + claim conflict pass.
- [ ] Regression: full existing suite green.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ queue lists real clips with counts, filters, search and deterministic sort
✓ checklist per-item answers stored; outcome derived not typed
✓ code snapshot vs current code compared and explained
✓ claim/release soft, PIN-gated, idempotent for self
✓ claim and release write NO admin_audit_log row
✓ reject: mandatory reason + trail + one audit + zero reward/ledger/budget movement
✓ defer: status stays pending, mandatory note, distinct from reject
✓ no approve path in UI or SQL yet
✓ trail rows unforgeable (admin_id = auth.uid(), append-only)
✓ creator cannot call admin functions or see others' clips
✓ clipping_regression.sql queue + claim + decision + auth + append-only groups pass
✓ e2e admin queue + claim conflict pass
```

### Next Phase Readiness

**Phase 6 can begin because:**

- Admins have a working queue and drawer, so a clip is genuinely opened and verified before anything about it
  changes.
- Checklist per-item answers and the derived outcome are persisted on `clips`, so a views change can be required to
  happen only on a `passed` clip and can require a note on a `failed` one.
- `valid_views` is still `null` everywhere and still has no writer, so Phase 6 owns its first and only writer.
- No reward row or ledger row can exist, so Phase 6 stays strictly money-free and reversible.
- `admin_audit_log` and the trail are proven working, so Phase 6's `admin.clip.set_views` audit has a pattern to
  follow.

---

## 8. PHASE 6 — Manual valid-view verification

### 1. Objective

Let the admin who has actually watched the video record **what the platform's own analytics screen shows**, and
nothing else: valid views only, always overwritten last-write-wins, never incremented, never verified by PayPage,
always with a mandatory source note and an audit row recording the value before and after. This phase creates no
money at all — it only makes the input that Phase 7 needs trustworthy.

### 2. Why This Phase Comes Here

**Before:** Phase 5 (queue, drawer, claim, verified clip, stored checklist).
**After:** Phase 7, whose reward calculation multiplies `valid_views` by the campaign rate — the calculation must
not be able to run against a number nobody ever deliberately set.

### 3. Dependencies

- **Previous clipping phases:** Phase 1 (`clips.valid_views`), Phase 2 (admin shell), Phase 3 (participants),
  Phase 4 (clips), Phase 5 (queue, drawer, checklist, PIN, audit).
- **Existing PayPage systems:** the Phase 5 drawer and its decision bar, `ConfirmDialog`, `FormField`,
  `AdminPinModal`, `DataTable`, `EmptyState`/`ErrorState`, `Amount`, `public.admin_token_valid`,
  `public.admin_audit(...)`.
- **Required infrastructure:** none new. **No analytics API, no screenshot upload, no scraping** — the admin
  reads the number off the platform's own dashboard and types it, and the note records where they saw it.

### 4. Scope

**Backend / RPC** — one function:

| Function | Volatility | Notes |
| --- | --- | --- |
| `admin_clip_set_views(p_clip_id uuid, p_valid_views int, p_source_note text, p_pin_token text)` | `volatile` | Last-write-wins; mandatory note; audit with before → after |

**Admin side** — a `Set views` action inside `ClipReviewDrawer`, available on `pending` and `approved` clips:

- A numeric input (0 … 100,000,000) with the source-note textarea (required, ≤500), a plain statement of the rule
  ("PayPage cannot read platform analytics. Enter the number shown on the platform's own insights screen."),
  and a `ConfirmDialog` that shows clip, campaign rate, the entered views, and the **resulting reward as a
  calculation preview** labelled "will be credited on approval".
- After a successful save the drawer's views column, reward column and trail refresh in place.
- The queue's `valid_views` and reward columns become real for the first time.

### 5. Out of Scope

- **Approval and any money movement** — Phase 7. The preview is labelled and never persisted.
- Incrementing, averaging, cumulative or append-only view counting. Views are a **current, replaceable
  authoritative figure**, not a running total; an admin correcting a typo overwrites the value.
- View thresholds, caps, or a "views must be increasing" rule.
- Any automated verification, screenshot evidence, or platform integration.
- Campaign Close, stop, unlocking — Phase 8.
- Reporting/reconciliation labels for view edits — Phase 10.
- Realtime — Phase 11.
- Editing `valid_views` after the campaign closes? Allowed — see §11; a closed campaign can still have a corrected
  view count on an already-approved clip, and it still costs no money because the reward row already exists and is
  **not** recomputed (§17.1 #2, §11.4).

### 6. Database

No schema change. `clips.valid_views int null` exists with `check (valid_views >= 0)` and a
`bigint`-safe bound enforced in the RPC.

**Server-controlled.** The writer is `admin_clip_set_views` only; `valid_views` is not a parameter of any creator
function and creators have no DML path.

**Immutable.** Everything the identity trigger protects, plus `submitted_at`, `clip_code_snapshot` and
`canonical_url` — a view edit cannot rewrite history or the video it refers to.

**Money invariant of this phase.** `valid_views` can change while a `clip_rewards` row exists, and the reward row
is **never** recomputed here: `clip_reward` stores `valid_views` as a snapshot of what was approved, exactly like
`autodm_dm_usage.balance_before/after` snapshots a balance. The approved reward is a fact about the approval, not
a live query. Therefore editing views after approval changes **display only**, and the campaign's
`reward_totals`/`views_total` (Phase 10) are recomputed from `clip_rewards`, not from `clips.valid_views`.

### 7. Backend / RPC

**`admin_clip_set_views`, in order:**

1. `public.is_admin()`.
2. `public.admin_token_valid(p_pin_token)` → else `not_authorized`.
3. Lock the clip `for update`; `clip_not_found` if absent.
4. `status in ('pending','approved')` else `invalid_status` (a rejected clip's views are frozen — its history must
   not be editable after the judgement).
5. **Claim is not required** (per §6: a supervisor must be able to correct a figure) but if `reviewer_id` is set to
   *another* admin the function still allows the write and the audit records both admins — an intentional,
   documented relaxation, since `clips_url_guard` permits this column's update path.
6. `p_valid_views` must be a non-negative integer ≤100,000,000; `null` is **not** accepted here (clearing views is
   not a use case — a wrong number is replaced by the right one) → `validation_error`.
7. `trim(p_source_note)` length ≥3 and ≤500 → `validation_error`.
8. If `checklist_outcome <> 'passed'` and `p_valid_views > 0` → `validation_error`, with the message that a
   non-passing clip cannot carry verified views. (Zero views on a failed clip stays possible, which is exactly
   "I watched it and it has no views".)
9. Capture `v_before := valid_views`, then `update … set valid_views = p_valid_views`.
10. `public.admin_audit('admin.clip.set_views', …)` **in the same transaction**, with
    `details = jsonb_build_object('clip_id', …, 'before', v_before, 'after', p_valid_views, 'source_note', trim(p_source_note), 'reviewer_id', reviewer_id)`.
11. Insert a `clip_reviews` trail row with action **`claim`**? **No** — the trail's 7-value vocabulary has no
    "set views" action, so this phase writes **only** the audit row and leaves the trail for decisions. The
    drawer's trail therefore shows decisions, and the audit log shows view edits; the drawer surfaces the audit
    history for view edits inline so an admin can still see them. This is a deliberate consequence of freezing the
    trail vocabulary in Phase 1.
12. Return `{ok, valid_views, previous_valid_views, changed: (v_before is distinct from p_valid_views)}`.

**Last-write-wins.** There is no compare-and-set and no optimistic locking: two admins saving different numbers
means the last write stands, and both writes are in `admin_audit_log` with before/after, so the sequence is
reconstructable. Chosen deliberately because a stale-value guard on a human-typed figure causes more harm than it
prevents.

**`changed: false`** when the value is identical — the audit row is still written (an admin may have re-entered the
same number deliberately) and the response tells the UI to skip the toast.

**Transaction boundary.** One transaction: lock, validate, update, audit.

**Error handling.** `not_authorized`, `clip_not_found`, `invalid_status`, `validation_error`.

### 8. Security / RLS

- `is_admin()` + `admin_token_valid(p_pin_token)` before the lock; a creator calling this gets `42501`.
- `valid_views` is **never** exposed as a writable input to any creator function, and there is no creator DML on
  `clips`, so a creator cannot inflate their own views to inflate their own reward.
- **No numeric input is trusted as "verified".** The mandatory `source_note` plus the audit row is the entire
  evidence model; the function's contract is "an admin asserted this from the platform's analytics screen", and the
  UI says so.
- Bounds are enforced server-side (0…100,000,000), so a fat-fingered `999999999` or a negative number cannot become
  a reward multiplier input.
- The audit `details` includes before and after so tampering is detectable; it is written in the same transaction
  as the update, so it cannot be lost.
- Views are admin-visible data only; no public or creator-writable surface exposes them beyond the creator's own
  clip, where the value is read-only and shown as the platform's figure.
- The figure is **the platform's number, not PayPage's measurement**, and this distinction is stated in the UI, in
  the function's comment, and in the audit action name (`admin.clip.set_views`, not `verify`).

### 9. Creator Side

No code change. A creator's clip now displays real `valid_views` in `ClipSubmissionTable` and a reward **preview**
that recomputes from the real views — still greyed and still labelled "pending approval / not yet credited",
because Phase 7 has not run. The Phase 4 preview component is reused unchanged, which is the proof that the
client's rounding matches the server's (the Vitest table test covers both against the same fixtures).

### 10. Admin Side

- **Location:** the decision bar in `ClipReviewDrawer` (Phase 5), labelled **"Step 2: record verified views"**,
  paired with Phase 7's future "Step 3: approve".
- **Form:** `FormField` numeric input with `inputMode="numeric"`, max 100,000,000; required source note with a
  character counter; both inside `ConfirmDialog`.
- **Preview in the dialog:** `views × rate / 1000 = ₹X.XX` with the label "calculated preview — credited only on
  approval", plus the cap/threshold note if it would apply (§17.1 #7) so the admin sees the real outcome before
  approving in Phase 7.
- **States:** submit pending and disabled; success refreshes the drawer in place and toasts "Verified views
  recorded"; `ErrorState` on failure with the specific message; `unchanged` responses skip the toast.
- **Audit event:** `admin.clip.set_views` rendered from the existing fallback label until Phase 10.
- **Admin PIN:** required.
- **Visibility of view-edit history:** the drawer shows the last few `admin.clip.set_views` audit entries with
  before → after, so an admin can see that a number was corrected.

### 11. Business Logic

- **`valid_views` is the authoritative current figure for that clip, replaced wholesale.** It is never
  incremented and never accumulated; a creator's video getting more views does not change the stored number
  unless an admin re-enters it.
- **An admin may change views on an approved clip** to correct a typo. Because the reward row snapshots
  `valid_views`, the correction does **not** retroactively change money — which is deliberate and must be stated in
  the UI ("the approved reward is not recalculated").
- **Views cannot be set on a rejected clip**; its history is frozen at the judgement.
- **A non-passing checklist cannot carry positive verified views**, which prevents the "I skipped the checklist
  but typed a big number" path.
- **The note is mandatory for every write**, including a correction, because "why does this say 12,400?" must be
  answerable months later.
- **Zero is a legitimate value** — a verified video with no views is a real, recordable fact and is often the
  correct outcome.
- **The upper bound is generous, not tight**: a verified viral short can legitimately exceed a million views, and
  rejecting a genuine number would be worse than accepting an implausible one, because the audit note is where
  judgement lives.
- Nothing about views is automatic. If no admin enters a number, no money is ever paid for that clip — the default
  is "unpaid", never "estimated".

### 12. Financial Logic

**This phase creates no money.** Its whole purpose is to make Phase 7's inputs safe.

- **No `clip_rewards` row, no `ledger_entries` row, no `budget_committed` change** — asserted in SQL for the
  happy path and for the correction path.
- **The reward preview is arithmetic for display only** and must use the same `numeric` half-up rounding as
  §10.2 so a paise can never differ between the admin's dialog and the eventual ledger row.
- **Editing views on an approved clip does not touch money** — the reward row's `valid_views` snapshot and its
  `amount` are immutable. §17.1 #2 applies here.
- **`reward_totals` / `views_total` on the campaign are computed from `clip_rewards`**, never from
  `clips.valid_views`, so a display-only correction cannot silently change a campaign's reported totals.
- The ledger is untouched, so `creator_spendable_balance` (Phase 8) cannot move because of this phase.

### 13. Realtime

None. `clips` is not yet in the publication; a view edit is not pushed to another admin's open queue or drawer.
Phase 11 adds `clips` so queue rows, views and decisions update live.

### 14. Validation

**Server (authoritative):** admin; valid PIN; clip exists; `status in ('pending','approved')`;
`p_valid_views` integer in 0…100,000,000; `source_note` trimmed 3…500; `checklist_outcome = 'passed'` when
`p_valid_views > 0`.

**Client mirror:** required, numeric, min 0, max 100,000,000; note required with a live counter; the dialog
disables confirm until both pass. The server message wins on conflict.

**Preview parity:** the same rounding helper as Phase 4's `ClipRewardPreview`, unit-tested against the §10.2
table, so admin preview, creator preview and the eventual ledger all agree.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Not an admin / bad PIN | `42501` / `not_authorized` | `AdminPinModal` reopens |
| Clip missing | `clip_not_found` | Drawer closes; queue refetch |
| Clip rejected or otherwise not editable | `invalid_status` | "Views can't be edited on a rejected clip" |
| Views negative, >100,000,000, fractional or null | `validation_error` | Field error naming the accepted range |
| Note blank or >500 | `validation_error` | Note field error, dialog stays open |
| Positive views on a non-passing checklist | `validation_error` | "Complete the checklist and pass it before recording verified views" |
| Same value re-entered | `changed: false` | No toast; drawer refreshes silently |
| Network/transport failure | — | `ErrorState` on the dialog; input preserved |

### 16. Testing

**Vitest**

- `validViews.test.ts` — input sanitising (paste `12,400` → `12400`; strip spaces; reject `-1`, `1.5`, `abc`,
  `1e5`, empty), range bounds, and the note-length rule.
- `rewardPreview.test.ts` (extended) — preview with real views including `0`, `999`, `1000`, `12000 → 600.00`,
  and the cap/triggered-threshold variants.
- Component smoke tests — the confirm dialog shows the labelled preview and the "not recalculated on approved
  clips" warning; the submit button is disabled until both fields are valid; a `validation_error` message is
  rendered from the server code.

**SQL regression** — extend `clipping_regression.sql`:

- *Set-views group:* a valid write sets `valid_views`, writes **one** `admin.clip.set_views` audit row whose
  `details->>'before'` is the old value and `->>'after'` the new one, and creates **zero** `clip_rewards` and
  **zero** `ledger_entries` with `budget_committed` unchanged.
- *Bounds group:* `null`, `-1`, `100000001` and a fractional cast all raise `validation_error`; a blank or
  2-character note raises `validation_error`; a 501-character note raises `validation_error`.
- *Guard group:* positive views on `checklist_outcome in ('not_reviewed','failed','partial')` raise
  `validation_error`; `0` views on a `failed` clip succeed; a rejected clip raises `invalid_status`; an approved
  clip accepts a correction and the existing `clip_rewards.valid_views`/`amount` are **unchanged** (seeded
  manually) while `clips.valid_views` differs — proving the snapshot discipline.
- *Audit sequence group:* two successive writes produce two audit rows whose before/after chain reconstructs the
  sequence (1,200 → 12,400 → 9,000).
- *Authorization group:* creator and non-admin both get `42501`; admin without a valid PIN token gets
  `not_authorized`; a cross-campaign clip id is not special-cased (admins may set views on any clip).

**Playwright** — extend `e2e/clipping.spec.ts`: *record views* (open a passed clip → enter 12,000 with a source
note → confirm → views and preview update in the drawer → audit entry visible → no reward row and no creator
balance change anywhere).

### 17. Regression

- Admin finance screens (Transactions, Balances, Creator Detail, Reconciliation) unchanged — this phase adds no
  ledger data at all, so nothing there can move.
- Creator earnings/balance surfaces unchanged; only a read-only column value changes on the creator's own clips.
- Phase 5's queue/drawer/checklist/trail behaviour unchanged; the new action is additive to the same decision bar.
- Phase 2/3/4 surfaces unchanged.
- All existing Vitest files and all 14 existing SQL suites pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] An admin can set valid views on a pending or approved clip with a mandatory note and a PIN.
- [ ] The value is a replacement, never an increment, and 0 is accepted.
- [ ] Every write produces exactly one audit row with before → after and the note.
- [ ] No `clip_rewards` row, no ledger entry and no `budget_committed` change occurs anywhere in this phase.
- [ ] Positive views are refused unless the checklist outcome is `passed`.
- [ ] Rejected clips cannot have their views edited.
- [ ] An approved clip's views can be corrected without recalculating its reward, and the UI says so.
- [ ] Bounds (0…100,000,000) and note length are enforced server-side.
- [ ] The dialog's preview is labelled as a calculation and matches the server's rounding exactly.
- [ ] The admin/creator preview and the eventual ledger agree to the paisa (shared Vitest fixture table).
- [ ] The creator sees real views with a still-greyed, still-uncredited preview.
- [ ] Vitest: validViews + rewardPreview + 3 component tests pass.
- [ ] SQL: set-views + bounds + guard + audit-sequence + authorization groups pass.
- [ ] E2E: record views passes.
- [ ] Regression: full existing suite green.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ admin can set valid_views with mandatory source note + PIN
✓ views are replaced, never incremented; 0 accepted
✓ every write writes one audit row with before -> after + note
✓ zero clip_rewards, zero ledger_entries, zero budget_committed change in this phase
✓ positive views require checklist_outcome = 'passed'
✓ rejected clips reject view edits; approved clips accept corrections with no reward recalculation
✓ bounds 0..100,000,000 and note 3..500 enforced server-side
✓ admin preview, creator preview and server rounding identical (shared test fixtures)
✓ clipping_regression.sql set-views + bounds + guard + audit-sequence + auth groups pass
✓ e2e record views passes
```

### Next Phase Readiness

**Phase 7 can begin because:**

- `clips.valid_views` is a real, admin-set, audited, bounded figure — the only input the reward engine needs.
- The checklist gate means a rewarded clip is always one an admin actually checked.
- `campaigns.payout_per_1k_views`, `min_reward_threshold`, `max_reward_per_clip`, `budget_total`,
  `budget_committed` all exist and are still untouched by any reward, so Phase 7 owns the first and only writer of
  `budget_committed`.
- `clip_rewards` and `ledger_entries.clip_reward` have no rows anywhere, so ledger-idempotency and
  budget-concurrency tests start from a provably clean state.
- `public.current_ledger_balance()` and the existing ledger constraints are available for reuse.

---

## 9. PHASE 7 — Reward engine, budget enforcement, ledger & locked earnings

### 1. Objective

Build the one and only place in the entire codebase where clipping money is created: approve a verified clip and,
in a single serialised transaction, compute the reward from views and rate, apply cap and threshold, consume
campaign budget, create one `clip_rewards` row, write one `ledger_entries` row, snapshot the creator's balance
before and after, set the clip to `approved`, audit it, and leave the creator's money **locked**. Idempotent,
concurrency-safe, and unreachable by any path other than one audited function.

### 2. Why This Phase Comes Here

**Before:** Phase 6 (verified, audited `valid_views` on a passed clip).
**After:** Phase 8, which needs a real `LOCKED` balance to unlock. The unlock model cannot be tested or reasoned
about against a fake locked balance, and Phase 9's withdrawal eligibility is defined as "spendable = ledger
balance − locked", so this phase must produce genuine locked money first.

This is the highest-risk phase in the plan, which is exactly why it is one phase and why nothing that touches
money was allowed to land earlier.

### 3. Dependencies

- **Previous clipping phases:** Phase 1 (`clip_rewards`, `ledger_entries.clip_reward`, campaign budget columns),
  Phase 2 (campaign fields incl. `payout_per_1k_views`, `max_reward_per_clip`, `min_reward_threshold`,
  `budget_total`, `budget_committed`), Phase 4 (clips), Phase 5 (queue/drawer/checklist/audit), Phase 6
  (verified views).
- **Existing PayPage systems — this phase reuses the finance core rather than reinventing it:**
  `ledger_entries` and its constraints/triggers, `public.current_ledger_balance()`,
  `create_withdrawal_reservation`, `BalanceSnapshot` / `adjustment` patterns, `public.admin_audit(...)`,
  `src/features/earnings/**` (`EarningsView`, `TransactionItem`, `clip_reward` label fallback),
  `src/features/admin/finance/pages/TransactionsPage.tsx`, `Amount`, `formatDate`, `public.is_admin()`,
  `admin_token_valid`.
- **Required infrastructure:** none new.

### 4. Scope

**Backend / RPC** — one function:

| Function | Volatility | Notes |
| --- | --- | --- |
| `admin_clip_approve_clip(p_clip_id uuid, p_pin_token text)` | `volatile` | The single money path: budget → reward → ledger → lock → approve → audit |

**Trigger** — `clip_campaigns_apply_reward`: maintains `reward_totals`, `views_total`, `rewarded_clips_count` and
`budget_committed` from `clip_rewards` rows, so the campaign counters can never drift from the reward ledger.
`campaigns.budget_committed` remains **derived**, not hand-maintained.

**Admin side**

- **Approve action** in `ClipReviewDrawer`, labelled **"Step 3: approve & credit"**, with a `ConfirmDialog` that
  shows the final amount (server-computed and returned by a dry-run parameter, not by the client), the resulting
  locked balance, and the line "this credits the creator's earnings as LOCKED until they stop the campaign or
  you close it".
- Queue columns `valid_views` and `reward` become live; the summary tiles gain a "Locked this campaign" figure.
- Admin Transactions page shows `clip_reward` rows (label fallback until Phase 10).
- Admin Creator Detail shows the creator's `locked_clips` total (Phase 8's helper is introduced here as an
  internal part of the balance surface, exposed publicly in Phase 8).

**Creator side**

- `TransactionItem` renders a `clip_reward` transaction: campaign title, views used in the calculation, amount,
  `LOCKED` state.
- The Phase 4 clip row flips to `approved` with a real (still locked) amount and a lock badge; the preview
  becomes the actual amount.
- No spendable-balance change is visible yet — that is Phase 8/9.

### 5. Out of Scope

- **Unlock, Stop Campaign, Campaign Close** — Phase 8. This phase only ever produces `LOCKED`.
- **Withdrawal eligibility** and `creator_spendable_balance` as a public RPC — Phase 9.
- Admin financial reporting/reconciliation screens and their metadata — Phase 10.
- Realtime — Phase 11.
- **Any other way to create a clipping reward.** No batch approve, no auto-approve, no scheduled approval, no
  "approve all passed clips", no CSV import of rewards.
- **Backdating.** `reviewed_at = now()` always; an admin cannot choose a reward date.
- Editing or deleting a `clip_rewards` or ledger row. Corrections go through the existing audited `adjustment`
  tool (§11.6), never through clipping.
- Fee/commission/tax handling, minimum payout, payout batching and any external payout rail.
- Multi-currency; INR only, `numeric(12,2)`.

### 6. Database

No new tables or columns. This phase **writes** Phase 1's schema for the first time.

**`clip_rewards`** — one row per approved clip:

| Column | Value |
| --- | --- |
| `clip_id` | the approved clip (unique — one reward per clip, enforced) |
| `campaign_id`, `creator_id` | derived, never parameters |
| `valid_views` | **snapshot** of `clips.valid_views` at approval time |
| `payout_per_1k_views` | **snapshot** of the campaign rate at approval time |
| `amount` | `numeric(12,2)`, the credited amount |
| `status` | `LOCKED` (this phase can produce no other value) |
| `ledger_entry_id` | the `ledger_entries.id` created in the same transaction |
| `created_at` | `now()` |

The `valid_views` and `payout_per_1k_views` snapshots are what make an approved reward a **fact about that
approval** rather than a live calculation — so a later views correction (Phase 6's rule) or a later rate change
cannot rewrite money.

**`ledger_entries`** — `type = 'clip_reward'`, `direction = 'credit'`, `amount` = the reward, `status` follows
the existing ledger status convention, `creator_id`, `campaign_id`, `clip_id`, `reference_type='clip_reward'`,
`reference_id = clip_rewards.id`, `description` naming the campaign, `created_at = now()`. The unique
`(reference_type, reference_id)` constraint makes a second reward for the same reward row impossible at the
schema level.

**Campaign derived columns** — after insert, the trigger recomputes
`reward_totals = sum(clip_rewards.amount)`, `views_total = sum(clip_rewards.valid_views)`,
`rewarded_clips_count = count(clip_rewards)`, `budget_committed = reward_totals`, from `clip_rewards` **for that
campaign only**. This is why the phase's budget guarantee needs no manual arithmetic and cannot drift.

**Immutable.** `clips_url_guard` keeps the identity columns immutable; a reward row's `amount`, `valid_views`,
`payout_per_1k_views` and `ledger_entry_id` are never updated by any function in this plan (only `status` changes,
in Phase 8).

### 7. Backend / RPC

**`admin_clip_approve_clip(p_clip_id, p_pin_token, p_dry_run boolean default false)` — exact order, one
transaction:**

1. `public.is_admin()` → else `42501`.
2. `public.admin_token_valid(p_pin_token)` → else `not_authorized`.
3. If `p_dry_run` → compute and return the amount **without writing anything** (`{ok, dry_run, valid_views,
   payout_per_1k_views, gross, cap_applied, amount, budget_remaining_before, budget_remaining_after,
   would_succeed, blocked_reason}`). This is how the confirm dialog gets a server-computed figure.
4. Lock the **campaign** row `select … for update` — the campaign is the contended resource, so it is locked
   *first* and every approval of that campaign serialises. This is the single most important line in the phase.
5. Lock the clip `for update`; `clip_not_found` if absent.
6. `status = 'pending'` else `invalid_status` (an approved clip returns `already_approved`; a rejected clip is
   refused permanently).
7. `checklist_outcome = 'passed'` else `invalid_status` — a clip that failed or was never checked cannot be paid.
8. `valid_views is not null` else `invalid_status` — Phase 6's gate, re-asserted here so no future caller can skip
   it.
9. **Calculate** with `numeric` throughout:
   `v_gross := round(p_valid_views::numeric / 1000.0 * v_campaign.payout_per_1k_views, 2)`
   then `v_capped := least(v_gross, coalesce(v_campaign.max_reward_per_clip, v_gross))`
   then the threshold rule: `v_amount := case when v_capped > 0 and v_capped < v_campaign.min_reward_threshold
   then 0 else v_capped end`.
10. **Budget check**: recompute committed from `clip_rewards` for the campaign (or read the trigger-maintained
    `budget_committed` inside the same lock — both are inside the transaction and the lock makes them consistent),
    then `v_remaining := budget_total - budget_committed`, and `if v_amount > v_remaining then raise
    'budget_exceeded'` **and roll the whole thing back**. No partial reward, no over-commitment. This is the
    assertion that two parallel approvals can never exceed the budget: the second one waits for the lock, then
    reads the already-incremented committed figure.
11. **Idempotency**: `if exists (select 1 from clip_rewards where clip_id = p_clip_id)` → return
    `{ok, already_approved: true, clip_rewards_id, amount}` **without writing** — so a double-click, a retry after
    a timeout, and two admins pressing Approve simultaneously produce exactly one reward.
12. Insert `clip_rewards` (`status='LOCKED'`, snapshots).
13. Insert `ledger_entries` (`clip_reward` credit) and capture `v_ledger_id`; update
    `clip_rewards.ledger_entry_id`.
14. Update the clip: `status='approved'`, `reviewed_by`, `reviewed_at=now()`, `reviewer_id=null`.
15. Insert a `clip_reviews` trail row with action **`approved`**.
16. `public.admin_audit('admin.clip.approve', …)` with `details` containing `clip_id`, `campaign_id`,
    `valid_views`, `payout_per_1k_views`, `gross`, `cap_applied`, `amount`, `ledger_entry_id`, `budget_before`,
    `budget_after`.
17. Return `{ok, clip_rewards_id, ledger_entry_id, amount, valid_views, cap_applied, budget_remaining, status:
    'approved', locked: true}`.

**Transaction boundary.** Steps 4–16 are one transaction. The campaign row lock is held for its whole duration,
which is why approval is a short, non-interactive operation and never waits on a human.

**What this phase cannot do.** It cannot unlock, it cannot reject (Phase 5 owns that, and it creates no money),
it cannot move a reward between creators, it cannot be called without a PIN, and it cannot produce an unlocked
balance.

**Error handling.** `not_authorized`, `clip_not_found`, `invalid_status`, `already_approved`,
`budget_exceeded`, and — from the trigger/constraint layer — a unique violation on `clip_rewards.clip_id` or
`ledger_entries(reference_type, reference_id)`, which the function catches and converts to `already_approved`.

### 8. Security / RLS

- `is_admin()` **and** `admin_token_valid(p_pin_token)`. Approval is the single most consequential action in the
  feature, so it is the strictest: PIN-gated, audited, and it records which admin did it.
- **Only one function can create clipping money.** `revoke insert, update … on clip_rewards from authenticated`
  (Phase 1) means no client, no service-role dashboard tool and no other RPC can insert a reward or a ledger row
  for it. This is the single most important security property of the phase.
- **`ledger_entries` remains append-only** and its existing triggers still apply; there is no delete path for a
  `clip_reward` row.
- The creator cannot influence any input: `valid_views`, `payout_per_1k_views`, `budget_*` and `creator_id` are
  all either locked, re-derived, or snapshots. A creator cannot approve their own clip, cannot set a rate and
  cannot name an amount.
- **No amount is ever accepted as a parameter.** `p_dry_run` returns a server-computed figure for display; the
  write path recomputes it and ignores anything the client said.
- **Creator visibility of their own money** comes from the existing RLS on `ledger_entries`/`clip_rewards`
  (`creator_id = auth.uid()`); the creator can read their reward and its snapshots, and change nothing.
- **A campaign's `payout_per_1k_views` change is PIN-gated in Phase 2** and does not alter existing reward
  snapshots — a rate change is prospective only, which is enforced by the snapshot columns rather than by a
  check.
- `p_dry_run` is admin-only too, so the reward calculator is not a public oracle.

### 9. Creator Side

- **`TransactionItem`:** a `clip_reward` row renders as "Campaign reward — <campaign title>", with the amount,
  the date, and a **LOCKED** pill plus the line "Unlocks when you stop the campaign or the campaign closes".
  The `clip_reward` label already falls back to a humanised string, so Phase 10 only improves wording.
- **Clip row:** status `approved`, real amount via `Amount`, a lock badge, and the views used in the calculation
  (`12,000 views × ₹50.00 per 1,000 = ₹600.00`) so the creator can verify the arithmetic.
- **No balance change is shown yet.** The creator's earnings summary, locked total and spendable balance are all
  Phase 8/9; this phase deliberately leaves the creator with a transaction they can see but cannot yet withdraw.
- **Copy is honest about state:** "credited and locked" — never "available", never "in your wallet".
- States: the row's pending state while approving; a failure keeps the clip `pending` and shows the specific
  message (`budget_exceeded` → "This campaign's budget is fully committed. No money was moved.").

### 10. Admin Side

- **Approve action** in the Phase 5 drawer, **Step 3**, `ConfirmDialog` + PIN, showing the server dry-run figure:
  views, rate, gross, cap applied (when it is), final amount, budget before → after, and the LOCKED statement.
- **Queue:** `valid_views` and reward columns live; a `budget_exceeded` failure leaves the row untouched and
  toasts the reason.
- **Summary tiles:** Pending / In review / Approved / Rejected plus "Locked this campaign: ₹X of ₹Y".
- **Admin Transactions page:** `clip_reward` rows appear with creator, campaign, amount and status.
- **Admin Balances page:** the creator's `locked_clips` figure appears next to spendable, computed from
  `clip_rewards` where `status='LOCKED'` — the same expression Phase 8 exposes as a creator helper.
- **Admin Creator Detail page:** locked total and a link to that creator's clipping transactions.
- **Admin PIN:** required.
- **Audit events:** `admin.clip.approve` with the full before/after figures; labels fall back until Phase 10.
- **States:** dialog pending and non-double-firable; `budget_exceeded` and `already_approved` each get distinct,
  specific copy; success refreshes the drawer, the queue row and the tiles.

### 11. Business Logic

- **Approval is the only event that pays.** Views without approval pay nothing; a passed checklist without
  approval pays nothing; the default state of every clip is unpaid.
- **The reward formula, once, server-side only:**
  `amount = round(valid_views / 1000.0 * payout_per_1k_views, 2)` with `numeric` arithmetic (half-up), then
  `cap = min(amount, campaign.max_reward_per_clip)` when the cap is set, then
  `if 0 < amount_after_cap < campaign.min_reward_threshold then amount = 0`.
- **The threshold zeroes small rewards; it never raises them and never pays a partial amount.** A clip below the
  threshold is approved with **₹0.00** and still gets a trail row, an audit row and a status change — the work is
  recorded, the money is not.
- **The cap applies before the threshold**, so a capped amount is compared against the threshold, never the raw
  gross.
- **`max_reward_per_clip` is per clip, not per creator per campaign** — a creator with five approved clips can
  earn five capped rewards.
- **Budget is consumed by approval and only by approval**, in the same transaction that creates the reward. A
  rejected, deferred, pending or removed clip consumes nothing, and joining consumes nothing.
- **Budget is a hard ceiling, not a target.** When `budget_committed + amount > budget_total`, the approval fails
  with `budget_exceeded` and **nothing is written** — no reward, no ledger row, no partial state. An admin who
  wants to pay more must raise the budget (Phase 2, PIN-gated, prospective) or the campaign must allow the
  creator to stop earlier (Phase 8).
- **The campaign lock is the concurrency control**, not an application-level check. Two admins approving two clips
  of the same campaign at the same instant are serialised; the loser either succeeds with a smaller remaining
  budget or fails cleanly with `budget_exceeded`. It is impossible for both to commit more than `budget_total`.
- **Approval is idempotent per clip** — the second attempt returns the existing reward rather than creating a
  second one, and the unique constraints make that a schema-level guarantee, not just a code-level one.
- **A reward is never recalculated.** Not on a views correction, not on a rate change, not on a campaign edit.
  Corrections are the existing `adjustment` tool, with their own audit trail (§11.6).
- **Approved is final for that clip.** There is no "unapprove"; the clip can only move to a locked, creditable,
  auditable state and stay there.

### 12. Financial Logic

This is the phase the whole feature exists for. Every rule below is enforced in the function and asserted in SQL.

- **One reward, one ledger row, one audit row, one trail row — always together or not at all.**
- **Amount type and rounding.** `numeric(12,2)`, half-up, computed in `numeric` — never float. The same rounding
  appears in the dry-run preview, the creator's Phase 4 preview and the admin's dialog, verified against one
  shared Vitest fixture table.
- **Worked examples** (rate ₹50.00/1K, no cap): 0 views → ₹0.00; 999 → ₹49.95; 1,000 → ₹50.00; 1,450 →
  ₹72.50; 1,999 → ₹99.95; 2,000 → ₹100.00; **12,000 → ₹600.00**; 12,001 → ₹600.05; 25,400 → ₹1,270.00;
  100,000 → ₹5,000.00.
- **Cap example.** ₹50.00/1K, cap ₹300.00: 12,000 views → gross ₹600.00 → capped **₹300.00**.
- **Threshold example.** ₹50.00/1K, threshold ₹100.00: 999 views → ₹49.95 → **₹0.00**; 1,450 views → ₹72.50 →
  **₹0.00**; 2,000 views → ₹100.00 → **₹100.00** (equal to the threshold pays).
- **Threshold never applies to a zero raw amount**, so a 0-view clip is ₹0.00 rather than being treated as
  "below threshold".
- **Budget example.** ₹1,000 budget, ₹600 committed, clip worth ₹500 → `budget_exceeded`, nothing written;
  clip worth ₹400 → approved, committed becomes ₹1,000, remaining ₹0.00, and a **subsequent** approval of any
  positive amount fails with `budget_exceeded`.
- **Balance snapshots.** `ledger_entries.balance_before` / `balance_after` are captured via
  `public.current_ledger_balance()` inside the transaction, exactly as the withdrawal and adjustment paths do, so
  the running balance stays reconcilable with `sum(ledger_entries.amount)`.
- **LOCKED means locked.** The creator's ledger balance includes the reward; their *spendable* balance does not.
  `creator_spendable_balance = ledger_balance − locked_clips`, and `locked_clips = sum(clip_rewards.amount) where
  status='LOCKED'` — the definition this phase establishes and Phase 8 changes only by emptying it.
- **No minimum payout, no fee, no tax, no rounding loss account.** The credited amount is the computed amount.
- **No negative amounts, no credits, no reversals from clipping.** Every `ledger_entries` row this phase creates
  is a positive `credit`.
- **`budget_committed` can never exceed `budget_total`**, provable by the lock + check + rollback, and asserted
  in both sequential and parallel SQL tests.

### 13. Realtime

None. `clip_rewards` and `ledger_entries` are not added to the publication in this phase, so a creator's balance
does not live-update after approval and an admin's queue does not refresh. Phase 11 adds `clips` and
`clip_rewards`; the existing `ledger_entries` realtime path is reused rather than duplicated.

### 14. Validation

**Server (authoritative), in order:** admin; valid PIN; campaign exists; clip exists; `status='pending'`;
`checklist_outcome='passed'`; `valid_views is not null` and within 0…100,000,000 (the Phase 6 bound is re-checked
here); rate `> 0`; computed `amount >= 0`; `amount <= budget_remaining`; no existing `clip_rewards` row for the
clip.

**Client mirror:** the dialog shows only server output for the amount; the client may pre-check "clip is pending
and passed" for button enablement but never computes the payable amount as the source of truth.

**Preview parity:** `p_dry_run` is the preview's only data source, so the admin dialog cannot disagree with the
write path by construction.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Not an admin / bad PIN | `42501` / `not_authorized` | `AdminPinModal` reopens |
| Clip missing | `clip_not_found` | Drawer closes; queue refetch |
| Not `pending` | `invalid_status` / `already_approved` | "This clip was already approved — ₹X was credited on <date>" |
| Checklist not passed | `invalid_status` | "Complete and pass the checklist before approving" |
| Views never set | `invalid_status` | "Record verified views before approving" |
| Amount exceeds remaining budget | `budget_exceeded` | "This campaign's budget is fully committed. No money was moved." Clip stays `pending` |
| Double approve / retry after timeout | `already_approved` (with the existing amount) | Idempotent success; no duplicate toast of a different figure |
| Unique violation on `clip_rewards`/`ledger_entries` | converted to `already_approved` | Same as above |
| Dry run requested on an invalid clip | `invalid_status` with `would_succeed=false` | Dialog explains what is missing instead of showing an amount |

### 16. Testing

**Vitest**

- `rewardMath.test.ts` — the full worked-example table from §12 (all ten no-cap cases, the cap case, both
  threshold cases, the threshold-equals case, the zero case), using the same decimal-string inputs the SQL uses.
- `campaignBudget.test.ts` (pure display logic) — remaining-budget and percentage formatting, the over-budget
  state, and `budget_remaining <= 0` → "Full".
- Component smoke tests — the approve dialog renders the server dry-run figures and the LOCKED statement; it
  disables confirm until the PIN succeeds; a `budget_exceeded` response leaves the clip `pending` and shows the
  specific copy; `TransactionItem` renders a `clip_reward` row with the LOCKED pill.

**SQL regression** — extend `clipping_regression.sql`:

- *Reward calculation group:* each §12 example produces the exact `amount`; the cap applies before the threshold;
  a below-threshold positive amount is `0.00` while the clip still becomes `approved` with a trail and audit row;
  `valid_views`, `payout_per_1k_views` and `amount` are stored as **snapshots** and later survive edits to
  `clips.valid_views` and `campaigns.payout_per_1k_views`.
- *Atomicity group:* a successful approval creates exactly **one** `clip_rewards` row, **one** `ledger_entries`
  row with `type='clip_reward'` and `direction='credit'`, **one** `clip_reviews` row with `action='approved'`,
  **one** `admin_audit_log` row, sets `clips.status='approved'`, and leaves `reward_totals`,
  `views_total`, `rewarded_clips_count` and `budget_committed` consistent with `sum(clip_rewards.amount)`.
- *Failure atomicity group:* `budget_exceeded` leaves **zero** new rows in `clip_rewards`, `ledger_entries`,
  `clip_reviews` and `admin_audit_log`, leaves the clip `pending`, and leaves `budget_committed` unchanged.
- *Idempotency group:* approving the same clip twice yields one reward and one ledger row, with the second call
  returning `already_approved` and the **same** amount; the same is asserted when the second call arrives with a
  different PIN-bearing session.
- *Authorization group:* creator, non-admin and admin-without-PIN are each refused; `authenticated` cannot insert
  `clip_rewards` or `ledger_entries` directly; `anon` sees nothing.
- *Guard group:* a non-passed checklist and a `null` `valid_views` both raise `invalid_status`; a rejected clip
  cannot be approved.
- *Balance group:* `ledger_entries.balance_before`/`balance_after` chain correctly across two approvals and equal
  `public.current_ledger_balance()`; `sum(ledger_entries.amount where type='clip_reward')` equals
  `sum(clip_rewards.amount)` for the campaign.
- *Concurrency group (SQL, serialised):* with `budget_total` exactly equal to one reward, two approvals in two
  sessions produce one success and one `budget_exceeded`, and `budget_committed <= budget_total` always holds.
  **The genuine parallel case is proved in Playwright** (§17 note).

**Playwright** — extend `e2e/clipping.spec.ts`:

- *approve happy path:* queue → drawer → record 12,000 views → approve → dialog shows ₹600.00 and LOCKED →
  creator sees a `clip_reward` transaction of ₹600.00 marked LOCKED → admin Transactions page shows the row →
  campaign locked total ₹600 of ₹1,000.
- *budget exhausted:* approve until the budget is committed, then attempt one more → `budget_exceeded` toast,
  clip still `pending`, no ledger row for it, `budget_committed == budget_total`.
- *true parallel approval:* two admin sessions, `Promise.all`-style concurrent approvals of two clips whose
  combined reward equals the remaining budget → **exactly one succeeds**, the other gets `budget_exceeded`, and
  `sum(clip_rewards.amount) <= budget_total` afterwards. This is the test that actually proves the lock, rather
  than a serialised SQL interleave.

### 17. Regression

- **The finance core is the thing most at risk, so it is the thing tested hardest:** all 14 existing SQL suites
  pass unchanged, especially `withdrawals`, `ledger`, `finance_hardening`, `reconciliation` and
  `admin_finance`, plus the existing withdrawal-reservation tests — because this phase writes to
  `ledger_entries` for the first time from a new source.
- Existing `ledger_entries.type` consumers (Admin Transactions, reconciliation finding types, export) tolerate a
  new type value through their existing fallback paths; no existing row changes type.
- Existing creator earnings/withdrawal behaviour unchanged — a new locked balance is additive and cannot make an
  existing spendable balance wrong.
- Admin finance screens gain rows/figures; no existing screen's behaviour or layout changes.
- Phase 2's rate/budget editing is unchanged and demonstrably **prospective only** (proved by the snapshot test).
- Phase 5's reject/defer remain money-free; Phase 6's set-views remains money-free — asserted, not assumed.
- All existing Vitest files pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] One audited, PIN-gated function is the only path that creates clipping money, and direct DML on
      `clip_rewards` is impossible for `authenticated`.
- [ ] Amounts match the full worked-example table exactly, in `numeric(12,2)`, half-up.
- [ ] Cap applies before threshold; threshold zeroes small positive rewards and never raises them; a zero raw
      amount is not treated as below-threshold.
- [ ] A below-threshold approval still records the decision (trail + audit + `approved`) with ₹0.00.
- [ ] Budget is consumed only by approval, in the same transaction, and `budget_committed` never exceeds
      `budget_total`.
- [ ] `budget_exceeded` writes nothing at all — no reward, no ledger row, no trail row, no audit row.
- [ ] Double approval is idempotent and returns the original amount.
- [ ] Snapshots of `valid_views` and `payout_per_1k_views` survive later edits to both.
- [ ] Reward, ledger, trail, audit and campaign counters are all consistent, with `balance_before`/`after`
      chaining and matching `current_ledger_balance()`.
- [ ] The creator sees the reward as LOCKED, with the calculation shown, and no spendable change.
- [ ] Admin dialog, creator preview and ledger row agree to the paisa.
- [ ] Genuine parallel approvals cannot over-commit the budget.
- [ ] Vitest: reward-math table + budget display + 4 component tests pass.
- [ ] SQL: reward-calculation + atomicity + failure-atomicity + idempotency + authorization + guard + balance +
      concurrency groups pass.
- [ ] E2E: approve happy path + budget exhausted + true parallel approval pass.
- [ ] Regression: all 14 existing SQL suites and the full Vitest suite green.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ exactly one audited PIN-gated function creates clipping money
✓ amount = round(views/1000 * rate, 2) in numeric(12,2), half-up; full example table proven
✓ cap before threshold; threshold zeroes small rewards only; zero raw amount unaffected
✓ budget consumed by approval only, in-transaction, budget_committed <= budget_total always
✓ budget_exceeded writes zero rows and leaves the clip pending
✓ double approve is idempotent and returns the original amount
✓ valid_views and rate snapshots survive later edits
✓ reward + ledger + trail + audit + campaign counters consistent; balance chain verified
✓ creator balance grows but stays LOCKED; spendable unchanged
✓ admin dry-run, creator preview and ledger amount identical
✓ true parallel approvals cannot exceed budget
✓ clipping_regression.sql calculation + atomicity + failure + idempotency + auth + guard + balance + concurrency groups pass
✓ e2e approve + budget-exhausted + parallel-approval pass
✓ all 14 existing SQL suites green
```

### Next Phase Readiness

**Phase 8 can begin because:**

- There is real `LOCKED` money: `clip_rewards` rows with `status='LOCKED'` and matching `clip_reward` ledger
  credits, so unlocking has something to unlock and the "unlock writes no ledger row" rule can be tested against
  genuine data.
- `public.current_ledger_balance()` and the ledger constraints are proven working with a new entry type.
- `creator_spendable_balance` can be defined as `ledger_balance − locked_clips` against real numbers, and Phase 9
  can then wire that exact expression into both withdrawal checks.
- `clips.reviewed_at` exists, so stop eligibility and close reporting have timestamps.
- `clip_reviews` has all seven action values in use except none missing — `approved` is now written, so the trail
  vocabulary is complete.

---

## 10. PHASE 8 — Stop Campaign, Campaign Close & the unlock model

### 1. Objective

Give the two genuinely different endings their two genuinely different implementations, and make the unlock model
provably money-safe:

- **Creator Stop Campaign** — the creator ends their own participation early; their locked rewards unlock; the
  campaign keeps running for everyone else; the participation becomes `stopped` and accepts no further clips.
- **Admin Campaign Close** — the admin ends the campaign for everyone; every remaining locked reward unlocks; the
  campaign can no longer accept joins or submissions; totals and a participant summary are reported to the
  creator.
- **Unlock writes no ledger row.** Money moves from locked to spendable purely by changing `clip_rewards.status`;
  the ledger is the historical record of the credit and is never touched again.

### 2. Why This Phase Comes Here

**Before:** Phase 7 (real `LOCKED` rewards and ledger credits).
**After:** Phase 9, whose withdrawal rule subtracts `locked_clips` from the ledger balance — that subtraction is
only meaningful once `locked_clips` can actually reach zero, which requires stop and close.

Splitting stop from close is the point of this phase: they look similar and are not. Stop is a creator action on
one participation with no campaign state change; close is an admin action on the campaign with an all-participants
unlock and an irreversible state change.

### 3. Dependencies

- **Previous clipping phases:** Phase 1 (`clip_rewards.status`, participation `stopped_at`/`stop_reason`,
  `campaigns` status/totals), Phase 2 (campaign status + admin actions), Phase 3 (participation), Phase 4 (clips),
  Phase 5 (review), Phase 6 (views), Phase 7 (rewards).
- **Existing PayPage systems:** `public.current_ledger_balance()`, the ledger status conventions,
  `public.admin_audit(...)`, `admin_token_valid`, creator `DashboardPage`/`src/lib/api.ts`, the Phase 3 My
  campaigns tab, the Phase 2 campaign drawer, `Amount`, `StatusPill`, `ConfirmDialog`.
- **Required infrastructure:** none new.

### 4. Scope

**Backend / RPC** — five functions:

| Function | Volatility | Notes |
| --- | --- | --- |
| `clip_stop_campaign(p_participation_id uuid, p_reason text default null)` | `volatile` | Creator stops their own participation; unlocks **their** rewards only |
| `admin_clip_close_campaign(p_campaign_id uuid, p_pin_token text)` | `volatile` | Closes the campaign; unlocks **every** participant's rewards |
| `creator_clipped_summary()` | `stable` | My campaigns, participation statuses, earned / locked / unlocked totals, counts |
| `creator_clipped_locked_total()` | `stable` | `sum(clip_rewards.amount) where status='LOCKED'` for `auth.uid()` — the withdrawal input |
| `creator_spendable_balance()` | `stable` | `ledger_balance − locked_total`, the exact expression Phase 9 wires into withdrawals |

**Trigger** — `clip_rewards_unlock_on_status_change`: when a reward's `status` moves `LOCKED → UNLOCKED`, records
`unlocked_at = now()`. `unlocked_at` is server-set and not a parameter, so "when did it become available" is
answerable.

**Creator side**

- **Stop Campaign** enabled on the Phase 3 My-campaigns row: `ConfirmDialog` explaining exactly what happens
  ("your ₹X locked from this campaign becomes available to withdraw; you cannot submit more videos to this
  campaign; this cannot be undone"), optional reason, then the row becomes `Stopped` and its locked figure becomes
  unlocked.
- **`creator_clipped_summary` output** rendered as a Clips earnings header: campaigns joined, clips submitted,
  approved, rejected, total earned, **currently locked**, **available to withdraw**, plus a per-campaign list with
  earned/locked/unlocked.
- **Clip rows** for unlocked rewards lose the lock badge and gain an "Available" pill.

**Admin side**

- **Close Campaign** action in the Phase 2 drawer: `ConfirmDialog` listing participants, approved clips, total
  locked about to be unlocked, and the statement that it is final; PIN; then the campaign becomes `closed` with
  `closed_at`, `closed_by`.
- **Campaign detail** shows final `reward_totals`, `views_total`, `rewarded_clips_count`,
  `budget_committed / budget_total`, participant count and stopped-participant count.
- **Participants tab** shows each participation's final state, earned, locked and unlocked amounts.

### 5. Out of Scope

- **Withdrawal requests and the withdrawal eligibility checks** — Phase 9. This phase only *computes*
  `creator_spendable_balance`; it does not change a single withdrawal rule.
- Any payout, bank transfer, UPI, or external rail.
- **Reopening a closed campaign, un-stopping a stopped participation, or resuming a paused campaign after close.**
  These are explicitly irreversible operations.
- Clawback, refund, negative balances, or recovering money from a removed participant — removal already never
  affected money (§Phase 3), and nothing here changes that.
- Extending the campaign `ends_at` to re-open submissions.
- Reporting/reconciliation screens and metadata — Phase 10.
- Realtime — Phase 11.
- **Reclaiming unspent budget.** `budget_total` is a ceiling the creator set; unspent budget simply stays
  unspent. There is no refund to any wallet, because there is no clipping wallet.
- A creator stopping on behalf of a removed participant (they cannot act, so admin close is the only route — and
  that is exactly why close must unlock everyone's money).

### 6. Database

No new tables. `clip_rewards.status` (`LOCKED`/`UNLOCKED`), `clip_rewards.unlocked_at`, and
`clip_campaign_participants.stopped_at` / `stop_reason` are Phase 1 columns written here for the first time.

**The unlock model, stated precisely:**

- A reward's *ledger credit* is created once, in Phase 7, as `LOCKED`. It is **never** edited or deleted.
- Unlocking flips `clip_rewards.status` to `UNLOCKED` and stamps `unlocked_at`.
- `creator_spendable_balance` = `public.current_ledger_balance()` − `sum(clip_rewards.amount where status='LOCKED'
  and creator_id = auth.uid())`.
- Therefore unlocking money requires **no** ledger write: the locked subtraction simply becomes smaller. A second
  unlock attempt on the same reward is impossible because the status is no longer `LOCKED`.

**Campaign close state.** `campaigns.status = 'closed'`, `closed_at = now()`, `closed_by = auth.uid()`. The
existing `check (status in ('draft','published','paused','closed'))` already covers it.

**Irreversibility is enforced by the absence of transitions, not by a flag.** No function anywhere sets a
`clip_rewards` row back to `LOCKED`, sets a participation's `stopped_at` back to null, or moves a campaign out of
`closed`.

**Immutable.** Reward `amount`, `valid_views`, `payout_per_1k_views`, `ledger_entry_id` remain immutable; only
`status` and `unlocked_at` change, and only through this phase's functions.

### 7. Backend / RPC

**`clip_stop_campaign(p_participation_id, p_reason)` — in order:**

1. Inline creator guard (`role='creator'`, `is_suspended = false`) → `not_authorized`. A suspended creator cannot
   stop, which is intentional: the admin must be able to close on their behalf.
2. Lock the participation `for update`; `clip_not_found` if absent.
3. `creator_id = auth.uid()` else `not_authorized` (never reveal another creator's participation).
4. `status = 'active'` else `already_stopped` (idempotent in effect; no second unlock, no second audit).
5. **Campaign must still be open** — `published` (or `paused`). If the campaign is already `closed`, the creator's
   rewards were unlocked by the close, so return `{ok, unchanged: true, already_closed: true}`.
6. Update the participation: `status='stopped'`, `stopped_at=now()`, `stop_reason = nullif(trim(p_reason),'')`,
   capped at 500.
7. `update clip_rewards set status='UNLOCKED', unlocked_at=now() where campaign_id = … and creator_id =
   auth.uid() and status='LOCKED'` — **exactly the creator's own rewards, in this campaign only.**
8. Return `{ok, unlocked_amount, unlocked_count, participation_status:'stopped', spendable_balance}`.

**No audit row.** This is a **creator** action on their own money, and `admin_audit_log` is an admin tool; the
participation's `stopped_at`/`stop_reason` and the rewards' `unlocked_at` are the record. Fabricating an
"admin" audit row for a creator action would corrupt the admin log's meaning.

**`admin_clip_close_campaign(p_campaign_id, p_pin_token)` — in order:**

1. `public.is_admin()`, then `public.admin_token_valid(p_pin_token)`.
2. Lock the campaign `for update`; `campaign_not_found` if absent.
3. `status = 'closed'` → `{ok, unchanged: true}` (idempotent; **no second unlock and no second audit**).
4. `status in ('published','paused')`; a `draft` campaign raises `invalid_status` — closing something that was
   never live is a mistake, and the admin should delete or leave it.
5. `update campaigns set status='closed', closed_at=now(), closed_by=auth.uid()`.
6. Unlock **every** participant's locked rewards for this campaign:
   `update clip_rewards set status='UNLOCKED', unlocked_at=now() where campaign_id = p_campaign_id and
   status='LOCKED'` — one statement, so removed and stopped participants are included automatically and nobody is
   stranded with locked money they cannot release.
7. `public.admin_audit('admin.clip.close_campaign', …)` in the same transaction with `details` =
   `{campaign_id, participants, stopped_participants, approved_clips, rejected_clips, unlocked_amount,
   unlocked_count, reward_totals, views_total, budget_committed, budget_total}`.
8. Return `{ok, status:'closed', participants, unlocked_amount, unlocked_count, reward_totals, views_total,
   budget_committed, budget_total, closed_at}` — the same figures the dialog previewed.

**Transaction boundary.** One transaction each. Close's bulk unlock is a single set-based statement inside it,
so a campaign with hundreds of participants unlocks atomically and quickly — no loop, no partial unlock.

**`creator_clipped_summary()`** — `stable`, `auth.uid()`-scoped: totals
(`campaigns_joined`, `clips_submitted`, `clips_approved`, `clips_rejected`, `earned_total`, `locked_total`,
`unlocked_total`, `spendable_balance`) plus a per-participation array with campaign title/status/rate, clip counts
by status, and earned/locked/unlocked for that campaign. It **derives** `locked_total` from `clip_rewards` rather
than trusting any cached column, so a stale cache can never show the wrong available balance.

**`creator_clipped_locked_total()`** — `sum(amount) where status='LOCKED' and creator_id = auth.uid()`, coalesced
to `0.00`. The single source of truth for the withdrawal subtraction.

**`creator_spendable_balance()`** — `public.current_ledger_balance()` − `creator_clipped_locked_total()`, and it
**returns `{ok, available, ledger_balance, locked_clips}`** so the UI and the withdrawal dialog can show the
breakdown. Never negative by construction in normal operation (a ledger balance always contains the locked
credits), but the expression is written so a negative would surface as `0.00` with an explicit
`available: 0.00` rather than a negative the UI would have to special-case.

**Error handling.** `not_authorized`, `clip_not_found`, `campaign_not_found`, `already_stopped`,
`already_closed`, `invalid_status`.

### 8. Security / RLS

- `clip_stop_campaign` is creator-only and self-scoped: `creator_id = auth.uid()` is checked **after** the lock,
  and a mismatch returns `not_authorized` rather than `not_found`, so no existence information leaks about other
  creators' participations.
- **A creator can only ever unlock their own money.** The unlock statement is filtered on `creator_id =
  auth.uid()` **and** `campaign_id`, so a crafted participation id cannot unlock another creator's rewards, and
  the function cannot be pointed at a campaign the creator has no participation in.
- `admin_clip_close_campaign` requires `is_admin()` **and** a valid PIN, and unlocks only within the one campaign
  it locked.
- **`clip_rewards` update is still revoked from `authenticated`** (Phase 1); unlocking happens only inside these
  functions, so no client can mark a reward `UNLOCKED` and make money withdrawable.
- **`ledger_entries` remains append-only and is not written by this phase at all** — asserted in SQL. This is the
  property that makes "unlock is free" true and auditable: the ledger shows one credit, and the reward's status
  shows when it became available.
- Read paths: `creator_clipped_summary`, `creator_clipped_locked_total` and `creator_spendable_balance` are
  `auth.uid()`-scoped and return no other creator's data; admin reads continue through the admin RPCs.
- **A suspended creator can read their summary** (so they can see what happened to their money) but **cannot stop**
  and cannot withdraw (Phase 9 adds the guard to the withdrawal path) — a suspended creator's locked money is
  released by an admin close or an `adjustment`.
- `p_reason` and close notes are length-capped and rendered as text only.
- No self-close by an admin pretending to be a creator, and no creator close of the whole campaign — the two
  actions are in different functions with different guards.

### 9. Creator Side

- **Stop Campaign** on the My-campaigns row (Phase 3's disabled button becomes live): enabled when
  `status='active'` and the campaign is not closed; `ConfirmDialog` naming the exact locked amount about to
  become available, stating that no more videos can be submitted to this campaign, and stating it cannot be
  undone; optional reason (≤500); pending state; success flips the row to `Stopped` and refreshes the summary.
- **Clips earnings header** (top of `?view=clips`): campaigns joined, clips submitted/approved/rejected, total
  earned, **locked**, **available to withdraw** — the last two rendered with `Amount` and clear labels, the locked
  figure in a muted style with a lock glyph.
- **Per-campaign rows** show earned / locked / unlocked side by side so a stopped campaign visibly moves from
  locked to unlocked.
- **Clip rows** for unlocked rewards show an "Available" pill instead of the lock badge.
- **Copy honesty:** the stop dialog says "available to withdraw" only because Phase 9 wires the withdrawal check
  in the same release train; until then the label reads "unlocked — becomes withdrawable with the balance update".
- **States:** `EmptyState` for a creator with no clipping history ("No campaigns joined yet"), `ErrorState` with
  retry, per-row stop pending, and a clear failure message that the money did **not** move when a stop fails.

### 10. Admin Side

- **Close Campaign** in the Phase 2 drawer, shown for `published`/`paused` campaigns, PIN + `ConfirmDialog`
  listing: participants, stopped participants, approved clips, rejected clips, total locked about to unlock, and
  "this ends the campaign for every creator and cannot be undone".
- **Post-close detail** (same drawer, read-only): final `reward_totals`, `views_total`, `rewarded_clips_count`,
  `budget_committed / budget_total` (including unspent budget, labelled as such), participant count, stopped count,
  `closed_at`/`closed_by`.
- **Participants tab** gains final earned / locked / unlocked per participant, so an admin can confirm that every
  creator's money is unlocked after a close.
- **Closed campaigns are read-only everywhere:** no edit, no rate change, no budget change, no rotate code, no
  remove participant, no approve, no set views — the UI disables the actions and the RPCs raise `invalid_status`.
- **Admin PIN:** required.
- **Audit event:** `admin.clip.close_campaign` with the full summary in `details`; labels fall back until Phase 10.
- **States:** close pending and non-double-firable; success shows the returned summary in a result panel;
  `already_closed` toasts "already closed on <date>" without a second unlock.

### 11. Business Logic

- **Stop is per-participation; close is per-campaign.** One creator stopping does not affect the campaign or any
  other creator's money — the campaign keeps accepting joins and submissions.
- **Stop is irreversible.** A stopped participation accepts no further clips (`not_participant` in Phase 4's
  chain) and cannot be reactivated; the creator's history and rewards remain fully visible.
- **Stop is available while the campaign is `published` or `paused`.** A paused campaign can be stopped from —
  pausing is a campaign-level pause, and a creator who does not want to continue should be able to say so.
- **Close is available for `published` and `paused` campaigns** and requires PIN + explicit confirm because it
  affects every participant's money at once.
- **Closing a `draft` campaign is refused** (`invalid_status`) — it was never live, so there is nothing to close.
- **Close is idempotent.** A second close returns `unchanged` and unlocks nothing further, because step 6 only
  touches rows that are still `LOCKED`.
- **Close unlocks everyone, including removed and stopped participants**, in one statement. Nobody can be left
  holding locked money they have no way to release — which is the whole reason admin close exists alongside
  creator stop.
- **Unspent budget is not refunded, reclaimed or re-allocated.** `budget_total` was a ceiling, not a pot of money
  held on the creator's behalf; `budget_committed` simply stops growing.
- **A campaign past `ends_at` but not closed still holds locked money** — it is not auto-closed and not
  auto-unlocked. Nothing about money happens without an explicit creator stop or admin close.
- **Unlock is idempotent by construction:** only `LOCKED` rows are touched, so a repeated stop/close cannot
  "un-unlock" anything or double-count availability.
- **The creator's total earned never decreases.** Stopping and closing change the locked/unlocked split, not the
  sum — the ledger credit is permanent.

### 12. Financial Logic

**The unlock model's financial invariants — all asserted in SQL:**

- **Unlock writes no `ledger_entries` row.** A stop or a close that unlocks ₹600 across 12 rewards creates **zero**
  ledger rows; the only ledger evidence of that money is the single Phase 7 credit. Asserted with exact row
  counts before and after.
- **No ledger row is ever edited or deleted** by this phase; `sum(ledger_entries.amount)` is unchanged across stop
  and close.
- **Locked → unlocked is a status change only.** `amount` is untouched, so a creator's total earned is invariant
  across stop/close.
- **`creator_spendable_balance = public.current_ledger_balance() − sum(clip_rewards.amount where status='LOCKED')`**,
  and the two withdrawal call sites (Phase 9) must use *this* expression, not a variant.
- **Worked example.** Ledger balance ₹1,240.00 (including ₹600.00 of clipping credits); locked ₹600.00 →
  spendable **₹640.00**. Creator stops the campaign → locked ₹0.00 → spendable **₹1,240.00**, with the ledger
  still showing one ₹600.00 credit and no new row. Admin then closes a second campaign unlocking ₹300.00 →
  spendable **₹1,540.00**.
- **Bulk unlock arithmetic is set-based**, so `sum(unlocked)` from step 6/7 equals the difference between the
  before/after `locked_total` — asserted, not assumed.
- **Removed participants unlock identically.** Removal never voided a reward, so close treats them like everyone
  else; asserted by a removed-participant-with-locked-reward case.
- **No negative balances, no clawback, no reversal entries.** If money must be recovered, it is an `adjustment`,
  which is outside this feature.
- **Balance snapshots are not re-taken on unlock.** `ledger_entries.balance_before/after` belong to the credit;
  unlocking does not create a ledger moment to snapshot.

### 13. Realtime

None. `clip_rewards` is not yet in the publication, so a creator's locked figure does not drop live when they
stop, and an admin's campaign detail does not refresh after a close. Phase 11 adds `clip_rewards` and
`clip_campaign_participants`, which makes both live.

### 14. Validation

**Stop (server):** creator role, not suspended, own participation, `status='active'`, campaign not already closed,
reason ≤500. **Stop (client):** confirm dialog must be acknowledged; button disabled while pending; the locked
amount shown comes from the server, not a client sum.

**Close (server):** admin, valid PIN, campaign exists, `status in ('published','paused')`; `closed` → unchanged;
`draft` → `invalid_status`. **Close (client):** PIN, explicit confirm, and the dialog's figures come from a
pre-close read so the "about to unlock" number is not invented client-side.

**Locked-total parity:** `creator_clipped_locked_total()` must equal
`sum(clip_rewards.amount where status='LOCKED' and creator_id = auth.uid())` computed independently in SQL.

**Spendable parity:** `creator_spendable_balance().available` must equal
`current_ledger_balance() − locked_total` for every seeded state, including a creator with no clipping history
(`locked = 0`, available = full ledger balance).

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Not the owner / not a creator / suspended | `not_authorized` | Message names suspension where applicable |
| Participation or campaign missing | `clip_not_found` / `campaign_not_found` | Row or drawer refreshes; no data leaked |
| Stop on an already-stopped participation | `already_stopped` | Row already shows Stopped; no second toast |
| Stop after the campaign closed | `{ok, unchanged, already_closed}` | "This campaign is already closed — your rewards are unlocked" |
| Close without admin / PIN | `42501` / `not_authorized` | `AdminPinModal` reopens |
| Close a `draft` campaign | `invalid_status` | "This campaign was never published — nothing to close" |
| Close an already-closed campaign | `{ok, unchanged:true}` | "Already closed on <date>" |
| Approve/set-views/rotate/remove after close | `invalid_status` | Actions hidden or disabled on closed campaigns |
| Reason >500 | `validation_error` | Field error; dialog stays open |
| Transport failure during close | — | `ErrorState`; the admin retries and the idempotent close makes a retry safe |

### 16. Testing

**Vitest**

- `clippedSummary.test.ts` — the display formatter for earned/locked/unlocked/available, the "no history" empty
  state, and the stop-dialog copy generator (which must name the locked amount and the irreversibility).
- `clipMeta.test.ts` (extended) — campaign `closed` and participation `stopped` labels/variants, and the "final"
  banner state.
- Component smoke tests — the stop dialog names the exact locked amount and disables confirm until acknowledged;
  the close dialog lists participants and the unlock total; a locked figure renders with the lock affordance and
  an unlocked figure does not.

**SQL regression** — extend `clipping_regression.sql`:

- *Stop group:* stopping sets `status='stopped'`, `stopped_at`, `stop_reason`; unlocks **only** that creator's
  `LOCKED` rewards in that campaign; leaves the other creator's and the other campaign's rewards `LOCKED`;
  creates **zero** `ledger_entries` rows and **zero** `admin_audit_log` rows; leaves `ledger_entries` totals
  identical before and after; `already_stopped` on a second call.
- *Close group:* closing sets `status='closed'`, `closed_at`, `closed_by`; unlocks `LOCKED` rewards across
  **all** participants including a `removed_by_admin` one and an already-`stopped` one; writes exactly one audit
  row containing participants/stopped/approved/rejected counts and the unlocked total; creates zero ledger rows;
  a second close returns `unchanged` with no second unlock and no second audit row; closing a `draft` raises
  `invalid_status`.
- *Post-close immutability group:* approve, set_views, rotate_code, remove_participant and update_campaign all
  raise `invalid_status` on a closed campaign.
- *Balance helper group:* for a seeded matrix of creators (no clipping history / locked only / mixed / fully
  unlocked), `creator_clipped_locked_total()` equals the independent `sum`, and
  `creator_spendable_balance().available` equals `current_ledger_balance() − locked`; the returned breakdown's
  three fields are internally consistent.
- *Idempotency group:* stopping then closing unlocks nothing twice; `sum(clip_rewards.amount)` is unchanged across
  both; no reward's `amount`, `valid_views`, `payout_per_1k_views` or `ledger_entry_id` changed.
- *Authorization group:* creator A cannot stop creator B's participation; `authenticated` cannot update
  `clip_rewards.status` directly; anon sees nothing; a suspended creator's stop is refused while their read
  helpers still work.

**Playwright** — extend `e2e/clipping.spec.ts`: *creator stop* (locked ₹600 → stop → row `Stopped`, locked ₹0.00,
available up by ₹600, ledger unchanged); *admin close with a removed participant* (close → every participant's
locked figure drops to ₹0.00, the drawer shows the final summary, one audit row); *post-close read-only* (approve
and set-views are gone for that campaign).

### 17. Regression

- **The withdrawal path is not touched in this phase**, which is the point — but the two existing withdrawal suites
  are re-run to prove that adding locked rewards did not silently change anyone's *existing* spendable balance in
  the seeded fixtures (creators with no clipping history must have identical available balances before and after
  this phase's functions exist).
- All 14 existing SQL suites pass, including `withdrawals`, `ledger` and `finance_hardening`.
- Admin finance screens unchanged; a creator's ledger balance is unchanged by stop/close, only their locked total
  is — asserted so that no existing balance display can move.
- Creator earnings/withdrawal surfaces unchanged in code; only the new Clips header exists.
- Phase 2's campaign actions unchanged, with closed campaigns now correctly read-only.
- All existing Vitest files pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] A creator can stop their own participation, with a dialog naming the exact amount unlocking.
- [ ] Stop unlocks only that creator's rewards in that campaign, and nothing else changes.
- [ ] Stop writes **no** ledger row and **no** admin audit row.
- [ ] A second stop is a no-op with no double unlock.
- [ ] An admin can close a published or paused campaign with PIN + explicit confirm.
- [ ] Close unlocks every participant's locked rewards in one statement, including removed and stopped ones.
- [ ] Close writes exactly one audit row with the full summary, and zero ledger rows.
- [ ] Close is idempotent; a `draft` campaign cannot be closed.
- [ ] A closed campaign rejects approve, set-views, rotate, remove and edit.
- [ ] `creator_clipped_summary`, `creator_clipped_locked_total` and `creator_spendable_balance` return correct,
      creator-scoped figures, with the breakdown internally consistent.
- [ ] Unspent budget is shown and explicitly not refunded anywhere.
- [ ] The creator UI shows earned / locked / available with honest labels and a clear stopped state.
- [ ] Vitest: summary formatter + extended clip-meta + 3 component tests pass.
- [ ] SQL: stop + close + post-close-immutability + balance-helper + idempotency + authorization groups pass.
- [ ] E2E: creator stop + admin close with removed participant + post-close read-only pass.
- [ ] Regression: all 14 existing SQL suites green; no existing spendable balance changed for creators with no
      clipping history.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ stop is per-participation, irreversible, and unlocks only that creator's rewards
✓ close is per-campaign, PIN + confirm gated, and unlocks every participant including removed/stopped
✓ unlock writes ZERO ledger rows and ZERO audit rows for creator stop
✓ close writes exactly ONE audit row with the full summary and ZERO ledger rows
✓ stop and close are both idempotent - nothing unlocks twice
✓ closed campaigns refuse approve, set_views, rotate, remove and edit
✓ creator_spendable_balance = current_ledger_balance() - locked_clips, proven across a seeded matrix
✓ unspent budget is shown, not refunded
✓ creator UI shows earned / locked / available with honest labels
✓ clipping_regression.sql stop + close + immutability + balance + idempotency + auth groups pass
✓ e2e creator stop + admin close + post-close read-only pass
✓ all 14 existing SQL suites green
```

### Next Phase Readiness

**Phase 9 can begin because:**

- `creator_spendable_balance()` and `creator_clipped_locked_total()` exist as tested, creator-scoped functions, so
  the withdrawal checks can call the *same* expression rather than re-deriving it.
- `locked_clips` can be non-zero and can reach zero, so the `{ok, error, available}` failure shape has a real
  number to report.
- `create_withdrawal_reservation` has two known balance-check call sites, both identified and both reachable in
  tests.
- A creator can observe the difference between earned, locked and available on their own screen, so the withdrawal
  form's new copy is testable end to end.
- No clipping code changes the withdrawal tables, so Phase 9's blast radius is exactly two call sites plus one
  form component.

---

## 11. PHASE 9 — Withdrawal eligibility & creator money surfaces

### 1. Objective

Make unlocked clipping money withdrawable, and make locked money visibly not withdrawable. This is a
**deliberately small phase**: two call sites inside the existing `create_withdrawal_reservation`, one new
`locked_clips` value in the existing `{ok, error, available}` failure shape, and honest copy on the creator's
earnings and withdrawal surfaces. No new withdrawal table, no new withdrawal type, no new rail.

### 2. Why This Phase Comes Here

**Before:** Phase 8 (real locked and unlocked balances).
**After:** Phase 10, whose reporting must show locked versus spendable and reconcile locked totals — the
reporting and reconciliation surfaces only make sense once withdrawals actually respect the lock.

### 3. Dependencies

- **Previous clipping phases:** Phase 7 (rewards, ledger), Phase 8 (`creator_spendable_balance`,
  `creator_clipped_locked_total`, unlock model).
- **Existing PayPage systems:** `supabase/migrations/20260919000005_withdrawals.sql` and
  `create_withdrawal_reservation`, `src/features/withdrawals/**` (`WithdrawalRequestForm` and its hooks),
  `src/features/earnings/components/EarningsView.tsx`, `TransactionItem.tsx`, the creator balance/summary RPCs,
  `Amount`, `StatusPill`, the existing withdrawal balance-check tests.
- **Required infrastructure:** none new.

### 4. Scope

**Backend** — modifications only, no new clipping table or withdrawal type:

| Change | Location | Detail |
| --- | --- | --- |
| Balance check #1 | `create_withdrawal_reservation`, the "insufficient balance" branch | Subtract `locked_clips`; on failure return `{ok:false, error:'insufficient_balance', available: <spendable>}` — note this branch already **lacks** `available`, which this phase fixes |
| Balance check #2 | `create_withdrawal_reservation`, the paise/precision or amount-vs-balance guard | Same subtraction, same `available` in the response |
| New read helper | `creator_locked_clips_balance()` | Returns `{ok, locked_clips, locked_earnings}`; a thin creator-scoped wrapper so the UI does not compute it |

Both call sites use the **same expression** as `creator_spendable_balance()`:
`v_available := public.current_ledger_balance() − creator_spendable_balance().locked_clips`.

**Creator side**

- **`EarningsView`** gains a Clips block: earned total, locked total (with a lock glyph and "Unlocks when you
  stop the campaign or the campaign closes"), and available total — placed beside the existing referral/bonus
  figures so the earnings page explains the whole balance in one place.
- **`WithdrawalRequestForm`** shows "Available to withdraw: ₹X" using the `available` value the server returns
  (not a client-side subtraction), and when the request is refused for insufficient balance with locked money
  present it shows: "₹Y of your balance is locked in clipping campaigns. Stop the campaign or ask the admin to
  close it to make that money available." The locked amount comes from the server's response or the
  `creator_locked_clips_balance()` helper — never from a client guess.
- **Clip rows and the Clips header** label money as "available to withdraw" now that it is true.

**Admin side** — none. No admin screen changes in this phase; a withdrawal blocked by locked money is visible in
existing admin withdrawal review without new UI.

### 5. Out of Scope

- **Any new withdrawal table, type, method, bank detail, or payout rail.** Clipping money enters the *existing*
  ledger and is withdrawn by the *existing* mechanism.
- Instant payout, scheduled payouts, minimum withdrawal amount changes, or fee changes.
- Auto-unlocking at a threshold, time-based release, or a "release after N days" rule — unlocking is only ever
  creator stop or admin close (Phase 8).
- **Withdrawal rejection reasons, admin withdrawal review changes, or KYC** — untouched.
- Allowing a withdrawal that consumes locked money. The lock is a hard floor, never a warning.
- Reporting/reconciliation screens and metadata — Phase 10.
- Realtime — Phase 11.
- Negative or partial withdrawals, and any change to reservation/refund semantics.
- Changing the behaviour of existing referral/bonus balances — the subtraction is additive and scoped to
  `clip_rewards` only.

### 6. Database

**No schema change.** `clip_rewards.status` is already the lock source, so the withdrawal path needs no new
column, no new table and no new flag. This is a direct payoff of the Phase 8 unlock design: the lock is derived,
never stored twice.

**What changes is a function body.** `create_withdrawal_reservation` gains one derived local variable and one
extra term in its two balance comparisons. Its signature, its return shape (now including `available` on the
insufficient-balance branch), its reservation/refund semantics and its existing `withdrawal_*` writes are
unchanged.

**Invariant to protect.** `v_available = public.current_ledger_balance() − sum(clip_rewards.amount where
status='LOCKED' and creator_id = v_creator)`. The subtraction is applied **inside the same transaction and the
same row/creator lock** as the existing balance check, so a concurrent approval (Phase 7) or unlock (Phase 8)
cannot slip between the check and the reservation.

### 7. Backend / RPC

**The two call sites, precisely:**

1. **Primary balance check** (the `insufficient_balance` raise): previously
   `v_amount > public.current_ledger_balance()`. Now
   `v_amount > (public.current_ledger_balance() − v_locked)`. On failure it returns
   `{ok:false, error:'insufficient_balance', available: greatest(0, v_ledger − v_locked)}` — **adding `available`
   to a branch that previously returned no `available`**, so the client has one consistent field to read on every
   failure.
2. **Precision / amount-vs-balance guard** (the guard that exists to reject sub-paise and over-balance amounts):
   the same subtraction is applied so the two branches cannot disagree about what "available" means. Any residual
   paise mismatch between them is impossible, because both read the same `v_locked` computed once at the top of
   the function.

**`creator_locked_clips_balance()`** — `stable`, `auth.uid()`-scoped:
`{ok, locked_clips: coalesce(sum(amount) where status='LOCKED' and creator_id = auth.uid(), 0), locked_earnings:
count of those rewards}`. Read-only, so it cannot be used to move money.

**Where `v_locked` comes from.** A single `select coalesce(sum(amount),0) … where status='LOCKED' and creator_id =
v_creator` at the top of the function, after the existing creator/auth resolution — computed **once** and reused by
both branches, so the two checks are provably consistent with each other.

**Transaction boundary.** Unchanged: the whole reservation, including the new subtraction, is one transaction, and
the creator's ledger/withdrawal rows are locked as they already are. The added cost is one indexed aggregate over
`clip_rewards (creator_id, status)`.

**Idempotency.** Unchanged — the existing reservation idempotency is untouched; a repeat request still returns the
existing reservation.

**Error handling.** `insufficient_balance` now always carries `available`; the new `locked_clips` value never
changes an error code, only the number reported and the client's ability to explain it.

### 8. Security / RLS

- `creator_locked_clips_balance()` is `auth.uid()`-scoped and read-only; a creator can read their own locked total
  and nobody else's, and cannot write anything.
- The subtraction lives **inside `create_withdrawal_reservation`**, in SQL, as `SECURITY DEFINER` — so a client
  cannot ask for a withdrawal with a client-supplied "available" figure. The server's `current_ledger_balance()`
  remains the authority; nothing about eligibility is client-decided.
- **A locked reward can never fund a withdrawal**, not even partially, not even with an admin-approved request: the
  check is a hard `>` comparison against the spendable figure, and `available` is clamped at 0.
- **No new privilege is granted.** `create_withdrawal_reservation`'s grants, its auth checks, its
  admin-approval semantics and its audit behaviour are identical; only the comparison operand changed.
- **A suspended creator is still refused** by the existing guard in `create_withdrawal_reservation` — this phase
  adds nothing that could bypass it, and explicitly does not attempt to.
- The `available` value in the response is a number the creator may see; it is derived from their own ledger and
  reveals nothing about other creators or about the platform's finances.
- **The admin adjustment tool remains the only way to move money outside these flows**, and it is unchanged — so a
  mistaken lock is correctable without touching clipping.

### 9. Creator Side

- **`EarningsView`:** a Clips block with earned / locked / available. Locked is muted with a lock glyph and the
  tooltip-free inline note "Unlocks when you stop the campaign or the admin closes it". Available uses the
  `Amount` component and is the figure that matches the withdrawal form.
- **`WithdrawalRequestForm`:** the available figure is rendered from the **server's** value; when locked money
  exists, a muted informational line sits above the amount input: "₹600.00 is locked in clipping campaigns and
  cannot be withdrawn yet." When a submission fails with `insufficient_balance` and `locked_clips > 0`, the error
  is the specific sentence from §4 rather than the generic "insufficient balance".
- **Clips header/rows** relabel unlocked money as "available to withdraw", which is now literally true.
- **Copy honesty:** the earnings page states the lock is released by the creator's own Stop Campaign action or by
  an admin closing the campaign — it never implies an automatic release.
- **States:** the locked block is hidden entirely when `locked_clips = 0` (no empty "you have nothing locked"
  row); `ErrorState` on helper failure degrades to the earnings page's existing behaviour rather than breaking
  it; the withdrawal form's existing pending/error handling is unchanged.

### 10. Admin Side

No changes. Existing admin withdrawal review sees a normal pending request; a request that could not be created
because of locked money never reaches the admin at all, which is the correct outcome. No admin screen gains or
loses a field, so admin finance regression risk in this phase is limited to the SQL function body.

### 11. Business Logic

- **Locked money is withdrawable-in-principle but not withdrawable-now**, and the distinction is communicated
  rather than hidden: the creator sees the amount, sees why, and sees the two actions that release it.
- **Eligibility is `amount ≤ ledger_balance − locked_clips`**, evaluated server-side, always.
- **The lock is a floor on availability, never a penalty.** It does not block unrelated balances: a creator with
  ₹1,000 available and ₹600 locked can withdraw up to ₹1,000.
- **`available` is returned on every insufficient-balance failure**, so the client has a single field to render
  and never has to recompute the subtraction (which is how client/server drift is avoided).
- **No minimum, fee, or threshold is introduced** by clipping; the existing withdrawal rules apply unchanged to
  the spendable figure.
- **There is no partial-unlock path.** Money is either locked or not, per reward; a creator cannot withdraw 80% of
  a locked reward.
- **Withdrawal failure is not an error state the creator caused**: the copy explains the lock rather than implying
  a mistake, because from the creator's side "insufficient balance" with locked money would otherwise be
  inexplicable.

### 12. Financial Logic

- **One expression, three call sites.** `creator_spendable_balance()`, `create_withdrawal_reservation`'s primary
  check, and its precision guard all use `current_ledger_balance() − locked_clips`. A divergence between them
  would be a real bug, so the SQL tests assert equality across all three.
- **Worked examples** (existing fixtures, `ledger_balance` includes clipping credits):
  - Ledger ₹1,240.00, locked ₹600.00 → available **₹640.00**. Withdrawing ₹640.00 succeeds; ₹640.01 fails with
    `{ok:false, error:'insufficient_balance', available: 640.00}`.
  - Ledger ₹1,240.00, locked ₹0.00 → available **₹1,240.00** (unchanged from pre-clipping behaviour).
  - Ledger ₹500.00, locked ₹600.00 → available `greatest(0, -100.00)` = **₹0.00**; every positive request fails.
    (This state should not occur in normal operation because the ledger contains the locked credits, but the
    clamp makes it safe rather than negative.)
- **No ledger row is written by a blocked withdrawal**, and no reservation row is created — the failure happens
  before any write.
- **The existing reservation/refund semantics are untouched**: a successful reservation still moves money through
  the existing path, and a failed one still writes nothing.
- **`balance_before`/`balance_after` chains are unaffected**, since this phase adds no ledger entries.
- **Withdrawal amounts remain `numeric(12,2)` and paise-exact**, and the precision guard's behaviour is asserted
  unchanged.
- **No fee, tax or conversion is applied to clipping money**; it is ordinary ledger credit.

### 13. Realtime

None. The locked total and available balance refresh on refetch/invalidation, not live. Phase 11 adds
`clip_rewards` to the creator realtime registry, so a stop or close updates the earnings block without a refresh —
which is the last piece needed for the creator's money story to feel complete.

### 14. Validation

**Server (authoritative), inside `create_withdrawal_reservation`:**

- `v_locked = coalesce(sum(clip_rewards.amount where status='LOCKED' and creator_id = v_creator), 0)`.
- `v_ledger = public.current_ledger_balance()`.
- `v_available = greatest(0, v_ledger − v_locked)`.
- Both balance comparisons use `v_available`; the failure response carries `available = v_available`.
- `creator_locked_clips_balance()` validates nothing because it takes no parameters beyond the caller's identity.

**Client mirror:** the form displays the server's `available`; it may pre-disable a submit whose local total
exceeds the displayed available figure, but the server's answer is final and its message wins.

**Parity assertion:** for every seeded creator state, `creator_spendable_balance().available` =
`create_withdrawal_reservation`'s internal `v_available` = `creator_locked_clips_balance()`'s complement against
`current_ledger_balance()`.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Request exceeds spendable balance | `insufficient_balance` **with `available`** | Specific message naming the locked amount when `locked_clips > 0`; otherwise the existing generic message |
| Request exceeds the ledger but not the spendable figure (locked) | `insufficient_balance` with `available` = spendable | "₹X of your balance is locked in clipping campaigns…" |
| Locked exceeds ledger (should not occur) | `insufficient_balance` with `available: 0.00` | "No funds are currently available to withdraw" |
| Existing failures (unverified KYC, below minimum, pending request, suspended) | unchanged codes | Unchanged behaviour and copy — this phase adds no new rejection reasons |
| `creator_locked_clips_balance()` failure | transport | Earnings page falls back to hiding the Clips block; withdrawal form unaffected |

### 16. Testing

**Vitest**

- `lockedMoneyCopy.test.ts` — the copy generator for the earnings locked block and the withdrawal-form lock line,
  including the "₹0.00 locked → hide the block" rule and the `insufficient_balance` + locked variant.
- Component smoke tests — `WithdrawalRequestForm` renders the locked line only when `locked_clips > 0` and shows
  the server's `available` verbatim; `EarningsView`'s Clips block shows earned/locked/available and hides at zero.

**SQL regression** — extend `clipping_regression.sql`:

- *Withdrawal integration group:* with locked ₹600.00, a request of exactly the spendable figure **succeeds** and
  one paisa more **fails** with `{ok:false, error:'insufficient_balance', available: <spendable>}`; the failure
  creates **zero** `withdrawal_requests` and **zero** `ledger_entries` rows.
- *Parity group:* for a seeded matrix, `creator_spendable_balance().available` equals the value returned inside
  `create_withdrawal_reservation`, equals `current_ledger_balance() − creator_locked_clips_balance().locked_clips`,
  and the two branches of the function report the same `available`.
- *Non-regression group:* for a creator with **no** clipping history, the withdrawal success/failure boundary is
  byte-identical to the pre-clipping expectation (`amount = balance` succeeds, `balance + 0.01` fails) — this is
  the test that proves the feature did not change existing withdrawals.
- *Locked ≥ ledger group:* seeded pathological state clamps `available` to `0.00` and never returns a negative.
- *Unlocked group:* after a stop (Phase 8's function), the same previously-blocked amount now succeeds — proving
  the lock, not the ledger, was the blocker.
- *Authorization group:* a creator cannot read another creator's `locked_clips`; `creator_locked_clips_balance()`
  ignores any caller-supplied identity (it has no such parameter).

**Playwright** — extend `e2e/clipping.spec.ts`: *withdrawal blocked by lock* (creator with ₹600 locked requests
₹640.01 → specific message naming the locked amount; requests ₹640.00 → succeeds); *after unlock*
(creator stops the campaign → same request now succeeds with no code change elsewhere); *earnings block* (locked
figure visible, hidden at zero).

### 17. Regression

- **All 14 existing SQL suites pass, with `withdrawals.sql` in particular re-verified against creators with no
  clipping history** — the non-regression group above is the formal version of this.
- The existing creator withdrawal form, admin withdrawal review, withdrawal settings and KYC rules are untouched
  in behaviour; only the available figure's derivation and one message changed.
- Existing earnings figures (referral, bonuses) render unchanged, with the Clips block additive.
- Admin surfaces entirely unchanged in this phase.
- Phases 7 and 8's money invariants still hold after this phase, since it writes no ledger rows.
- All existing Vitest files pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] Both balance-check call sites in `create_withdrawal_reservation` subtract `locked_clips` from the same
      `v_locked` computed once.
- [ ] The insufficient-balance branch returns `available`, which it previously omitted.
- [ ] `creator_spendable_balance()`, both function branches and `creator_locked_clips_balance()` agree exactly
      across a seeded matrix.
- [ ] A request of exactly the spendable figure succeeds; one paisa more fails with zero rows written.
- [ ] A creator with no clipping history has byte-identical withdrawal behaviour to before.
- [ ] Locked money can never fund a withdrawal, even partially.
- [ ] No new withdrawal table, type, method, rail, fee or minimum was introduced.
- [ ] The withdrawal form names the locked amount and the two ways to release it, using server values only.
- [ ] Earnings shows earned / locked / available, with the locked block hidden at zero.
- [ ] Vitest: locked-money copy + 2 component tests pass.
- [ ] SQL: withdrawal-integration + parity + non-regression + locked≥ledger + unlocked + authorization groups pass.
- [ ] E2E: withdrawal blocked by lock + after unlock + earnings block pass.
- [ ] Regression: all 14 existing SQL suites green, withdrawals included.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ both balance checks subtract locked_clips from one v_locked
✓ insufficient_balance now returns available
✓ spendable_balance, both branches and locked_clips helper agree on every seeded state
✓ exact spendable succeeds; one paisa more fails with zero rows written
✓ creators with no clipping history behave identically to pre-clipping
✓ locked money can never fund a withdrawal
✓ no new withdrawal table, type, rail, fee or minimum
✓ withdrawal form explains the lock using server values only
✓ earnings shows earned / locked / available, hidden at zero locked
✓ clipping_regression.sql withdrawal + parity + non-regression + locked>=ledger + unlocked + auth groups pass
✓ e2e withdrawal-blocked + after-unlock + earnings block pass
✓ all 14 existing SQL suites green
```

### Next Phase Readiness

**Phase 10 can begin because:**

- Every money figure the reports need exists and is defined by a tested function: earned, locked, unlocked,
  available, campaign totals, budget committed vs total.
- `clip_rewards.status` and `unlocked_at` give reconciliation a real expected-state source rather than a
  notional one.
- The admin audit rows for approve, set_views and close carry before/after details, so reconciliation can point at
  concrete evidence.
- The four `reconciliationMeta.ts` fallback labels and the `auditMeta.ts` fallbacks are the only known gaps, and
  both files are small, additive changes.

---

## 12. PHASE 10 — Admin financial monitoring, reporting & reconciliation

### 1. Objective

Make the feature legible to the business: campaign financial reporting that answers "what did this campaign cost
and who got paid", creator-level and platform-level views that reuse the existing monitoring pages instead of
duplicating them, four new reconciliation findings that catch the failure modes this feature can actually produce,
and human labels for the new audit actions so the audit log stops showing raw snake_case.

### 2. Why This Phase Comes Here

**Before:** Phase 9 (all money figures defined and withdrawal-respecting).
**After:** Phase 11, whose realtime additions should push the same figures this phase finalises, rather than
pushing half-named ones.

### 3. Dependencies

- **Previous clipping phases:** all of 1–9, for the data being reported on.
- **Existing PayPage systems:** `src/features/admin/reconciliation/lib/reconciliationMeta.ts` (fallback labels),
  `src/features/admin/audit/lib/auditMeta.ts`, `src/features/admin/finance/pages/BalancesPage.tsx`,
  `TransactionsPage.tsx`, `ReconciliationPage.tsx`, `src/features/admin/creators/pages/CreatorDetailPage.tsx`,
  `src/features/admin/campaigns/**` (the Phase 2 drawer and list), the existing paged-read RPC pattern,
  `public.admin_audit`, `Amount`, `formatDate`, `DataTable`, `FilterBar`, `ChartWidget`/existing chart components.
- **Required infrastructure:** none new.

### 4. Scope

**Metadata only** (two small additive edits):

| File | Change |
| --- | --- |
| `src/features/admin/audit/lib/auditMeta.ts` | Add labels/helpers for `admin.clip.approve`, `admin.clip.reject`, `admin.clip.defer`, `admin.clip.set_views`, `admin.clip.code_rotate`, `admin.clip.close_campaign` |
| `src/features/admin/reconciliation/lib/reconciliationMeta.ts` | Add the four new finding types (below) and any missing audit-action reference |

**Reconciliation findings** — four new types, each mapping to one concrete failure mode of this feature:

| Finding type | Detects |
| --- | --- |
| `clipping.reward_without_ledger` | A `clip_rewards` row whose `ledger_entry_id` is null or points at a missing/non-`clip_reward` ledger row |
| `clipping.over_budget` | A campaign where `sum(clip_rewards.amount) > budget_total` |
| `clipping.creator_ledger_mismatch` | A creator whose `sum(clip_reward credits) ≠ sum(clip_rewards.amount)` for them |
| `clipping.locked_after_close` | A campaign `closed` at/over an hour ago that still has `LOCKED` rewards (a real operational alarm: money is stuck) |

**Campaign reporting** (extends the Phase 2 drawer with a **Report** tab):

- Money: `reward_totals`, `budget_committed / budget_total` with a percentage and unspent amount, `views_total`,
  `rewarded_clips_count`, plus **pending liability** (`sum(clip_rewards.amount) where status='LOCKED'`) labelled as
  money that is committed but not yet withdrawable.
- Funnel: clips submitted → approved → rejected, and average reward per approved clip.
- Per-platform breakdown: clips and `views_total` per platform from `clips.platform`.
- Efficiency: payout per 1,000 verified views actually achieved (`reward_totals / (views_total/1000)`) beside the
  campaign's offered rate — an honest way to see whether the rate was calibrated.
- **Per-participant** table: creator, status, clips, views, earned, locked, unlocked.
- An admin-only read RPC `admin_clip_campaign_report(p_campaign_id uuid)` returning the whole block as one
  `{ok, data}` payload so the tab is a single request.

**Creator and platform monitoring** (reuses existing pages; no new pages):

- `CreatorDetailPage` gains a Clips section: campaigns joined, clips by status, earned, **locked**, unlocked,
  and the creator's clipping transactions.
- `TransactionsPage` renders `clip_reward` rows with campaign and views context, using the new audit/transaction
  labels.
- `BalancesPage` gains a locked-clips column sourced from `creator_locked_clips_balance()`'s expression, so
  available = ledger − locked is visible platform-wide.
- The admin Clips tab gains a "Reconciliation" shortcut deep-linking to the existing reconciliation page with the
  clipping findings preselected.

### 5. Out of Scope

- **Any new money movement, calculation, or reconciliation "fix" button.** Findings report; the existing audited
  `adjustment` tool fixes, and clipping never writes corrections.
- **Profitability, P&L, cost-per-acquisition or revenue modelling.** Spend per view is a campaign efficiency
  signal, not an accounting statement, and the report does not claim more than it knows.
- Exporting reports to CSV/PDF, scheduled email reports, or a dashboard home page.
- **Reconciliation auto-repair**, auto-closing stuck campaigns, or bulk unlocking.
- Changing the existing findings, thresholds, or severity model — only four new types are added.
- Campaign comparison across campaigns (a multi-campaign comparison view), and creator-level lifetime ranking.
- Realtime — Phase 11.
- Any new admin permission: reporting uses the same `is_admin()` as everything else.

### 6. Database

**No schema change.** Reporting reads `campaigns` (whose totals are trigger-maintained), `clip_rewards`,
`clip_campaign_participants` and `clips`. The four findings are **queries**, not tables — the existing
reconciliation mechanism is query/view based, and adding tables for four checks would be the wrong shape.

**Derived, never stored.** Pending liability, spend per 1K, funnel counts, per-platform splits and per-participant
rollups are all computed in the reporting query from the reward and clip tables, so a report can never disagree with
`clip_rewards`.

**Reconciliation's source of truth.** `clip_rewards` is authoritative for money; `ledger_entries` is
authoritative for what actually moved. The four findings are exactly the disagreements between those two, plus the
one operational state (locked after close) that no single table can detect alone.

### 7. Backend / RPC

**One new read RPC** — `admin_clip_campaign_report(p_campaign_id uuid)`, `stable`, `is_admin()`-guarded, returning
`{ok, campaign:{…, reward_totals, budget_total, budget_committed, budget_remaining, views_total,
rewarded_clips_count, pending_liability, avg_reward_per_clip, spend_per_1k, offered_rate}, funnel:{submitted,
approved, rejected}, platforms:[{platform, clips, views}], participants:[{creator_id, creator_name, status,
clips, views, earned, locked, unlocked}]}` — computed in one statement set, so the tab cannot render a
half-updated mix of figures.

**Four reconciliation checks** added to the existing findings query set, each returning campaign/creator id,
expected vs actual, and severity following the existing conventions:

1. `clipping.reward_without_ledger` — `left join ledger_entries l on l.id = r.ledger_entry_id where l.id is null
   or l.type <> 'clip_reward'`.
2. `clipping.over_budget` — per campaign, `sum(r.amount) > campaigns.budget_total`.
3. `clipping.creator_ledger_mismatch` — per creator,
   `sum(l.amount) <> sum(r.amount)` over that creator's `clip_reward` ledger rows and rewards.
4. `clipping.locked_after_close` — per campaign,
   `status='closed' and closed_at < now() − interval '1 hour' and exists (locked rewards)`. The one-hour grace
   exists solely so a close that is still committing does not alarm; a set-based close is instant, so an hour is
   generous.

**Read-only.** Every statement is a `select`; reporting adds no writes, no audit rows and no locks. `stable`
volatility, so results may be cached within a request.

**Error handling.** `not_authorized` for non-admins; `campaign_not_found` for a bad id (the drawer then closes);
a report with no participants returns empty arrays, not nulls.

### 8. Security / RLS

- Every new read path is `is_admin()`-guarded, consistent with the rest of the admin surface; a creator calling
  the report RPC gets `42501`.
- **Report output is bounded and aggregate**: it exposes per-creator *money totals* within a campaign to an admin
  who already administers money, and **no** creator's phone, UPI, KYC or bank details. Creator contact fields stay
  limited to what Phase 5 already exposes (name/email).
- `admin_clip_campaign_report` is parameterised by `p_campaign_id` only; there is no "all campaigns" unscoped
  variant, so it cannot be used to dump the platform's finances in one call.
- The four findings expose ids and expected/actual figures to admins only — the existing reconciliation page's
  access model, unchanged.
- **No report result is writable.** There is no RPC that accepts a report figure, so nothing discovered by
  reporting can be pushed back into the system except through the existing audited tools.
- Metadata edits (`auditMeta.ts`, `reconciliationMeta.ts`) are display-only string maps — no logic, no permission
  implications.
- URLs remain text; reports do not embed or fetch creator videos.

### 9. Creator Side

No creator-facing change. Reporting is entirely an admin/business capability, and this phase deliberately adds
nothing to the creator's screens — the creator's money story was completed in Phases 8 and 9.

### 10. Admin Side

- **Campaign drawer → Report tab** (`ClipCampaignReportTab`): money block (reward totals, committed vs total with
  a percentage, unspent, pending liability with a lock note, views total, rewarded clips), funnel block
  (submitted → approved → rejected with conversion percentages), rate block (offered rate vs achieved spend per
  1K), per-platform table, and the per-participant money table.
- **`CreatorDetailPage`** Clips section; **`TransactionsPage`** `clip_reward` rows with campaign/views context;
  **`BalancesPage`** locked-clips column with available = ledger − locked.
- **Reconciliation page** gains the four findings with existing styling, and the admin Clips tab gets a shortcut
  that preselects them.
- **Audit log page** now shows human labels for the six clipping actions instead of raw keys.
- **States:** `ListSkeleton` per report block, `EmptyState` for a campaign with no activity ("No clips submitted
  yet"), `ErrorState` per block so one failing section does not blank the tab, and a "generated at <time>" line so
  a stale tab is obvious.
- **Copy discipline:** pending liability is labelled "committed, not yet withdrawable" — never "payable" or
  "owed", because it is neither a liability to a third party nor yet available to the creator.

### 11. Business Logic

- **Reports read `clip_rewards`, never `clips.valid_views`, for money.** A display-only views correction (Phase 6's
  rule) therefore cannot change a campaign's reported money, which is the whole reason rewards snapshot views.
- **Pending liability = locked rewards.** It is the money the platform has already committed to creators but has
  not yet made withdrawable — the number an operator needs before deciding to close a campaign.
- **Spend per 1K = `reward_totals / (views_total / 1000.0)`** in `numeric`, compared against the campaign's
  `payout_per_1k_views`. It differs from the rate whenever caps or thresholds applied, and that difference is
  exactly what an operator wants to see.
- **Funnel conversion** is `approved / submitted` and `rejected / submitted`; nothing is inferred about *why* a
  clip was rejected beyond the reason already recorded.
- **Unspent budget is reported, never refunded.** `budget_remaining` is informational.
- **Reconciliation's four findings are the only realistic failure modes of this feature:**
  a reward whose ledger write was lost (should be impossible inside Phase 7's transaction, so the finding is a
  canary for a future refactor), an over-budget campaign (should be impossible under the lock, so likewise a
  canary), a creator whose ledger and rewards disagree (the same canary from the other side), and money stuck
  `LOCKED` after a close (the one failure a human can actually cause by forgetting to close).
- **Findings report; they never repair.** A `locked_after_close` finding tells an admin to investigate, and the
  remedy is an audited `adjustment` or a genuine bug fix — never a clipping-side shortcut.
- **Thresholds and severity follow the existing conventions**, so a new finding cannot silently outrank or
  outrank-noise the established ones.

### 12. Financial Logic

- **No money moves and no money is computed by this phase.** Every figure is a `sum`/`count` over `clip_rewards`
  and `ledger_entries` in `numeric`.
- **The three money identities the reports rely on, each asserted in SQL:**
  1. `sum(clip_rewards.amount) = campaign.reward_totals` (trigger-maintained),
  2. `campaign.budget_committed = campaign.reward_totals` (derived, so they cannot diverge),
  3. `sum(ledger_entries.amount where type='clip_reward') = sum(clip_rewards.amount)` per campaign and per creator
     (the invariant `clipping.creator_ledger_mismatch` checks at runtime).
- **`available = current_ledger_balance() − locked_clips` is shown next to the raw ledger balance** on
  `BalancesPage`, so an operator can see why a creator's withdrawable amount differs from their ledger balance.
- **Rounding:** `numeric` division for spend-per-1K is `round(..., 4)`; every displayed money figure is
  `numeric(12,2)` via `Amount`, so a report can never show fractional paise.
- **Zero-safe division:** a campaign with `views_total = 0` yields `spend_per_1k = 0`, never a divide-by-zero
  error.
- **No new ledger, adjustment or wallet rows.** Reporting is read-only by construction.

### 13. Realtime

None in this phase. The report is explicitly a snapshot with a "generated at" timestamp; Phase 11's realtime
additions apply to queue/clip/participant tables, not to report totals, so a report never flickers mid-read.

### 14. Validation

**Server:** `is_admin()`; `p_campaign_id` must exist → `campaign_not_found`; all aggregates `coalesce`d to zero so
an empty campaign returns zeros rather than nulls; `views_total = 0` short-circuits spend-per-1K.

**Client:** report blocks render independently, each with its own loading/error state; percentage displays clamp to
0…100 and are derived from server-provided numerator/denominator pairs, never recomputed from rounded strings.

**Metadata:** `auditMeta.ts`/`reconciliationMeta.ts` entries are pure label maps; a missing key still falls back
gracefully, so the edit cannot break the audit page if it is later refactored.

### 15. Error Handling

| Condition | Server code | Client behaviour |
| --- | --- | --- |
| Non-admin | `42501` | Route-level error state |
| Campaign missing | `campaign_not_found` | Drawer closes; list refetch |
| Report query fails | transport | Per-block `ErrorState` + retry; other blocks stay usable |
| Creator detail clips query fails | transport | Section-level `ErrorState`; the rest of the profile renders |
| Reconciliation query fails | transport | Existing reconciliation error handling, unchanged |
| A finding exists | n/a | Row shows campaign/creator, expected vs actual, severity, and the audit action reference — **no fix button** |

### 16. Testing

**Vitest**

- `auditMeta.test.ts` (extended) — all six clipping audit actions resolve to human labels, and an unknown action
  still falls back.
- `reconciliationMeta.test.ts` (extended) — the four new finding types resolve to labels and descriptions, with
  the existing types unaffected.
- `campaignReport.test.ts` — pure formatters: percentage clamping, `spend_per_1K` display, funnel conversion, and
  the "committed, not yet withdrawable" pending-liability copy.
- Component smoke tests — `ClipCampaignReportTab` renders all four blocks with zeroed data without crashing;
  pending liability is labelled as committed-not-withdrawable; a `locked_after_close` finding renders without a
  repair action.

**SQL regression** — extend `clipping_regression.sql`:

- *Report group:* `admin_clip_campaign_report` returns correct totals for a seeded campaign with mixed clip
  statuses, mixed participation states and a cap/threshold case; `reward_totals`, `budget_committed`,
  `pending_liability`, `funnel` counts and per-platform splits all match independent queries; a campaign with no
  clips returns zeros and empty arrays (not nulls); `views_total = 0` yields `spend_per_1k = 0`.
- *Identity group:* the three identities from §12 hold for every seeded campaign and creator.
- *Finding group:* seed each of the four anomalies — a reward with a null `ledger_entry_id`, a campaign
  deliberately over budget, a creator whose ledger total is short by ₹1, and a campaign closed 2 hours ago with a
  locked reward — and assert each produces exactly its finding type, while the seeded healthy data produces
  **none** of the four.
- *Access group:* a creator and a non-admin get `42501` from the report RPC; the RPC rejects any attempt to pass a
  creator identity.
- *Read-only group:* running the whole reporting surface creates **zero** new rows in `ledger_entries`,
  `clip_rewards`, `admin_audit_log` and `withdrawal_requests`.

**Playwright** — extend `e2e/clipping.spec.ts`: *campaign report* (open a mixed-state campaign → Report tab shows
reward totals, committed vs total with unspent, pending liability, funnel, achieved spend-per-1K and the
per-participant money table); *audit labels* (the audit log shows "Approved clip" rather than
`admin.clip.approve`); *balances page* (a creator with locked money shows ledger, locked and available
consistently).

### 17. Regression

- **The audit log page and reconciliation page are shared across every existing feature**, so those two metadata
  edits are the phase's main regression risk: every existing action/finding label must still render identically,
  which the extended Vitest files and the unchanged existing suites assert.
- All 14 existing SQL suites pass, including `reconciliation` and `admin_finance`.
- `CreatorDetailPage`, `TransactionsPage`, `BalancesPage` gain **additive sections/columns**; no existing figure,
  column or filter changes, and their existing query keys are untouched.
- Admin campaigns surfaces unchanged apart from the additive Report tab.
- Creator surfaces entirely unchanged.
- All existing Vitest files pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] `admin_clip_campaign_report` returns the full block in one request, with zeros/empty arrays for an empty
      campaign.
- [ ] The Report tab shows reward totals, committed vs total with unspent, pending liability (labelled committed,
      not yet withdrawable), views total, rewarded clips, funnel, achieved spend-per-1K and per-participant money.
- [ ] Campaign totals are read from `clip_rewards`, so a views correction cannot move reported money.
- [ ] All three money identities are asserted in SQL for every seeded campaign and creator.
- [ ] All four reconciliation findings are implemented, each detecting exactly its failure mode, and none firing on
      healthy data.
- [ ] Findings offer no repair action.
- [ ] Six clipping audit actions and four finding types have human labels, with graceful fallbacks preserved.
- [ ] `CreatorDetailPage`, `TransactionsPage` and `BalancesPage` show clipping data additively with no existing
      behaviour changed.
- [ ] Reporting writes nothing: zero new rows in all four tables, asserted.
- [ ] Non-admins are refused everywhere in the reporting surface.
- [ ] No creator-facing change.
- [ ] Vitest: auditMeta + reconciliationMeta + campaignReport + 3 component tests pass.
- [ ] SQL: report + identity + finding + access + read-only groups pass.
- [ ] E2E: campaign report + audit labels + balances page pass.
- [ ] Regression: all 14 existing SQL suites and the full Vitest suite green.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ admin_clip_campaign_report returns the full block in one request; empty campaign -> zeros + empty arrays
✓ report reads clip_rewards for money, never clips.valid_views
✓ pending liability labelled "committed, not yet withdrawable"
✓ funnel, achieved spend-per-1k and per-participant money present and correct
✓ three money identities asserted for every seeded campaign and creator
✓ all four reconciliation findings implemented; none fire on healthy data
✓ findings report only - no repair action anywhere
✓ six audit actions + four finding types human-labelled with fallbacks intact
✓ CreatorDetail / Transactions / Balances changes are purely additive
✓ reporting writes zero rows in ledger_entries, clip_rewards, admin_audit_log, withdrawal_requests
✓ non-admins refused across the reporting surface
✓ clipping_regression.sql report + identity + finding + access + read-only groups pass
✓ e2e campaign report + audit labels + balances page pass
✓ all 14 existing SQL suites green
```

### Next Phase Readiness

**Phase 11 can begin because:**

- Every table that needs live updates is identified and already written to by earlier phases:
  `clip_campaigns`, `clip_campaign_participants`, `clips`, `clip_rewards`.
- The existing creator realtime hook and the admin `invalidation.ts` registry are known, so realtime is an
  extension of two files, not a new subsystem.
- `invalidation.test.ts`'s hard-coded table count is known (12), so the Phase 11 change is bounded and testable.
- Labels, statuses and copy are final, so a realtime-driven re-render cannot show a half-finished string.

---

## 13. PHASE 11 — Realtime integration

### 1. Objective

Make the two collaborative surfaces actually collaborative, using the mechanisms that already exist: add the four
clipping tables to the `supabase_realtime` publication, register them in the **one** creator hook
(`useCreatorRealtime`) and in the admin `invalidation.ts` registry so admin queries refetch, and update the two
known count-based tests. No new realtime library, no new subscription file, no polling fallback.

### 2. Why This Phase Comes Here

**Before:** Phase 10 (labels, statuses and figures final).
**After:** Phase 12, whose concurrency E2E test needs two sessions seeing each other's changes.

Realtime is last among the features because it is purely additive: it changes no business rule, and putting it
earlier would mean every later phase had to remember to extend two registries. Doing it once, at the end, means
the subscription list is complete and provably so.

### 3. Dependencies

- **Previous clipping phases:** all of 1–10 (all four tables exist and are written).
- **Existing PayPage systems:** `src/features/finance/hooks/useCreatorRealtime.ts` (the single creator realtime
  entry point), `src/features/admin/lib/invalidation.ts`, `src/features/admin/lib/invalidation.test.ts`,
  `src/lib/queryClient.ts` (`queryKeys`), the `supabase_realtime` publication established by
  `20260930000002_autodm_requests.sql` (the precedent for adding tables), Supabase Realtime Postgres Changes.
- **Required infrastructure:** none new.

### 4. Scope

**Migration** — `20261001…​_clipping_p11_realtime.sql`: `alter publication supabase_realtime add table
clip_campaigns, clip_campaign_participants, clips, clip_rewards;` following the AutoDM precedent exactly
(`alter table … replica identity full` only where needed — for these four tables, `default` is sufficient because
no `update` needs the old row for a filter, but the decision is documented per table).

**Creator side** — extend `useCreatorRealtime` only:

| Table | Creator-visible effect |
| --- | --- |
| `clip_campaigns` | Browse list refreshes when a campaign is published, paused or closed |
| `clip_campaign_participants` | My-campaigns row updates when the creator stops, or when an admin rotates a code or removes them |
| `clips` | My clips list updates when a clip is approved, rejected or has its views set |
| `clip_rewards` | Clips earnings header updates the locked/unlocked figures after approval, stop or close |

All four reuse the hook's existing connection, filter and `queryClient.invalidateQueries` pattern; the hook is
**not** duplicated and no new `useClipsRealtime` file is created.

**Admin side** — extend `invalidation.ts`:

- `clip_campaigns` → invalidate `['admin','campaigns']` and the open campaign detail.
- `clip_campaign_participants` → invalidate the participants tab.
- `clips` → invalidate `['admin','clips']`, the open clip drawer, and `['admin','report', campaignId]`.
- `clip_rewards` → invalidate the report tab, `['admin','finance','transactions']` and
  `['admin','finance','balances']`, so a new reward or unlock is visible platform-wide without a refresh.

**Tests** — `invalidation.test.ts`'s watched-table count goes **12 → 16**; a new realtime-registry test asserts all
four clipping tables are present in both registries.

### 5. Out of Scope

- **Any new realtime library, socket layer, or polling fallback.** Postgres Changes plus
  `invalidateQueries` is the whole mechanism.
- A second creator hook, a new file under `hooks/`, or per-screen subscriptions.
- **Presence, typing indicators, cursors, or collaborative editing** of any text.
- Realtime for `clip_reviews` (a creator's trail refreshes when the parent `clips` row changes, which is the same
  transaction, so a separate subscription would be redundant).
- Realtime for `ledger_entries` — the existing creator ledger subscription already covers balance changes, and
  clipping rewards appear through it.
- Optimistic updates. Clipping state changes are PIN-gated admin actions and a creator's own stop; refetch-on-
  signal is correct and cheap here.
- Realtime in the admin report's *totals* (Phase 10's report is a deliberate snapshot with a "generated at"
  stamp) — only the report's underlying lists refetch.
- Any change to Supabase project configuration, RLS on realtime, or the publication's existing tables.

### 6. Database

- **One migration**, publication membership only. No column, constraint, index or trigger change.
- **RLS still governs realtime.** Postgres Changes respects the subscriber's RLS, so a creator subscribing to
  `clips` receives only rows their `clips_creator_read` policy allows, and only `clip_campaigns_brief_read` /
  own-participation rows for the other tables. This is asserted, not assumed.
- **`clip_rewards` is the only money-bearing table in the subscription**, and it is read-only for creators by RLS;
  a realtime event on it cannot cause a write.
- **Index consideration:** realtime filtering is by RLS, not by a `filter` predicate, so no new index is required
  beyond the Phase 1 ones. Documented so a later reader does not "optimise" it wrongly.

### 7. Backend / RPC

No new RPC and no changed RPC. The existing creator RPCs (`clip_browse_campaigns`, `clip_my_campaigns`,
`clip_my_clips`, `clip_clip_history`, `creator_clipped_summary`, `creator_clipped_locked_total`,
`creator_spendable_balance`) already return exactly what the refetch needs, and their `stable` volatility makes
refetch-on-signal cheap.

**Invalidation map (admin)** — declared as data in `invalidation.ts`, matching the existing shape:

```
clip_campaigns            -> ['admin','campaigns'], ['admin','campaign', id]
clip_campaign_participants-> ['admin','campaign', id, 'participants']
clips                     -> ['admin','clips'], ['admin','clip', id], ['admin','report', campaignId]
clip_rewards              -> ['admin','report', campaignId], ['admin','finance','transactions'], ['admin','finance','balances']
```

**Creator invalidation map** — in `useCreatorRealtime`, following the hook's existing convention: campaign tables
invalidate the browse/mine queries, `clips` invalidates the clip list, `clip_rewards` invalidates the summary,
locked-total and spendable-balance queries.

**Debouncing/throttling.** The hook's existing behaviour applies unchanged; if the hook coalesces bursts, the same
coalescing covers clipping. No new debounce logic is introduced for four tables.

**Transaction-level correctness.** Because `clip_campaigns.status`, `clips.status`, `clip_rewards.status` and
`admin_audit_log` are all written in one transaction, a creator's refetch triggered by any of them sees the
committed state — there is no intermediate "approved but no reward" render, which is asserted in the E2E test.

### 8. Security / RLS

- **Realtime cannot widen access.** A creator subscribing to all four tables still receives only RLS-permitted
  rows: their own participations, their own clips, briefs of campaigns they joined, and their own rewards. A test
  seeds two creators and asserts creator B receives **no** event for creator A's clip or reward.
- **A suspended creator** is refused by the RPCs on refetch, so even if a subscription were somehow open, the
  refetched data is empty and the UI shows the empty state rather than stale content.
- **No writes over the socket.** The realtime path only triggers `invalidateQueries`; every mutation still goes
  through the PIN-gated, audited RPCs of Phases 2–8.
- **Admin realtime uses the existing admin subscription** and `is_admin()`-gated queries; a non-admin session has no
  admin subscription and no admin query keys.
- **Participation codes are not broadcast.** `clip_campaign_participants` events reach only the creator's own rows
  (RLS), so a code rotation event cannot leak another creator's code — asserted with two seeded creators.
- The publication change is additive: no existing table is removed or altered, so no existing realtime
  subscription changes behaviour.

### 9. Creator Side

- **No new component and no new hook call site.** `?view=clips` is already mounted inside the shell that hosts
  `useCreatorRealtime`, so the four tables' events invalidate its queries with zero extra wiring in the view.
- **Live-update expectations:** Browse refreshes on publish/pause/close; My campaigns refresh on stop, rotate and
  removal; My clips refresh on approval, rejection and views-set; the Clips earnings header refreshes on
  approval, stop and close (locked figures drop the moment money unlocks).
- **No optimistic UI.** A button's pending state ends when the RPC returns and the refetch lands; there is no
  intermediate optimistic amount anywhere, deliberately, because every figure here is money.
- **Focus/typing preservation:** a refetch must not steal focus or reset the submit form's text — the existing
  query-driven rendering must keep uncontrolled inputs stable, asserted in E2E.
- **States:** unchanged; refetch shows the existing skeletons, and a failed refetch uses the existing `ErrorState`
  + retry.

### 10. Admin Side

- **No new component.** `invalidation.ts` gains four entries; every affected screen already refetches on
  invalidation, so queue, drawer, report, transactions and balances all become live with no per-screen code.
- **Table count:** `invalidation.test.ts` moves from 12 to 16 watched tables, and the failure mode if it is
  forgotten (a missing table silently never refetches) is exactly what the new registry test prevents.
- **Admin PIN and audit are unaffected** — realtime is read-only and post-commit.
- **States:** unchanged; a refetch in flight shows the existing skeletons.

### 11. Business Logic

- **Realtime is an optimisation, never a correctness mechanism.** Every screen also works on a plain refetch, and
  no business rule, state machine or money calculation depends on an event arriving. This is why it is the last
  feature phase and why it can be tested so narrowly.
- **Events are advisory.** A missed or coalesced event costs the user one refresh, never a wrong number, because
  every displayed figure is refetched from the database rather than patched locally.
- **All four tables are included; none are excluded.** There is no case where a clipping table's events should be
  withheld — participants (stop/rotate/remove), clips (decisions/views) and rewards (approval/unlock) are all
  user-visible state changes.
- **`clip_reviews` is excluded on purpose**: its rows are written in the same transaction as the parent `clips`
  change, so the parent event already delivers the fresh trail. A second subscription would double the event
  volume for zero benefit.
- **Ledger balance changes continue to flow through the existing creator ledger subscription**, so a clipping
  approval updates the creator's balance through the mechanism that already exists and is already tested.

### 12. Financial Logic

- **No money moves, and no money is computed by this phase.** A `clip_rewards` event only triggers a refetch of
  the already-correct balance queries.
- **Displayed money is always refetched, never patched from the event payload**, so a realtime event cannot put a
  stale or partial amount on screen. This is the phase's financial invariant.
- **The locked/unlocked split stays server-derived.** After an unlock event the creator refetches
  `creator_spendable_balance()`; the client never decrements a locked figure itself.
- **No ledger row is written or replayed by a realtime handler**, and no subscription is allowed to invoke a
  mutation — asserted by reviewing that the handlers only call `invalidateQueries`.
- The Phase 9 parity invariant (`spendable = ledger − locked`) is re-asserted after a live unlock in E2E, proving
  realtime did not introduce a client-side calculation anywhere.

### 13. Realtime

This **is** the realtime phase; the mechanics above are the specification. Sequence for implementation:

1. Migration: add the four tables to `supabase_realtime` (AutoDM precedent, `alter publication … add table`).
2. `useCreatorRealtime`: add the four tables to the existing subscription and their `queryClient` invalidations.
3. `invalidation.ts`: add the four admin mappings.
4. `invalidation.test.ts`: 12 → 16, plus a registry test for all four tables.
5. Verify RLS-scoped delivery with two seeded creators in E2E.

### 14. Validation

- Publication membership asserted by a SQL check against `pg_publication_tables` for all four table names.
- `invalidation.ts` registry completeness asserted by a Vitest test (all four tables mapped, no duplicates, count
  16).
- `useCreatorRealtime` table list asserted by a Vitest test (all four present, hook count unchanged at one).
- **RLS-scoped delivery** asserted in E2E with two creator sessions: creator B's console receives no payload
  containing creator A's clip id, participation id or code.
- **Post-commit consistency** asserted in E2E: after an approval, the creator's refetch shows `approved` **and** the
  reward together, never one without the other.

### 15. Error Handling

| Condition | Behaviour |
| --- | --- |
| Realtime connection drops | The existing hook's reconnect behaviour applies; refetch-on-reconnect covers the gap; no UI error |
| An event arrives for an RLS-invisible row | Never delivered by Postgres Changes; asserted in E2E |
| Refetch after an event fails | Existing `ErrorState` + retry per tab/section |
| Publication migration not applied | Tables simply do not stream; all screens still work on manual refresh — the feature degrades, never breaks |
| Duplicate/out-of-order events | Harmless: every handler is an idempotent `invalidateQueries` |
| A screen subscribes twice | Prevented by the registry tests (one creator hook, one admin registry entry per table) |

### 16. Testing

**Vitest**

- `src/features/admin/lib/invalidation.test.ts` (extended) — watched-table count 12 → **16**; all four clipping
  tables present exactly once; each maps to the expected query keys.
- `useCreatorRealtime.test.ts` — the hook subscribes to all four clipping tables and invalidates the expected
  creator query keys; the number of creator realtime hooks in the codebase remains **1**.
- Component smoke tests — a refetch does not reset an in-progress submit form's values; a refetch does not move
  focus.

**SQL regression** — extend `clipping_regression.sql`: *publication group:* all four table names appear in
`pg_publication_tables` for `supabase_realtime`; the four tables are members exactly once.

**Playwright** — extend `e2e/clipping.spec.ts`:

- *live admin decision:* admin approves a clip; the creator's already-open Clips tab shows `approved` with the
  amount **without a manual refresh**, and the amount and status appear together.
- *live unlock:* creator A stops a campaign; creator A's open Clips header shows the locked figure drop to ₹0.00
  and available rise, with the ledger row count unchanged.
- *live pause:* admin pauses a campaign; the creator's open Browse tab shows it as not joinable.
- *RLS scoping:* with two creator sessions open, creator B's page receives no payload containing creator A's clip
  id, participation id or 6-digit code (asserted via a recorded message log).

### 17. Regression

- **The publication change is purely additive**: every existing realtime table's subscriptions behave identically,
  and the existing ledger/realtime E2E tests are re-run unchanged.
- `useCreatorRealtime` gains table subscriptions and invalidations only; its existing ledger invalidations are
  untouched, so balance realtime keeps working.
- `invalidation.ts`'s existing 12 mappings are unchanged; the count assertion moves to 16 deliberately and the
  change is visible in the diff.
- No screen adds a subscription, so no screen can double-subscribe.
- All existing Vitest files and all 14 existing SQL suites pass; typecheck/lint/build green.

### 18. Definition of Done

- [ ] All four clipping tables are members of `supabase_realtime`, exactly once.
- [ ] The creator's single existing hook subscribes to all four and invalidates the right query keys.
- [ ] Admin `invalidation.ts` maps all four, and the count test reads 16.
- [ ] Creator B receives no realtime payload containing creator A's clip, participation or code.
- [ ] An approval makes the creator's open tab show status **and** amount together, with no manual refresh.
- [ ] A stop or close updates the locked/available figures live, with no client-side arithmetic.
- [ ] No new hook, library or per-screen subscription exists.
- [ ] A refetch preserves in-progress form input and focus.
- [ ] Missing realtime degrades to manual refresh without any breakage.
- [ ] Vitest: invalidation registry + creator hook + 2 component tests pass.
- [ ] SQL: publication membership group passes.
- [ ] E2E: live admin decision + live unlock + live pause + RLS scoping pass.
- [ ] Regression: existing realtime/ledger E2E and all suites green.
- [ ] Phase report written.

### Phase Completion Gate

```
✓ all four clipping tables in supabase_realtime exactly once
✓ one creator hook (still exactly one) subscribes to all four
✓ admin invalidation maps all four; count test reads 16
✓ creator B receives no event payload for creator A's data, including the code
✓ approval makes an open creator tab show status + amount together, no refresh
✓ unlock updates locked/available live with no client arithmetic
✓ no new realtime library, hook or per-screen subscription
✓ refetch preserves form input and focus
✓ publication membership SQL group passes
✓ e2e live decision + live unlock + live pause + RLS scoping pass
✓ existing realtime and ledger behaviour unchanged
```

### Next Phase Readiness

**Phase 12 can begin because:**

- Every phase's feature surface is final and nothing further will be added to a screen.
- The full SQL suite, the full Vitest suite and the growing `e2e/clipping.spec.ts` are in place as the regression
  net.
- The concurrency behaviour that needed a genuine parallel test (Phase 7's budget lock) now has a two-session E2E
  harness available from Phase 11's work.

---

## 14. PHASE 12 — Full regression, E2E & production hardening

### 1. Objective

Prove the whole feature works, prove it broke nothing, and remove the sharp edges — through the eight complete
end-to-end journeys from the specification, a security/RLS sweep, a performance pass on the indexes that matter, a
documentation pass, and an explicit production-readiness checklist. This phase writes the least new code and
verifies the most.

### 2. Why This Phase Comes Here

**Before:** Phases 1–11 (schema, admin, participation, submission, review, views, money, unlock, withdrawals,
reporting, realtime).
**After:** nothing — this is the terminal phase and the MVP boundary.

### 3. Dependencies

- **All previous clipping phases**, without exception.
- **Existing PayPage systems:** the complete existing Vitest suite, all 14 existing SQL suites plus
  `supabase/tests/clipping_regression.sql`, the existing Playwright specs and `playwright.config.ts`,
  `npm run typecheck`, `npm run lint`, `npm run build`.
- **Required infrastructure:** none new.

### 4. Scope

**The eight specification E2E journeys, all in `e2e/clipping.spec.ts`:**

1. **Creator journey** — browse → join → copy code → publish → submit → pending → views set → approved → locked →
   stop → available → withdraw.
2. **Admin journey** — create → configure → publish → participants → queue → claim → verify → set views → approve →
   close.
3. **Full money lifecycle** — approve → ledger credit → locked → stop/close → unlocked → withdrawal succeeds →
   balances and reports consistent.
4. **Budget exhaustion** — approvals until committed equals total → next approval fails with nothing written →
   report shows ₹0.00 remaining.
5. **Threshold and cap** — below-threshold approval pays ₹0.00 but records the decision; capped approval pays the
   cap; both visible in the report.
6. **Rejection** — reject with reason → creator sees the reason and a greyed preview → no money, no ledger row, no
   budget movement, and the URL is free for nothing else.
7. **Suspension** — a suspended creator can neither read nor join nor submit nor stop, while their already-locked
   money is released by an admin close.
8. **Concurrency** — two admins approving in parallel against a budget that fits only one; exactly one succeeds.

**Security/RLS sweep** — a matrix test that, for each of the 27 clipping RPCs, calls it as anon, as creator A, as
creator B, as a non-admin authenticated user and as an admin without a valid PIN, asserting the expected outcome.
This is the phase's single highest-value test.

**Performance pass** — `explain analyze` on the five queries that matter (queue list with filters, campaign report,
creator clip list, locked-total aggregate, reconciliation findings), confirming index usage; add an index only if a
measured plan demands it, and record the measurement in the phase report.

**Documentation** — update `docs/architecture.md` (creator + earnings + ledger sections), `docs/adminarchitecture.md`
(admin nav, realtime, finance) and `docs/adminfeatures.md` (Clips entry), plus `AGENTS.md` if the clipping
conventions need to be stated for future work.

**Production-readiness checklist** — indexes, RLS coverage, `security definer` search paths, grants, realtime
publication, `admin_audit` coverage, error-code catalogue, empty/loading/error states, mobile widths, accessibility
pass, and an explicit statement of the MVP boundary.

### 5. Out of Scope

- **Any new feature.** If a gap is found, it is filed as follow-up work, not silently built here.
- Optimisation beyond what `explain analyze` proves is needed.
- Load/stress testing beyond a bounded concurrency check (the parallel-approval test); no k6-style campaign.
- Cross-browser matrix beyond the configured Playwright projects; no manual Safari/Firefox QA sign-off.
- **Changing the eight journeys to match the implementation.** If a journey fails, the implementation is wrong.
- Internationalisation, dark-mode polish, or marketing pages.
- Migrating any existing data; clipping starts empty.
- Changing the existing 14 SQL suites or any existing Playwright spec to accommodate clipping.

### 6. Database

No schema change is expected. Any index added in the performance pass is additive and justified by a recorded
plan; anything else discovered here is a bug in an earlier phase and is fixed there (with the phase's SQL tests
extended), not worked around.

**Verified invariants (the whole feature's contract, re-asserted in this phase's suite):**

1. `sum(clip_rewards.amount) = campaign.reward_totals = campaign.budget_committed`.
2. `sum(ledger_entries.amount where type='clip_reward') = sum(clip_rewards.amount)` per campaign and per creator.
3. `budget_committed <= budget_total` for every campaign.
4. `available = current_ledger_balance() − locked_clips` in all three call sites.
5. Every approved clip has exactly one reward row and one ledger row.
6. Every `LOCKED`/`UNLOCKED` transition has an `unlocked_at` and no ledger row.
7. No creator can write any money-bearing or decision-bearing column, on any table.

### 7. Backend / RPC

No new RPC. The sweep exercises all 27 clipping functions plus the modified
`create_withdrawal_reservation`, asserting the full authorization matrix:

| Caller | Expected for every creator/admin RPC |
| --- | --- |
| `anon` | `42501` / no rows |
| Creator A on creator B's data | `not_authorized` / no rows / RLS-excluded |
| Creator A on an admin RPC | `42501` |
| Non-admin authenticated on an admin RPC | `42501` |
| Admin without a valid PIN token | `not_authorized` on every PIN-gated write |
| Admin with a valid PIN | Succeeds (or returns the specific business error) |

PIN-gated functions to enumerate: campaign edit/publish/pause, rotate code, remove participant, claim, release,
reject, defer, set views, approve, close campaign.

### 8. Security / RLS

- **The sweep is this phase's security deliverable**: a table-driven test proving every RPC's authorization
  behaviour, so a future edit that drops a guard fails immediately.
- **`security definer` hygiene re-verified:** every clipping function sets `search_path = public`; no function
  relies on the caller's `search_path`; no function executes dynamic SQL built from input.
- **Grants verified explicitly** — `revoke insert, update, delete … from anon, authenticated` on all four clipping
  tables, with `authenticated` holding only `select` where RLS allows it.
- **`clip_code` exposure re-verified** across every RPC's return shape: it appears only in the creator's own
  participation read and the admin participant/campaign reads.
- **No submitted URL is ever fetched** anywhere in the codebase (a repo-wide search for the URL columns feeding a
  network call is part of this phase's checklist).
- **Admin notes/reasons rendered as text** everywhere, verified in the components that display them.
- **Audit coverage verified** for all six admin clipping actions, with claim/release/stop correctly absent.

### 9. Creator Side

- **Accessibility pass** on every clipping screen: tab semantics, `aria-expanded` on expandable rows, focus
  visibility, contrast of the muted locked style, and screen-reader labels for the code badge and copy actions.
- **Mobile pass** at 390 px: Browse grid, My campaigns rows with codes, clip tables with expandable trails, the
  submit form, the stop dialog, and the earnings locked block.
- **Copy audit** against the specification's honesty rules: no "instant", no "guaranteed", no "automatically", no
  claim that PayPage verifies a video, and no place where locked money is described as available.
- **Error-state audit:** every list and every RPC failure has a distinct, actionable message.
- **Empty-state audit:** every clipping surface has a real empty state with a next action.

### 10. Admin Side

- **Accessibility and mobile pass** on the Clips queue, the review drawer, the campaign Report tab, and the
  participants table.
- **Queue performance sanity** at the seeded maximum (500 clips in one campaign): filters stay responsive and the
  server pagination is respected.
- **Audit log review** with a fresh admin account: the six clipping actions read as human sentences and the
  chronological trail reconstructs each money movement.
- **Reconciliation review:** the four findings appear correctly on healthy data (silently) and were seen firing
  during Phase 10's seeded-anomaly test.
- **Permission review:** a non-admin authenticated user cannot reach any clipping admin view by URL.

### 11. Business Logic

- **The eight journeys are the acceptance criteria**, executed end to end in a browser, not asserted in isolation.
- **The specification's honesty rules are re-checked end to end:** nothing in the UI claims PayPage edits videos,
  counts views automatically, or guarantees payment.
- **The MVP boundary is stated explicitly in the phase report and the docs:** no automated view counting, no
  platform APIs, no social login, no payout rail beyond the existing withdrawal, no multi-currency, no
  auto-approval, no bulk actions, no campaign scheduling beyond `starts_at`/`ends_at`.
- **Known follow-ups are written down, not built**: per-campaign comparison views, creator leaderboards, scheduled
  reports, richer campaign comparison, richer analytics export, and any reconciliation auto-repair.
- **Every phase's completion gate is re-read** against the code, and any gate that cannot be demonstrated is a
  blocking finding.

### 12. Financial Logic

**The money invariants from §6 are re-verified on a fully populated database**, and the E2E assertions include:

- **Full lifecycle balance proof.** A creator who earns ₹600.00, unlocks it and withdraws ₹640.00 has: one
  `clip_reward` credit of ₹600.00 in the ledger (never edited, never reversed), a `clip_rewards` row that moved
  `LOCKED → UNLOCKED` with an `unlocked_at` and **no** second ledger row, and a withdrawal that consumed exactly
  the spendable balance.
- **Total conservation.** Across the whole fixture database:
  `sum(clip_rewards.amount) = sum(clip_reward ledger credits)`, and no reward amount was ever modified
  (proved by comparing against the audit trail's recorded amounts).
- **Budget conservation.** `budget_committed <= budget_total` for every campaign, and
  `budget_committed = reward_totals` everywhere.
- **No money from a zero-state clip.** Zero-view and below-threshold approvals produce ₹0.00 rewards with full
  audit records and no ledger movement beyond the (correct) zero-amount row, or no row at all — whichever the
  implementation chose, asserted explicitly so the choice is documented.
- **Withdrawal parity.** `spendable = ledger − locked` in all three call sites on the final populated database.
- **No paise drift.** Every amount in the UI equals the amount in the database equals the amount in the ledger, to
  two decimals, across all eight journeys.

### 13. Realtime

- The Phase 11 E2E tests are re-run as part of the suite, plus one negative test: with the publication entry
  removed in a test transaction, every clipping screen still works on manual refresh (the degradation path is
  real, not theoretical).
- No new realtime work; this phase only verifies.

### 14. Validation

- Every RPC's authorization matrix (§7) is asserted for all 27 functions plus the modified withdrawal function.
- All seven money invariants (§6) asserted on the populated fixture database.
- The eight journeys run in order in a single spec file with independent fixtures, so one journey's data cannot mask
  another's failure.
- Performance: `explain analyze` output recorded for the five key queries; an index is added only with a recorded
  before/after plan.
- Accessibility: keyboard-only traversal of Browse → join → copy → submit → stop, and admin queue → drawer →
  approve, with no focus trap and no lost focus.

### 15. Error Handling

- Any sweep failure is a **blocking** finding with the RPC name and the caller identity in the report.
- Any money-invariant failure is blocking and requires a fix in the owning phase, plus a new regression test
  there.
- Any journey failure is blocking; the journey is not edited to pass.
- Non-blocking findings (copy nits, minor spacing) are listed in the phase report as follow-ups with owners.

### 16. Testing

**Final suite composition:**

- `supabase/tests/clipping_regression.sql` — the accumulated suite from Phases 1–11, re-run in full, with each
  phase's groups present and named.
- Vitest — every clipping lib/component test file, plus the full existing suite.
- `e2e/clipping.spec.ts` — the eight journeys.
- The authorization sweep as a table-driven spec covering all 27 RPCs × 5 caller identities.

**Exit criteria — all must be green:**

```
npm run typecheck   -> 0 errors
npm run lint        -> 0 errors, 0 warnings introduced by clipping
npm run build       -> success
all 14 existing SQL suites        -> pass
clipping_regression.sql           -> pass (all phase groups)
full Vitest suite                 -> pass
all existing Playwright specs     -> pass
e2e/clipping.spec.ts (8 journeys) -> pass
authorization sweep (27 x 5)      -> pass
seven money invariants            -> pass on populated fixtures
```

### 17. Regression

This phase **is** the regression. Beyond the suites above, the explicit non-regression claims:

- **Creators with no clipping history** see byte-identical balances, earnings and withdrawal behaviour to
  pre-clipping.
- **Every existing admin screen** renders identically apart from additive sections; no existing column, filter or
  figure changed.
- **The existing audit log and reconciliation pages** still resolve every pre-existing action and finding.
- **The existing ledger, withdrawal and finance-hardening suites** pass, including their exact row-count assertions.
- **No existing RPC signature changed** except `create_withdrawal_reservation`'s response gaining `available` on
  one branch (additive and asserted).
- **No existing Playwright spec was modified** to accommodate clipping — a hard rule, and its violation is a
  blocking finding.

### 18. Definition of Done

- [ ] All eight journeys pass in `e2e/clipping.spec.ts`.
- [ ] The authorization sweep passes for all 27 RPCs × 5 caller identities.
- [ ] All seven money invariants hold on the populated fixture database, with zero paise drift between UI, database
      and ledger.
- [ ] `explain analyze` recorded for the five key queries; any index added is justified by a recorded plan.
- [ ] Accessibility and 390 px mobile passes complete on all creator and admin clipping surfaces.
- [ ] Copy audit confirms no dishonest claim about automation, verification or availability.
- [ ] Documentation updated: `docs/architecture.md`, `docs/adminarchitecture.md`, `docs/adminfeatures.md`.
- [ ] MVP boundary and follow-up list written into the phase report.
- [ ] typecheck, lint, build, all 14 existing SQL suites, `clipping_regression.sql`, the full Vitest suite, all
      existing Playwright specs and the eight journeys are green.
- [ ] No existing Playwright spec or SQL suite was modified.
- [ ] Phase report written with every earlier phase's gate re-verified.

### Phase Completion Gate

```
✓ 8 specification journeys pass end to end in a browser
✓ authorization sweep passes for all 27 RPCs x 5 caller identities
✓ 7 money invariants hold on populated fixtures, zero paise drift
✓ 5 key queries have recorded explain analyze plans
✓ accessibility + 390px mobile pass on all clipping surfaces
✓ copy audit finds no dishonest claim
✓ architecture + admin docs updated
✓ MVP boundary and follow-ups documented
✓ typecheck / lint / build / 14 SQL suites / clipping SQL / full Vitest / all existing E2E / 8 journeys: green
✓ no existing spec or suite was modified to accommodate clipping
```

### Next Phase Readiness

**This is the terminal phase.** The Clipping MVP is complete when this gate passes. Follow-up work is limited to
the explicitly deferred enhancements (§22) and to any finding recorded in the phase report, each of which must be
scheduled as its own phase with the same structure.

---

## 15. Cross-phase money spine (single, non-negotiable)

The money chain is the spine of the whole plan. Every arrow below is a hard dependency, and no phase may move
money before the phase on its right exists.

```
Phase 7  approve  ->  compute reward from authoritative Admin-set valid_views
                    ->  lock campaign row, re-read budget, reject if over
                    ->  insert clip_rewards (snapshot views + rate, status LOCKED)
                    ->  insert ledger_entries (clip_reward, credit)
                    ->  set clips.status = approved, write trail + audit
Phase 8  unlock   ->  creator stop / admin close flips clip_rewards.status to UNLOCKED
                    ->  stamps unlocked_at; writes NO ledger row, never reverses a credit
Phase 9  withdraw ->  available = current_ledger_balance() - sum(LOCKED rewards)
                    ->  enforced inside create_withdrawal_reservation (both call sites)
```

Rules that hold across every phase:

1. **Only Phase 7 creates clipping money.** No other function, screen, job or manual tool may insert a
   `clip_rewards` or `clip_reward` ledger row.
2. **Only Phases 8 unlocks it, and unlocking never writes to the ledger.** The ledger records that the money
   arrived; the reward's status records when it became available.
3. **Only Phase 9 makes it withdrawable**, by subtracting locked money from an existing, unchanged withdrawal
   check.
4. **`valid_views` is authoritative only because an admin set it (Phase 6).** Nothing derives it, guesses it, or
   fetches it.
5. **Budget moves only in Phase 7**, inside the same transaction as the reward, under a campaign row lock.
6. **Money is never recalculated.** Views corrections and rate changes are prospective/snapshot-only; corrections
   are the existing audited `adjustment` tool.
7. **Every money-bearing write is atomic, idempotent, PIN-gated (admin side) and audited (admin side).**

## 16. Cross-phase security spine

| Guarantee | Enforced in | Proved by |
| --- | --- | --- |
| Only admins read/write admin clipping data | Phases 2–10 | `is_admin()` on every RPC; sweep in Phase 12 |
| PIN required for every admin clipping mutation | Phases 2, 3, 5, 6, 7, 8 | `admin_token_valid(p_pin_token)`; sweep |
| Every admin clipping mutation is audited | Phases 2, 3, 5, 6, 7, 8 | `admin_audit` in-transaction; count assertions |
| Creators read only their own rows | Phases 3, 4, 8, 9 | RLS policies + cross-creator assertions |
| Creators write nothing directly | Phase 1 grants | `revoke insert/update/delete`; DML assertions |
| No creator can influence money or decisions | Phases 4, 6, 7 | No such parameters; snapshot re-derivation |
| Clip codes stay private to owner + admins | Phase 3 | RLS + "creator B cannot read A's code" |
| No social URL is ever fetched | Phases 4–12 | Pattern-matching only; repo-wide check in Phase 12 |
| Suspension blocks participation but not earned money visibility | Phases 3, 4, 8, 9 | Guard assertions; admin close releases funds |
| No hidden privilege escalation | All | Phase 12 sweep across 27 RPCs × 5 identities |

## 17. Cross-phase reuse of existing PayPage systems

| Existing system | Reused in | Nature of reuse |
| --- | --- | --- |
| `profiles.role` / `is_suspended` | 3, 4, 8, 9 | Inline creator guard (no new helper invented) |
| `public.is_admin()` | 2, 3, 5, 6, 7, 8, 10 | Admin guard |
| `public.admin_token_valid(pin)` | 2, 3, 5, 6, 7, 8 | PIN gate |
| `public.admin_audit(...)` | 2, 3, 5, 6, 7, 8 | Audit, same transaction |
| `ledger_entries` + `current_ledger_balance()` | 7, 8, 9, 10 | The only money record; no parallel ledger |
| `create_withdrawal_reservation` | 9 | Two call-site edits; no new withdrawal path |
| `adjustment` tool | 8, 10, 12 | The only correction mechanism |
| `DashboardPage.tsx` query-view switch | 3 | One additive `case 'clips'` |
| `AdminPage.tsx` query-view switch | 5 | One additive `case 'clips'` |
| `src/lib/nav.ts` | 3, 5 | Money / Platform group items |
| `src/lib/api.ts`, `admin/lib/api.ts` | 3–10 | Named exports, existing shapes |
| `queryClient.ts` + `invalidation.ts` | 3–11 | Existing keys and invalidation registry |
| `useCreatorRealtime` | 11 | Extended; still exactly one creator hook |
| HeroUI v3 + `Amount`/`StatusPill`/`DataTable`/`Drawer`/dialogs | 3–12 | No new UI kit, no bespoke primitives |
| `supabase_realtime` publication | 11 | Additive table membership |
| SQL regression + Vitest + Playwright runners | 1–12 | Existing harnesses, growing files |
| `autodm_requests` (creator submit / admin review precedent) | 1, 3, 4, 5, 11 | Table, RPC, RLS and realtime patterns |

**Nothing in this plan introduces a new framework, library, table family, ledger, wallet, auth mechanism or test
runner.**

## 18. Cross-phase migration inventory

| Phase | Migration | Contents |
| --- | --- | --- |
| 1 | `…_clipping_schema.sql` | 5 tables, enums, indexes, FKs, RLS, grants, triggers, settings |
| 2 | `…_clipping_campaign_admin.sql` | Campaign admin RPCs + audit actions |
| 3 | `…_clipping_participation.sql` | Participation RPCs, code generation, rotate/remove |
| 4 | `…_clipping_submission.sql` | Submission + creator read RPCs, platform validation |
| 5 | `…_clipping_p5_review.sql` | Queue/detail/claim/release/reject/defer |
| 6 | `…_clipping_p6_views.sql` | `admin_clip_set_views` |
| 7 | `…_clipping_p7_rewards.sql` | `admin_clip_approve_clip` + campaign totals trigger |
| 8 | `…_clipping_p8_close_unlock.sql` | Stop/close/unlock + creator money helpers |
| 9 | `…_clipping_p9_withdrawals.sql` | `create_withdrawal_reservation` edits + helper |
| 10 | `…_clipping_p10_reporting.sql` | Report RPC + reconciliation findings (read-only) |
| 11 | `…_clipping_p11_realtime.sql` | Publication membership |
| 12 | none expected | Fixes only, each in its owning phase's migration |

> **Naming deviation, recorded after Phase 3 (§1.2).** The `clipping_p<N>_` infix specified in §1.3
> is not used by the applied migrations: they are `…_clipping_schema.sql`, `…_clipping_campaign_admin.sql`,
> `…_clipping_participation.sql`. They are deliberately **not** renamed — Phases 1 and 2 are already
> recorded under those names in `supabase_migrations.schema_migrations`, and renaming an applied
> migration causes the deploy script to re-apply it. Later phases should follow the established set
> rather than the infix. See `clipping-phase3-report.md` §6.

## 19. Dependency matrix

`●` = hard dependency (cannot start before). `○` = soft dependency (can start in parallel, must integrate before
the dependent phase's gate). Blank = none.

| Phase ↓ / depends on → | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 Schema/RLS | — | | | | | | | | | | | |
| 2 Campaign admin | ● | | | | | | | | | | | |
| 3 Participation/code | ● | ● | | | | | | | | | | |
| 4 Submission | ● | ● | ● | | | | | | | | | |
| 5 Review queue | ● | ● | ● | ● | | | | | | | | |
| 6 Set views | ● | ● | | | ● | | | | | | | |
| 7 Rewards/ledger | ● | ● | | ● | ● | ● | | | | | | |
| 8 Stop/close/unlock | ● | ● | ● | | | | ● | | | | | |
| 9 Withdrawals | | | | | | | ● | ● | | | | | |
| 10 Reporting | ● | ● | ● | ● | ● | ● | ● | ○ | | | |
| 11 Realtime | ● | ● | ● | ● | ● | ● | ● | | ● | | |
| 12 Hardening | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | — |

Notes on the soft edge: **Phase 10 can be built alongside Phase 9** because it reads money figures that Phase 8
already defined, but its `BalancesPage` locked column must integrate with Phase 9's expression before its gate.
**Phase 11 must follow Phase 10** so it publishes final statuses and labels.

## 20. Complete feature coverage matrix

Every requirement in `docs/clippingfeature.md` mapped to the phase that delivers it and the phase that proves it.
Coverage must be 50/50 with no gaps.

| # | Requirement | Built in | Proved in |
| --- | --- | --- | --- |
| 1 | 5 clipping tables with strict types, FKs and indexes | 1 | 1, 12 |
| 2 | RLS on all tables; creator own-rows, admin all | 1 | 1, 3, 4, 8, 12 |
| 3 | No direct creator DML on money/decision tables | 1 | 1, 4, 7, 12 |
| 4 | Platform default payout-per-1K settings | 1 | 1, 2 |
| 5 | Admin campaign CRUD with full configuration | 2 | 2 |
| 6 | Publish / pause (resume via publish) | 2 | 2, 3, 4 |
| 7 | Budget total, min threshold, max reward per clip | 2 | 2, 7 |
| 8 | No join when budget cannot pay | 3 | 3 |
| 9 | Creator browse of joinable campaigns with reasons | 3 | 3 |
| 10 | Join with unique 6-digit code (20 attempts) | 3 | 3 |
| 11 | My campaigns with copyable code | 3 | 3 |
| 12 | Code rotation with previous-code audit | 3 | 3 |
| 13 | Admin participant list + force removal (money-neutral) | 3 | 3 |
| 14 | Stop button visible but disabled until Phase 8 | 3 | 3 |
| 15 | Clip submission against a participation | 4 | 4 |
| 16 | Platform enum + per-platform URL validation | 4 | 4 |
| 17 | Platform must be a campaign target | 4 | 4 |
| 18 | Campaign-target / schedule enforcement at submit | 4 | 4 |
| 19 | Max clips per creator cap | 4 | 4 |
| 20 | Canonical URL + per-campaign duplicate rejection | 4 | 4 |
| 21 | Server-copied code snapshot at submission | 4 | 4, 5 |
| 22 | Creator clip list, history and review trail | 4 | 4, 5 |
| 23 | Admin queue with filters, search, sort, pagination | 5 | 5 |
| 24 | Soft claim / release (no audit rows) | 5 | 5 |
| 25 | Checklist items and derived outcome | 5 | 5, 6 |
| 26 | Reject with mandatory reason + optional note | 5 | 5 |
| 27 | Defer with mandatory note, stays pending | 5 | 5 |
| 28 | Manual valid-view setting with source note | 6 | 6 |
| 29 | Views are replaceable, bounded, claim-independent | 6 | 6 |
| 30 | No automatic view fetching or counting | 6, 12 | 6, 12 |
| 31 | Reward formula, numeric rounding, cap then threshold | 7 | 7 |
| 32 | Threshold zeroes small rewards, records the decision | 7 | 7 |
| 33 | Budget lock, check and rollback; no over-commitment | 7 | 7, 12 |
| 34 | One reward + one ledger row, idempotent | 7 | 7 |
| 35 | Reward created as LOCKED | 7 | 7, 8 |
| 36 | Balance before/after snapshots and audit trail | 7 | 7 |
| 37 | Creator stop campaign, per participation | 8 | 8 |
| 38 | Admin close campaign, all participants | 8 | 8 |
| 39 | Unlock writes no ledger row | 8 | 8 |
| 40 | Locked/unlocked/spendable creator helpers | 8, 9 | 8, 9 |
| 41 | Withdrawal availability subtracts locked money | 9 | 9, 12 |
| 42 | `available` returned in insufficient-balance failure | 9 | 9 |
| 43 | Campaign report, pending liability, per-platform | 10 | 10 |
| 44 | Four reconciliation findings | 10 | 10 |
| 45 | Audit/transaction/reconciliation human labels | 10 | 10 |
| 46 | 4 tables in `supabase_realtime` | 11 | 11 |
| 47 | Creator hook + admin invalidation registry extended | 11 | 11 |
| 48 | RLS-scoped realtime delivery | 11 | 11, 12 |
| 49 | Eight end-to-end journeys | 12 | 12 |
| 50 | Authorization sweep (27 RPCs × 5 identities) | 12 | 12 |

## 21. Ordering validation

The ordering is defensible under four independent tests:

1. **Data before behaviour.** Phase 1 creates every table, enum, constraint, RLS policy and grant. No later phase
   adds schema, so no later phase can be blocked by a missing migration.
2. **Producer before consumer.** Campaigns (2) → participation (3) → clips (4) → review (5) → views (6) → money
   (7) → unlock (8) → withdrawal (9) → reporting (10) → realtime (11) → proof (12). Each phase consumes only
   artefacts the previous phases produced.
3. **Money last among the creators.** The first function that can create money is in Phase 7, and every input it
   trusts was set deliberately in Phases 3–6. No earlier phase can create, lock or unlock money, so the risky
   surface is exercised by exactly one function.
4. **Proof last.** Each phase ships with growing regression coverage, but cross-phase invariants (money
   conservation, authorization matrix, eight journeys) can only be tested once every phase exists — hence Phase 12.

Rejected orderings, and why:

| Rejected order | Problem it creates |
| --- | --- |
| Review (5) before submission (4) | Queue built against fixtures, not real submissions |
| Rewards (7) before views (6) | Reward engine can run against a number nobody set |
| Unlock (8) before rewards (7) | Unlock has no locked money to release; untestable |
| Withdrawals (9) before unlock (8) | `locked_clips` is always 0; the subtraction is untested |
| Stop in Phase 3 with join | Half-wired stop with no money effect; §Phase 3 forbids it |
| Realtime (11) before reporting (10) | Pushes half-final labels and statuses |
| Close in Phase 2 with campaign CRUD | Close unlocks money before any reward exists |

## 22. MVP boundary and deferred enhancements

**In the MVP (Phases 1–12):** campaigns with configuration and lifecycle; creator browse/join with unique 6-digit
codes; clip submission with platform and URL validation; admin queue with claim, checklist, reject and defer;
manual valid-view recording; server-computed rewards with cap, threshold, budget enforcement and ledger credits;
locked earnings; creator stop and admin close as the only unlock paths; withdrawal availability that respects the
lock; campaign and creator reporting; four reconciliation findings; realtime on four tables; eight E2E journeys.

**Explicitly deferred (documented, not built):**

| Deferred item | Why deferred |
| --- | --- |
| Automated view counting / platform APIs / oEmbed | Requires platform integrations and credentials; manual verification is the MVP's contract |
| Automatic approval of passed clips | Removes the human judgement the specification makes central |
| Bulk actions (approve/reject many, remove many) | Needs a different safety model (preview, undo) |
| Campaign comparison, leaderboards, rankings | Reporting beyond a single campaign's truth |
| Scheduled / emailed reports and CSV/PDF export | Delivery concerns, not money concerns |
| Reconciliation auto-repair | Findings must report; repair belongs to audited tools |
| Multi-currency, fees, taxes, minimum payout | Financial scope beyond the existing withdrawal model |
| Campaign budgets being funded/refunded from a wallet | There is no clipping wallet by design |
| Extending `ends_at` to re-open a campaign | Undermines the irreversibility model |
| Sub-account / team campaigns, multi-admin queues | Organizational scope |
| Any automated ownership or authenticity check | Out of scope permanently for this feature |

## 23. Global Definition of Done (whole feature)

The Clipping feature is complete when **all** of the following hold:

- [ ] All 12 phases' completion gates passed, in order, with a phase report for each.
- [ ] 12 migrations applied cleanly in order; no manual database fixes were needed.
- [ ] 27 clipping RPCs exist, all `security definer` with `set search_path = public`, all with explicit grants and
      `{ok, ...}` responses.
- [ ] Money spine holds: only Phase 7 creates, only Phase 8 unlocks (without ledger writes), only Phase 9
      withdraws.
- [ ] Seven money invariants verified on populated fixtures; zero paise drift.
- [ ] Authorization sweep passes for all 27 RPCs × 5 caller identities.
- [ ] All 50 specification requirements implemented and covered by at least one test.
- [ ] All 14 existing SQL suites, `clipping_regression.sql`, the full Vitest suite, all existing Playwright specs
      and the 8 journeys are green; `typecheck`, `lint`, `build` are green.
- [ ] No existing spec, suite or RPC signature was modified to accommodate clipping, except the documented additive
      `available` field in `create_withdrawal_reservation`.
- [ ] `docs/architecture.md`, `docs/adminarchitecture.md` and `docs/adminfeatures.md` updated.
- [ ] No dishonest user-facing claim about automation, verification or availability.

## 24. Document control

| Field | Value |
| --- | --- |
| Document | `docs/clippingphase.md` |
| Purpose | Dependency-ordered implementation plan for the Clipping feature |
| Authoritative WHAT | `docs/clippingfeature.md` |
| Architecture references | `docs/architecture.md`, `docs/adminarchitecture.md`, `docs/adminfeatures.md`, `docs/adminphase.md` |
| Phases | 12, strictly ordered, each with 18 subsections + completion gate + readiness handoff |
| RPCs introduced | 27 clipping RPCs + 1 modified withdrawal RPC |
| Migrations | 12 |
| Source-of-truth priority | running code → migrations → financial/business logic → verified feature inventory → documentation |
| Conflict rule | If code contradicts this document, **the document is updated** to match verified reality before work continues |
| Status | Draft for review — no implementation authorised until approved |

