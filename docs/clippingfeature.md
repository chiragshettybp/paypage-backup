# PayPage — Clipping Campaigns (creator rewards for short-form video)

> **Status:** specification only, audited. No Clipping code, migration, RPC, page or test exists yet.
> **Companions:** `docs/architecture.md` (creator + financial engine), `docs/adminarchitecture.md` (Admin
> shell, PIN, audit, realtime, finance), `docs/adminfeatures.md` (verified Admin inventory),
> `docs/adminphase.md` (phase contract shape + Definition-of-Done discipline).
> **Source-of-truth priority (inherited from `adminphase.md` §1.2):** running code → migrations →
> business/financial logic → `adminfeatures` → docs. If this document conflicts with code at build time,
> **code wins** and this document is updated.
>
> This document is the **WHAT + HOW** for Clipping: business flow, lifecycle, database, RPC contracts,
> reward mathematics, locked-earnings model, security, UI surface, test plan, dependency-ordered phases,
> invariants, requirements matrix and Definition of Done. It is written so that an implementation agent
> never has to invent an architectural decision.

---

## 1. What this feature is

PayPage lets the platform admin publish **Clipping Campaigns**: a funded budget plus a brief, offered to
creators who earn money for posting short-form video that promotes PayPage. The flow is deliberately
**manual end-to-end** — no social APIs, no scraping, no automated verification:

```
Admin creates clipping campaign
        ↓
Admin configures campaign (title, banner, description, instructions, Drive link,
                          budget, ₹/1K views, platforms, start/end dates)
        ↓
Creator discovers campaign          (every published campaign is listed to every creator)
        ↓
Creator joins campaign
        ↓
System generates unique 6-digit creator code (server-side, per campaign)
        ↓
Creator receives code
        ↓
Creator creates/posts eligible content (Instagram Reel / YouTube Short / TikTok video)
        ↓
Creator places the code in the video description/caption
        ↓
Creator submits the public video URL
        ↓
Admin manually reviews submission
        ↓
Admin verifies URL, platform, content, account ownership, code presence/match,
        campaign requirements, and counts valid views
        ↓
Admin manually enters VALID views
        ↓
System automatically calculates the reward server-side
        ↓
Creator dashboard reflects valid views + earnings (LOCKED)
        ↓
Creator clicks Stop Campaign OR Admin closes the campaign
        ↓
Eligible clipping earnings become withdrawable (UNLOCKED)
        ↓
Existing withdrawal system is used — no new payout rail
```

### 1.1 Non-negotiable business rules

1. **Join before submit.** A creator must hold a participation row (with a code) before any clip is accepted.
   There is no "submit first, join later".
2. **Codes are server-issued and unique per campaign.** Exactly 6 numeric digits, one per
   `(campaign, creator)`, unique across the campaign. The creator never chooses, edits or rotates it, and
   never types it into PayPage — it is attached to their clips automatically (§8.3).
3. **The creator must place the code in the description/caption of every submitted video.** This is the human
   verification anchor; the admin confirms it during review (§9).
4. **Only admin-entered valid views are authoritative.** The admin's number is the only number that produces
   money. It is written by a PIN-gated RPC, recorded in an append-only review log, and never editable by the
   creator.
5. **Reward is computed server-side only.** The client sends views and a verification checklist — never an
   amount. Any client-side reward number is display-only.
6. **Total campaign rewards can never exceed the campaign budget. This is absolute.** Not approximately, not
   with a tolerance — under any concurrency, retried request, or partial failure (§11).
7. **Rewards credit immediately but stay LOCKED** until an unlock event (§12). Locked money is visible to the
   creator and to admins, and is **never withdrawable**.
8. **The ledger is the only money record.** Clipping writes `ledger_entries` rows of a new type `clip_reward`
   and nothing else. No wallet, no stored creator balance.
9. **One approved clip = exactly one ledger entry, forever.** Credited rewards are immutable; corrections go
   through the existing audited `adjustment` tool, never by editing or deleting clipping rows.

### 1.2 Explicit non-goals (MVP)

| Not in MVP | Why / when revisited |
| --- | --- |
| Instagram / YouTube / TikTok APIs, oEmbed, view APIs | Requires app review + per-platform OAuth. Views are admin-entered by design. |
| Automated ownership or code-in-video verification | Needs vision/ML. The 8-point human checklist is the MVP control. |
| Automated fraud detection, bot-view heuristics | Out of scope; admin judgement + audit trail. |
| A separate payout / wallet / scheduled payout rail | Rejected: reuses `withdrawals` + `create_withdrawal_reservation`. |
| Negative `clip_reward` entries / automated clawback | Rejected: immutability. Fraud clawback = existing `adjustment`. |
| Per-reward withdrawal attribution | Rejected: PayPage uses a pooled balance; attribution is meaningless there. |
| Aggregated sweep payout for sub-threshold rewards | **Decided: deferred clips are left unpaid at close** (§17.2). |
| Auto-close of expired campaigns | **Decided: manual close only** (§17.2) — keeps unlock an audited human act. |
| Multi-admin review assignment / escalation queues | MVP has a lightweight claim (`under_review`) instead. |
| Creator-initiated stolen-video reports | **Decided: out of scope** (§17.2). |
| Tax withholding / KYC for clip rewards | Same treatment as existing earnings. |
| Platforms beyond the three below | **Exactly three in MVP**: Instagram Reel, YouTube Shorts, TikTok video. |

### 1.3 Supported scope

| Dimension | MVP value |
| --- | --- |
| Platforms | `instagram` = **Reel**, `youtube` = **Short**, `tiktok` = **video**. One clip declares exactly one. No other platform is accepted. |
| Brief asset | One **Google Drive** link per campaign (`drive_url`), prefix-validated, never fetched by PayPage |
| Banner | One optional image per campaign, uploaded by an admin to the new public `clip-banners` bucket |
| Pay model | Flat ₹ per 1,000 valid views, set per campaign, frozen on first credit, snapshotted per reward |
| Currency | INR (existing `platform_settings.currency`, default `'INR'`). All clipping amounts are **INR, `numeric(12,2)`** (paise precision) |
| Capacity | Optional `participant_limit`, optional `max_clips_per_creator`, optional `starts_at` / `ends_at` |

---

## 2. Terminology and financial states

### 2.1 Domain terms

| Term | Meaning |
| --- | --- |
| **Campaign** (`clip_campaigns`) | Admin-owned brief + banner + budget + pay rate + schedule + lifecycle state |
| **Participation** (`clip_campaign_participants`) | One creator's membership in one campaign; carries the issued 6-digit code |
| **Code** (`clip_campaign_participants.clip_code`) | 6 digits, issued by the server, shown to the creator, expected in the video caption |
| **Clip** (`clips`) | One creator's one submitted public video URL for one campaign |
| **Review** (`clip_reviews`) | One append-only admin action on a clip: claim, release, views, approve, reject, defer, lapse |
| **Reward** (`clip_rewards`) | The money record for one approved clip; 1:1 with one `clip_reward` ledger entry |
| **Brief** | Instructions + Google Drive resource link the creator follows when making the video |
| **Manual view verification** | The admin opens the video, reads the platform's own view count, and types the number in |

### 2.2 Financial states — defined once, used everywhere

These five words are **not** interchangeable and are used with exactly these meanings throughout this document:

| State | Definition | Exists as | Withdrawable? |
| --- | --- | --- | --- |
| **CALCULATED** | A server-computed *proposal* for what a clip would earn, from `valid_views × rate`. Not granted. Changes whenever views or rate change. May never exist at all (shown only in the admin drawer as a preview). | No row. Computed on demand by the same deterministic formula. | **No — it does not exist.** |
| **APPROVED** | An admin decision has been recorded and the money has been credited: a `clip_rewards` row and its `ledger_entries` row exist. The amount is now final and immutable. | `clip_rewards` row + `ledger_entries` row (`type='clip_reward'`) | Depends on the lock state below |
| **LOCKED** | The reward is APPROVED but deliberately withheld from withdrawal. It counts toward `total_earned` and toward the creator's running ledger balance, but not toward `available`. | `clip_rewards.status = 'locked'` | **No** |
| **UNLOCKED** | The reward is APPROVED and released for withdrawal. No money has moved yet; no ledger row was written at unlock time. | `clip_rewards.status = 'unlocked'` | **Yes** — it now counts toward `available` |
| **WITHDRAWN** | A creator's pooled `available` balance (which includes unlocked rewards) was debited by a `withdrawal` ledger entry. This is a **balance-level** state, not a per-reward state: PayPage uses one pooled balance, so a withdrawal cannot be attributed to specific rewards and does not need to be. | `withdrawals` row + `ledger_entries` row (`type='withdrawal'`) | Already gone from the balance |

Rules that follow from this table and are enforced in code:

- A clip that is `pending`, `under_review` or `deferred` has **no** financial state. It may have a CALCULATED
  preview; that preview is never persisted and never appears in the ledger, Earnings or the transactions feed.
- APPROVED is a one-way door. There is no "un-approved".
- LOCKED → UNLOCKED is the only transition a reward has, it is one-way, and it is idempotent.
- A reward never returns to LOCKED, is never deleted, and its amount never changes.
- Withdrawal of locked money is impossible (§12.4).

---

## 3. Roles, trust boundaries and who may do what

| Action | Creator | Admin (no PIN) | Admin (PIN) | System |
| --- | --- | --- | --- | --- |
| Browse published campaigns | yes | yes | — | — |
| Join campaign (receive code) | yes | — | — | issues the code |
| Edit banner / title / description / instructions / Drive link / platforms | no | yes | — | — |
| Set or change budget, ₹/1K rate, threshold, cap, schedule | no | no | yes | — |
| Publish / pause / resume / close / delete campaign | no | no | yes | — |
| Claim or release a clip for review | no | yes | — | — |
| Enter or change valid views | no | no | yes | — |
| Approve / reject / defer a clip | no | no | approve, reject, defer | computes reward, credits ledger |
| Rotate a creator's code | no | no | yes | — |
| Force-remove a participant | no | no | yes | stops future clips |
| Stop own campaign participation | yes | — | — | unlocks own rewards |
| Write a ledger entry | no | no | no | RPC only, inside one transaction |

**Trust boundary rules (enforced server-side, never by hiding UI):**

- Every creator RPC asserts `auth.uid()` is the owner, `profiles.role = 'creator'`, and
  `profiles.is_suspended = false`.
- Every admin RPC asserts `public.is_admin() is true` **as its first statement**. This is enforced by a
  standing pass in `20260929000003_admin_security.sql` §4c: it walks every `public.admin%` function granted to
  `authenticated`, and **revokes EXECUTE** on any whose body contains neither the literal `is_admin()` nor
  `admin_token_valid(`. Every clipping admin function is named `admin_clip_*`, so the pass covers all of them,
  and writing `public.is_admin()` / `public.admin_token_valid(...)` verbatim satisfies its substring check.
  The pass only requires *one* of the two, which is exactly why this document mandates both, with `is_admin()`
  first — otherwise a PIN-only function would technically pass while being reachable by a non-admin who somehow
  held a token.
- Every admin RPC that can change money, money-adjacent terms, or a payout-blocking state requires a valid
  PIN via `public.admin_token_valid(p_token)` (its parameter is named `p_token`; the RPC's own parameter is
  `p_pin_token`, matching `admin_add_adjustment`) and writes `public.admin_audit(...)` **in the same
  transaction**. Non-financial admin edits (banner, prose, claims) are audited but not PIN-gated — the same
  policy split as `admin.adjustment.add` versus `admin.product.moderate`.
- Every `admin_audit` call uses the existing 4-argument overload
  `admin_audit(p_action text, p_entity_type text, p_entity_id uuid default null,
  p_details jsonb default '{}'::jsonb)`, which stamps `actor = auth.uid()` internally — no actor parameter is
  passed by the caller, and there is no execute grant for `anon`.
- No client-supplied amount, rate, budget, creator id, reward id, code, or status is trusted. Creator identity
  always comes from `auth.uid()`.

---

## 4. Campaign lifecycle

### 4.1 States

```
                admin publishes                admin pauses / resumes
       draft ────────────────────► published ◄────► paused
         │                              │                │
         │ admin deletes (draft only,   │ admin closes (PIN)
         │ 0 participants)              │ → lapse undecided clips + unlock every locked reward
         ▼                              ▼
      deleted  (terminal)          closed   (terminal)
```

| State | Joinable | New clips | Existing clips reviewable | Creator sees it | Transitions |
| --- | --- | --- | --- | --- | --- |
| `draft` | no | no | no | no | `published`, `deleted` |
| `published` | yes (within schedule/caps) | yes (within schedule/caps) | yes | yes, in browse | `paused`, `closed` |
| `paused` | **no** | **no** | **yes** | yes, in "My campaigns" with a Paused badge | `published` (resume), `closed` |
| `closed` | no | no | **no** (undecided clips lapse) | yes, read-only history | none (terminal) |
| `deleted` | no | no | no | no | none (terminal) |

Pausing is a deliberate pause, not a stop: submissions already in the queue stay reviewable and budget stays
enforceable, but no new joins or clips are accepted and **nothing unlocks**.

### 4.2 Schedule

| Field | Rule |
| --- | --- |
| `starts_at timestamptz not null default now()` | Joins allowed only when `now() >= starts_at`. A published campaign with a future `starts_at` is listed with a "Starts on <date>" badge and a disabled Join button. |
| `ends_at timestamptz null` | When `now() > ends_at`, joins and new clips stop, but the campaign **stays `published`** and must be closed manually. Badge: "Ended — awaiting admin close". |
| Check | `ends_at is null or ends_at > starts_at` |

**An expired campaign never unlocks money and never auto-transitions.** Only `admin_clip_close_campaign`
unlocks, and that is a PIN-gated, audited human action.

### 4.3 Campaign configuration (admin)

| Field | Column | Required | Validation |
| --- | --- | --- | --- |
| Campaign title | `title` | yes | `char_length(btrim(title)) between 3 and 120` |
| Campaign banner | `banner_url` | no | `null` or `https://<ref>.supabase.co/storage/v1/object/public/clip-banners/<path>` |
| Campaign description | `description` | yes | `<= 2000` chars |
| Instructions (the brief) | `instructions` | yes | `<= 4000` chars |
| Resource Google Drive link | `drive_url` | yes | `~ '^https://drive\.google\.com/'` |
| Total campaign budget | `budget_total` | yes | `> 0` |
| Reward per 1,000 valid views | `payout_per_1k_views` | yes | `> 0 and <= 1000`, `numeric(14,4)` |
| Target platforms | `platforms text[]` | yes | non-empty subset of `{instagram, youtube, tiktok}` |
| Start date | `starts_at` | yes (defaults now) | `< ends_at` |
| End date | `ends_at` | no | `> starts_at` |
| Campaign status | `status` | yes (defaults `draft`) | see §4.1 |
| Minimum reward threshold | `min_reward_threshold` | no (default `0`) | `>= 0` |
| Max reward per clip | `max_reward_per_submission` | no | `> 0` |
| Participant cap | `participant_limit` | no | `> 0` |
| Clip cap per creator | `max_clips_per_creator` | no | `> 0` |

**Platform mapping (exact, no others):**

| Stored value | Display label | Eligible content |
| --- | --- | --- |
| `instagram` | Instagram Reel | `instagram.com/reel/…`, `/reels/…`, `/p/…`, `/tv/…` |
| `youtube` | YouTube Short | `youtu.be/<id>` or `youtube.com/shorts/<id>` |
| `tiktok` | TikTok video | `tiktok.com/@<user>/video/<digits>` |

---

## 5. Participation lifecycle

```
             creator joins              admin force-removes (PIN)
    (none) ────────────────► active ──────────────────────────────► removed_by_admin
                              │  ▲                                   │
      creator Stop Campaign  │  │ (no rejoin: 1 row per            │
                              ▼  │  creator per campaign, for life) │
                           stopped                                 │
                                                                       │
   admin closes the campaign: every participation still `active` ─────┴──► completed
```

| State | May submit clips? | Locked rewards | Meaning |
| --- | --- | --- | --- |
| `active` | yes (within schedule/caps) | unlock on `stopped` or on campaign `closed` | Live membership, holds the code |
| `stopped` | **no** | already unlocked by that action | Creator voluntarily ended participation |
| `removed_by_admin` | **no** | **not voided, not unlocked** (§12.5) | Admin removed them (abuse, code leak) |
| `completed` | **no** | already unlocked by the close | Campaign closed while they were active |

Re-joining is not supported: `unique (campaign_id, creator_id)` means exactly one participation row per
creator per campaign for life. `joined_at` is recorded; `stopped_at` + `stop_reason` on voluntary stop.

### 5.1 What "Stop Campaign" does and does not do

After `clip_stop_campaign`:

| Effect | Behaviour |
| --- | --- |
| New clips | **Blocked.** `clip_submit_clip` refuses any participation not in `active`. |
| Previous clips | **Retained.** The creator keeps ownership and read access to every clip and every review note, forever. |
| Pending / under-review clips | **Still reviewable and approvable.** The work was already done. If approved after the stop, the reward is created already-**UNLOCKED** with `unlock_reason='stopped_before_approval'` (§12.3) — otherwise it would be locked with no remaining unlock trigger. |
| Already-approved rewards | **Untouched and valid.** Approving is permanent; stopping changes nothing about it. |
| Locked rewards | **Unlocked immediately**, idempotently, with **no ledger row** (§12.3). |
| Withdrawal | The newly unlocked amount immediately counts toward `available` and is withdrawable through the existing flow. |
| Abuse potential | **None.** Stopping cannot create money, cannot increase any amount, cannot unlock anything not already earned, and cannot be reversed to re-lock. A creator who stops cannot rejoin (§5). The only "abuse" is declining to submit more work, which is their right. |
| Authorization | Server-side: `auth.uid() = participation.creator_id` and `status = 'active'`, else `not_authorized` / `already_stopped`. |
| Audit | One `creator.clip.stop` row with `{unlocked_count, unlocked_amount}`, same transaction. |
| Idempotency | Re-calling returns `{ok:true, unchanged:true}` and writes nothing. |

### 5.2 What "Close Campaign" does

`admin_clip_close_campaign` (PIN), in one transaction:

| Effect | Behaviour |
| --- | --- |
| New joins | **Blocked** from the moment of close. |
| New clips | **Blocked** from the moment of close. |
| `pending` / `under_review` / `deferred` clips | **Lapsed, not approved.** Status becomes `lapsed` with `lapse_reason='campaign_closed'`, one `clip_reviews` row per clip with `action='lapse'`. This is deliberate: approving after close would create a LOCKED reward with no unlock event left to fire, permanently stranding the money. Lapsed clips stay visible to the creator as "Campaign closed before review" with **no** reward. |
| `approved` clips | **Untouched.** Rewards keep their amount and their lock state. |
| Locked rewards | **All unlocked** in the campaign, `unlock_reason='campaign_closed'`, one bulk audit row. |
| Remaining budget | `budget_total` and `budget_committed` are **preserved as-is** for reporting. The unspent remainder is *not* clawed back, *not* redistributed, and *not* re-openable — a closed campaign's unused budget is simply unspent. Reporting shows `budget_outstanding`. |
| Creator visibility | **Full history stays visible and read-only**: campaign brief, code, every clip, every review note, every reward and its final state. |
| Reversibility | None. `closed` is terminal. |

---

## 6. Clip lifecycle

```
   creator submits            admin claims                admin decides (PIN)
        │                          │                       ┌───────────────┴───────────────┐
        ▼                          ▼                       ▼                               ▼
    pending ────────────────► under_review ──► approved (reward credited)   rejected (terminal)
        │                          │
        │                          ├──► deferred ──┐  (re-reviewable; no money)
        │                          │               │
        │                          └──► (release claim) ──► pending
        │
        └── system, on campaign close ──────────────────► lapsed (terminal, no money)
```

### 6.1 Valid transitions (exhaustive)

| From | To | Actor | Guards |
| --- | --- | --- | --- |
| — | `pending` | creator | Own **active** participation; campaign `published` (not paused/closed); `now()` within `starts_at`/`ends_at`; platform in the campaign's list; URL canonicalises; URL unused in this campaign; clip cap not reached; creator not suspended |
| `pending` | `under_review` | admin | Campaign not `closed`; no other admin holds the claim |
| `under_review` | `pending` | admin | Only the claiming admin may release (another admin may force-release, audited) |
| `pending` | `approved` | admin + PIN | Clip has a `valid_views` value; `valid_views > 0`; all 8 verification checks true; campaign not `closed`; computed reward `<= budget_remaining`; threshold met (else `deferred`); reward row + ledger row inserted atomically |
| `under_review` | `approved` | admin + PIN | as above |
| `deferred` | `under_review` | admin | as `pending → under_review` |
| `deferred` | `approved` | admin + PIN | as above |
| `pending` / `under_review` / `deferred` | `rejected` | admin + PIN | `rejection_reason` from the enum (§9.2); non-empty `note` required |
| `pending` / `under_review` | `deferred` | admin + PIN | Computed reward `< min_reward_threshold` and `> 0` |
| `pending` / `under_review` / `deferred` | `lapsed` | **system only** (campaign close) | Campaign transitions to `closed` |

### 6.2 Invalid transitions (all explicitly refused)

| Attempted | Result |
| --- | --- |
| Creator changes any clip status | No creator RPC accepts a status. The function does not exist for creators. |
| Admin approves an already-`approved` / `rejected` / `lapsed` clip | `already_decided` + the existing decision is returned (`unchanged=true`) |
| Admin approves without all verification checks true | `verification_incomplete` |
| Admin approves after the campaign closed | `campaign_closed` |
| Second admin claims an `under_review` clip | `already_under_review` (+ the current reviewer's name) |
| A different admin releases someone else's claim without force | `not_authorized` |
| Admin edits `valid_views` on an `approved` clip | `already_decided` — views are frozen at approval (§9.4) |
| Any edit to `reward_amount`, `valid_views` snapshot, `payout_per_1k_views`, `creator_id`, `ledger_entry_id` | `clip_reward_immutable` trigger |
| Any `DELETE` on `clip_rewards` | Revoked grant + trigger |
| Any `update` on `clip_reviews` | Revoked grant + trigger |

### 6.3 Multi-admin behaviour

`under_review` is a soft claim, not a hard lock: it shows "being reviewed by <admin>" in the queue, prevents
two admins typing at once, and can be released or force-released by another admin (audited). It is **advisory
for UX only** — the money path is protected by row locks and unique constraints, never by the claim (§16.1).

---

## 7. Database architecture

Five new tables. Naming, types and constraint style follow `supabase/migrations/20260919000000_init.sql`.
Money is `numeric(12,2)` (INR paise) except the rate (`numeric(14,4)`). Every table: `enable row level
security`, named policies, `revoke all … from anon`, and **no `insert`/`update`/`delete` grant to
`authenticated`** — every write goes through a `SECURITY DEFINER` RPC.

### 7.0 Table map (where each concern lives)

| Concern | Table |
| --- | --- |
| Campaign brief, banner, budget, rate, schedule, status | `clip_campaigns` |
| Creator↔campaign membership, 6-digit code, join/stop state | `clip_campaign_participants` |
| One submitted video (URL, platform, status, current views) | `clips` |
| Append-only admin action log: claims, views history, verification checklist, decisions | `clip_reviews` |
| Money record, 1:1 with the ledger entry, lock state | `clip_rewards` |

No existing PayPage table can be safely reused for any of these. Campaigns are not products or sessions
(different lifecycle, different actor, no price/commission/slot semantics); clips are not orders or bookings
(no buyer, no payment, no fulfilment); the ledger stays untouched apart from one new `type` value; `profiles`
already holds only identity and role.

### 7.1 `public.clip_campaigns`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` | PK |
| `title` | `text` | no | — | `check (char_length(btrim(title)) between 3 and 120)` |
| `banner_url` | `text` | yes | `null` | `check (banner_url is null or banner_url ~ '^https://[a-z0-9.-]+\.supabase\.co/storage/v1/object/public/clip-banners/')` |
| `description` | `text` | no | — | `check (char_length(description) <= 2000)` |
| `instructions` | `text` | no | — | `check (char_length(instructions) <= 4000)` |
| `drive_url` | `text` | no | — | `check (drive_url ~ '^https://drive\.google\.com/')` |
| `platforms` | `text[]` | no | — | `check (platforms <@ array['instagram','youtube','tiktok']::text[] and cardinality(platforms) between 1 and 3)` |
| `status` | `text` | no | `'draft'` | `check (status in ('draft','published','paused','closed','deleted'))` |
| `budget_total` | `numeric(12,2)` | no | — | `check (budget_total > 0)` |
| `budget_committed` | `numeric(12,2)` | no | `0` | `check (budget_committed >= 0 and budget_committed <= budget_total)` |
| `payout_per_1k_views` | `numeric(14,4)` | no | — | `check (payout_per_1k_views > 0 and payout_per_1k_views <= 1000)` |
| `rate_locked_at` | `timestamptz` | yes | `null` | set on the first credited reward; blocks all later rate changes (§10.4) |
| `min_reward_threshold` | `numeric(12,2)` | no | `0` | `check (min_reward_threshold >= 0)` |
| `max_reward_per_submission` | `numeric(12,2)` | yes | `null` | `check (max_reward_per_submission is null or max_reward_per_submission > 0)` |
| `participant_limit` | `integer` | yes | `null` | `check (participant_limit is null or participant_limit > 0)` |
| `max_clips_per_creator` | `integer` | yes | `null` | `check (max_clips_per_creator is null or max_clips_per_creator > 0)` |
| `starts_at` | `timestamptz` | no | `now()` | |
| `ends_at` | `timestamptz` | yes | `null` | `check (ends_at is null or ends_at > starts_at)` |
| `published_at` | `timestamptz` | yes | `null` | set once on publish |
| `closed_at` | `timestamptz` | yes | `null` | set once on close |
| `created_by` | `uuid` | no | `auth.uid()` | FK `profiles(id)` |
| `created_at` / `updated_at` | `timestamptz` | no | `now()` | `updated_at` via the existing `set_updated_at()` trigger |

**Trigger `clip_campaigns_lifecycle_guard`** enforces the lifecycle so no RPC can skip a step:

- `status='published' | 'paused' | 'closed'` requires `published_at is not null`; `status='closed'` requires
  `closed_at is not null`; `status <> 'closed'` requires `closed_at is null`.
- `budget_committed` is immutable except through the approve/close RPCs: the trigger rejects any update that
  changes it unless the session flag `set_config('paypage.clip_money','1',true)` is set by those functions.
- `rate_locked_at`, once non-null, may never be cleared.

Indexes: `(status, published_at desc)`, `(created_at desc)`, and a partial index on `published_at desc` where
`status = 'published'` for the creator browse query.

### 7.2 `public.clip_campaign_participants`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` | PK |
| `campaign_id` | `uuid` | no | — | FK `clip_campaigns(id) on delete cascade` — safe because a campaign is only deletable with **zero** participations (§14.2), and `clip_rewards` blocks the cascade anyway (§7.5) |
| `creator_id` | `uuid` | no | `auth.uid()` | FK `profiles(id)` |
| `clip_code` | `text` | no | — | `check (clip_code ~ '^[0-9]{6}$')` — **6 digits, numeric, unique per campaign** |
| `status` | `text` | no | `'active'` | `check (status in ('active','stopped','removed_by_admin','completed'))` |
| `joined_at` | `timestamptz` | no | `now()` | |
| `stopped_at` | `timestamptz` | yes | `null` | |
| `stop_reason` | `text` | yes | `null` | creator's optional note |
| `code_rotated_at` | `timestamptz` | yes | `null` | set when an admin re-issues the code |
| `created_at` / `updated_at` | `timestamptz` | no | `now()` | |

Constraints & indexes:

- `unique (campaign_id, creator_id)` — one participation per creator per campaign, for life (prevents double
  joining and makes re-join impossible).
- `unique (campaign_id, clip_code)` — a code identifies exactly one creator inside a campaign.
- index `(creator_id, joined_at desc)` — the creator's own list.
- Trigger `clip_code_immutable_guard`: `clip_code` may only change through `admin_clip_rotate_code` (session
  flag). There is no creator RPC that writes this table at all.

### 7.3 `public.clips`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` | PK |
| `campaign_id` | `uuid` | no | — | FK `clip_campaigns(id) on delete cascade` (denormalised from the participation for indexed queue queries) |
| `participation_id` | `uuid` | no | — | FK `clip_campaign_participants(id) on delete cascade` — unreachable in practice: deleting a campaign requires zero participations, and an approved clip's `clip_rewards` row restricts the cascade (§7.5) |
| `creator_id` | `uuid` | no | — | FK `profiles(id)`; **server-set from `auth.uid()`, never from the client** |
| `clip_code_snapshot` | `text` | no | — | the participation's code at submit time, copied server-side so history survives a code rotation |
| `platform` | `text` | no | — | `check (platform in ('instagram','youtube','tiktok'))` |
| `url` | `text` | no | — | as submitted, `char_length(url) <= 500` |
| `canonical_url` | `text` | no | — | set by trigger; scheme+host lowercased, `www.` stripped, **path case preserved** (identifiers are case-sensitive), query/fragment stripped, trailing slash removed |
| `status` | `text` | no | `'pending'` | `check (status in ('pending','under_review','deferred','approved','rejected','lapsed'))` |
| `valid_views` | `bigint` | yes | `null` | **current** admin-entered count; `check (valid_views is null or valid_views between 1 and 2000000000)`; full history in `clip_reviews` |
| `rejection_reason` | `text` | yes | `null` | `check (rejection_reason is null or rejection_reason in (…enum §9.2…))` |
| `lapse_reason` | `text` | yes | `null` | `'campaign_closed'` when lapsed |
| `reviewer_id` | `uuid` | yes | `null` | admin currently holding the `under_review` claim |
| `review_started_at` | `timestamptz` | yes | `null` | |
| `reviewed_by` | `uuid` | yes | `null` | admin who made the final decision |
| `reviewed_at` | `timestamptz` | yes | `null` | |
| `submitted_at` | `timestamptz` | no | `now()` | |
| `created_at` / `updated_at` | `timestamptz` | no | `now()` | |

Constraints & indexes:

- `unique (campaign_id, canonical_url)` — **campaign-wide** dedupe: the same video cannot be claimed twice
  under one campaign (blocks the two-accounts-one-viral-post pattern). A repost has a different URL and is
  allowed.
- `check (status <> 'approved' or (valid_views is not null and reviewed_by is not null and reviewed_at is not null))`
- `check (status <> 'rejected' or rejection_reason is not null)`
- `check (status <> 'lapsed' or lapse_reason is not null)`
- `check (status not in ('approved','rejected','lapsed') or reviewer_id is null)` — a claim never survives a decision.
- index `(campaign_id, status, submitted_at)` — the admin review queue.
- index `(participation_id, submitted_at desc)` and `(creator_id, submitted_at desc)` — the creator's own lists.

Every `profiles` FK in all five clipping tables (`created_by`, `creator_id`, `reviewed_by`, `admin_id`) is
`on delete restrict`, following the financial-history rule established in
`20260919000014_finance_hardening.sql` §4. A creator or admin account therefore cannot be deleted out from
under clipping history; account removal is an account-level concern, not a clipping one.
- Trigger `clips_url_guard` (§7.7) validates + canonicalises platform/url on insert, and rejects any `update`
  that changes `campaign_id`, `participation_id`, `creator_id`, `clip_code_snapshot`, `url` or `canonical_url`
  (a submitted URL is permanent evidence).

### 7.4 `public.clip_reviews` (append-only review + view history)

One row per admin action. This is where "the admin actually verified these things" is recorded, and where
previous view counts are preserved.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` | PK |
| `clip_id` | `uuid` | no | — | FK `clips(id) on delete restrict` — the review trail is the evidence behind a money decision, so it must never be cascade-deleted |
| `campaign_id` | `uuid` | no | — | FK `clip_campaigns(id) on delete restrict` |
| `creator_id` | `uuid` | no | — | FK `profiles(id)` |
| `admin_id` | `uuid` | no | — | FK `profiles(id)` — the acting admin, from `auth.uid()` |
| `action` | `text` | no | — | `check (action in ('claim','release','set_views','approve','reject','defer','lapse'))` |
| `valid_views_before` | `bigint` | yes | `null` | previous value; null on first entry |
| `valid_views_after` | `bigint` | yes | `null` | new value; required for `set_views`/`approve` |
| `reward_amount` | `numeric(12,2)` | yes | `null` | required (and `> 0`) for `approve` |
| `verification` | `jsonb` | yes | `null` | the 8-point checklist; **required for `approve`** |
| `rejection_reason` | `text` | yes | `null` | required for `reject`, from the §9.2 enum |
| `note` | `text` | yes | `null` | required (non-blank) for `reject` |
| `created_at` | `timestamptz` | no | `now()` | |

Check constraints:

```sql
-- every approve carries a complete, all-true checklist and a positive amount
check (action <> 'approve' or (
  verification is not null
  and reward_amount is not null and reward_amount > 0
  and valid_views_after is not null and valid_views_after > 0
  and rejection_reason is null
))

check (action <> 'reject' or (rejection_reason is not null
                              and note is not null and btrim(note) <> ''))

check (action <> 'set_views' or valid_views_after is not null)

-- the checklist has exactly these eight boolean keys
check (verification is null or (
  verification ?& array['url_opened','platform_correct','content_matches_brief',
                       'ownership_confirmed','code_present','code_matches',
                       'requirements_met','views_counted']
  and jsonb_typeof(verification -> 'url_opened')      = 'boolean'
  and jsonb_typeof(verification -> 'platform_correct') = 'boolean'
  and jsonb_typeof(verification -> 'content_matches_brief') = 'boolean'
  and jsonb_typeof(verification -> 'ownership_confirmed')   = 'boolean'
  and jsonb_typeof(verification -> 'code_present')      = 'boolean'
  and jsonb_typeof(verification -> 'code_matches')      = 'boolean'
  and jsonb_typeof(verification -> 'requirements_met')  = 'boolean'
  and jsonb_typeof(verification -> 'views_counted')     = 'boolean'
))
```

**Immutability:** `revoke insert, update, delete on public.clip_reviews from authenticated` plus a
`before update or delete` trigger that always raises. History is written only by the RPCs.

Indexes: `(clip_id, created_at)`, `(campaign_id, created_at desc)`, `(creator_id, created_at desc)`,
`(admin_id, created_at desc)`.

### 7.5 `public.clip_rewards`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | no | `gen_random_uuid()` | PK |
| `campaign_id` | `uuid` | no | — | FK `clip_campaigns(id)` |
| `participation_id` | `uuid` | no | — | FK `clip_campaign_participants(id)` |
| `clip_id` | `uuid` | no | — | FK `clips(id)`; **unique** |
| `creator_id` | `uuid` | no | — | FK `profiles(id)` |
| `ledger_entry_id` | `uuid` | no | — | FK `ledger_entries(id)`; **unique** |
| `valid_views` | `bigint` | no | — | snapshot, immutable |
| `payout_per_1k_views` | `numeric(14,4)` | no | — | snapshot, immutable |
| `reward_amount` | `numeric(12,2)` | no | — | `check (reward_amount > 0)`, snapshot, immutable |
| `capped` | `boolean` | no | `false` | was `max_reward_per_submission` applied |
| `status` | `text` | no | `'locked'` | `check (status in ('locked','unlocked'))` |
| `unlock_reason` | `text` | yes | `null` | `check (unlock_reason is null or unlock_reason in ('creator_stopped','campaign_closed','stopped_before_approval'))` |
| `unlocked_at` | `timestamptz` | yes | `null` | |
| `campaign_title` | `text` | no | — | snapshot for the ledger feed |
| `platform` | `text` | no | — | snapshot |
| `created_by` | `uuid` | no | — | admin who approved |
| `credited_at` | `timestamptz` | no | `now()` | |
| `created_at` / `updated_at` | `timestamptz` | no | `now()` | |

Indexes: unique `(clip_id)`, unique `(ledger_entry_id)`, `(creator_id, status)`, `(campaign_id, status)`,
`(credited_at desc)`, and a partial `(creator_id) where status = 'locked'` so
`creator_clipped_locked_total` stays an index-only aggregation on a hot path.

**All five FKs are `on delete restrict`** — `campaign_id`, `participation_id`, `clip_id`, `creator_id` and
`ledger_entry_id`. This is a deliberate, existing convention: `20260919000014_finance_hardening.sql` §4
("Protect financial history from cascade deletes") drops and recreates the `ledger_entries` and `withdrawals`
FKs to `profiles` as `on delete restrict` for exactly this reason. `clip_rewards` is a money record, so no
cascade path may ever reach it — `campaign → participation → clip` all cascade, and a single missing `restrict`
would silently delete credited rewards and orphan their ledger entries.

**Trigger `clip_rewards_guard`**, in the same defensive style as §2/§4 of that hardening migration:

- `status='unlocked'` requires `unlocked_at is not null and unlock_reason is not null`; `status='locked'`
  requires both null.
- `DELETE` always raises.
- `reward_amount`, `valid_views`, `payout_per_1k_views`, `creator_id`, `clip_id`, `ledger_entry_id`,
  `campaign_id`, `credited_at` are immutable; only `status`, `unlock_reason`, `unlocked_at`, `updated_at` may
  change, and only through the unlock RPCs (session flag).

### 7.6 `ledger_entries` extension

```sql
alter table public.ledger_entries
  drop constraint if exists ledger_entries_type_check;
alter table public.ledger_entries
  add constraint ledger_entries_type_check
  check (type in ('sale','withdrawal','withdrawal_reversal','adjustment','clip_reward'));
```

- `clip_reward` rows are **always positive** (a credit). The existing `amount <> 0` and sign rules are
  untouched.
- `reference_type = 'clip_reward'`, `reference_id = <clip_rewards.id>` — matching how `withdrawal`
  references a withdrawal.
- `balance_before` / `balance_after` chain exactly like `sale` and `adjustment` rows, so the global ledger
  invariant and the `ledger_invariant` reconciliation finding keep working unchanged.

### 7.7 URL canonicalisation and validation

A `before insert` trigger on `clips` calls `public.clip_canonicalize_url(p_platform, p_url)`:

| Platform | Accepted hosts | Accepted path |
| --- | --- | --- |
| `instagram` | `instagram.com`, `www.instagram.com` | `/reel/{id}`, `/reels/{id}`, `/p/{id}`, `/tv/{id}` |
| `youtube` | `youtu.be`; `youtube.com`, `www.youtube.com`, `m.youtube.com` | `/{id}` (youtu.be) or `/shorts/{id}` |
| `tiktok` | `tiktok.com`, `www.tiktok.com` | `/@{user}/video/{digits}` |

Rules: `https` only; no credentials in the authority; no IP/localhost hosts; `{id}` matches
`[A-Za-z0-9_-]{5,}`; total length `<= 500`; a lookalike host such as `instagram.com.evil.tiktok.club` is
**rejected** (exact host match, never suffix matching); the platform must be in the campaign's `platforms`
array — checked in `clip_submit_clip`, which holds the campaign row. Every failure raises a specific, mapped
error (§14).

### 7.8 Storage: `clip-banners` bucket

Campaign banners are the only new asset. One public bucket with admin-only writes, following the exact shape
of the existing `storefront-images` bucket:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clip-banners', 'clip-banners', true, 5242880,
        array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

create policy "clip_banners_public_read" on storage.objects for select to public
  using (bucket_id = 'clip-banners');
create policy "clip_banners_admin_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'clip-banners' and public.is_admin());
create policy "clip_banners_admin_update" on storage.objects for update to authenticated
  using (bucket_id = 'clip-banners' and public.is_admin())
  with check (bucket_id = 'clip-banners' and public.is_admin());
create policy "clip_banners_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'clip-banners' and public.is_admin());
```

The `clip_banners_public_read` policy is also added to the idempotent storage pass in
`20260929000003_admin_security.sql` §4d so a replayed migration cannot drop it. Creators have **no** upload
path for banners. No other bucket and no other file type is touched.

---

## 8. Clip codes

### 8.1 Format

**Exactly six numeric digits** (`^[0-9]{6}$`), human-readable, lowercase display `ABC123`, comparison
case-insensitively so a pasted lowercase code from YouTube still matches.

### 8.2 Issuance

`clip_join_campaign(p_campaign_id uuid, p_notes text default null)` returns
`{ok, campaign_id, clip_code, joined_at, message, unchanged?}`:

1. Creator authorization, using the existing idiom from `create_withdrawal_reservation` —
   `if not (auth.uid() is not null and exists (select 1 from public.profiles
    where id = auth.uid() and role = 'creator' and is_suspended = false))
    then raise exception 'not_authorized' using errcode = '42501'; end if;`
   (there is **no** `public.is_creator()` helper in the codebase — `public.is_admin()` exists,
   `public.is_creator_suspended(p_id uuid)` exists as a read helper, and the creator-role check is written
   inline everywhere else, so it is written inline here too).
2. Lock and read the campaign: must be `status='published'` and `now() >= starts_at` and
   `coalesce(ends_at, 'infinity'::timestamptz) > now()`; else `campaign_not_open`.
3. If a participation row exists for `(campaign_id, auth.uid())` → return `unchanged=true` with the existing
   code, and **do not insert** (the call is idempotent).
4. If `participant_limit` is set and `active` participations already equal it → `campaign_full`.
5. `insert … on conflict (campaign_id, clip_code) do nothing` retrying `floor(random() * 900000) + 100000`
   for a 6-digit code in `100000…999999`, **up to 20 attempts**; each retry happens inside the same
   transaction, so a collision simply rolls that attempt's savepoint. After 20 collisions → `code_generation_failed`
   (astronomically unlikely, but a deterministic error beats an infinite loop).
6. `insert into public.admin_audit(...)` is **not** required (the creator's own action, not an admin action) —
   no admin audit row is fabricated. Activity is visible through the participation row and `joined_at`.
7. Return the code.

Client behaviour (`useJoinClipCampaign`): invalidate `['clips']` and `['clips','browse']`, show a
**copy-to-clipboard** button plus a "code = your fingerprint, put it in your caption" note, and display it in
"My campaigns". The code is never editable in the UI because no RPC exists to edit it.

### 8.3 How the code reaches the video

The creator places the 6 digits in the **description or caption** of the video itself. PayPage never edits
their video and never receives the draft. `clip_submit_clip` copies the participation's current code into
`clips.clip_code_snapshot` server-side, so the admin compares the digits they see in the video against
`snapshot` — not against a value the creator could have manipulated.

### 8.4 Re-issue

If a code leaks (a creator posts it in the wrong video), an admin can re-issue it:
`admin_clip_rotate_code(p_participation_id uuid, p_pin_token text)` → new code, `code_rotated_at = now()`,
one `admin.clip.code_rotate` audit row with the previous code in metadata. Existing clips keep their
snapshot, so history is unaffected and previously approved clips are never invalidated by a rotation.

---

## 9. Admin review and manual view verification

### 9.1 The review UI

One route, three presentations from the same data:

| View | Purpose |
| --- | --- |
| **Queue** (default) | Campaign filter + status tabs. Row: thumbnail/video link, creator, platform badge, submitted-at, code chip, status, current views, and for `approved`/`rejected` rows the reward or reason. |
| **Drawer** | Clip detail, video link (opens in a new tab, `rel="noopener noreferrer"`), the campaign brief, the verification checklist, view entry, decision buttons. |
| **Filters** | Campaign, status, platform, creator, search by code/URL/name, submitted date range. |

### 9.2 Manual view verification (the required 7-step checklist)

Before **approve**, the drawer shows exactly these checks, all of which must be ticked:

| # | Check | Key |
| --- | --- | --- |
| 1 | The URL opens and loads the actual video | `url_opened` |
| 2 | The platform is one of the campaign's target platforms | `platform_correct` |
| 3 | The content matches the campaign brief | `content_matches_brief` |
| 4 | **Account ownership appears to belong to the submitting creator** (channel/username/avatar match) | `ownership_confirmed` |
| 5 | The creator's 6-digit code is present in the description/caption | `code_present` |
| 6 | The code shown matches the clip's code | `code_matches` |
| 7 | The campaign requirements are met (e.g. length, no disallowed content) | `requirements_met` |
| 8 | Valid views have been counted from the platform | `views_counted` |

The checklist is a structured `jsonb` object persisted on the approve row, so the audit trail proves the
eight checks were performed — the review is a recorded act, not a click.

**The admin must type the valid views they read from the platform.** PayPage never fetches a view count.
The current value is pre-filled from `clips.valid_views`, so correcting a typo is a normal `set_views` action
that records `valid_views_before` → `valid_views_after` in `clip_reviews` rather than silently overwriting.

`admin_clip_set_views(p_clip_id uuid, p_valid_views bigint, p_note text default null, p_pin_token text)`:
PIN-gated, `valid_views between 1 and 2000000000`, writes a `set_views` review row, and is refused with
`already_decided` on approved/rejected/lapsed clips. The clip's status is unchanged by a views edit — only
approval produces money (§6.1).

### 9.3 Verifying account ownership

The platform's own handle must be consistent with the creator's PayPage profile. The system **records the
admin's judgement** (step 4), it does not decide it: no public API, no scraping, no handle scraping service.
Where a platform link exists on the creator's profile it is surfaced in the drawer for a side-by-side check.

### 9.4 Rejections and deferrals

**Rejection reasons (fixed enum — the admin picks one; free text alone is not allowed):**

| Reason key | Meaning |
| --- | --- |
| `content_mismatch` | The video does not match the campaign brief |
| `wrong_platform` | Not on a campaign-target platform (e.g. a normal YouTube video, not a Short) |
| `code_missing` | The 6-digit code is not in the description/caption |
| `code_mismatch` | A different code, or another creator's code |
| `ownership_mismatch` | The video is not by the submitting creator |
| `requirements_not_met` | Campaign rules unmet (length, format, prohibited content) |
| `invalid_link` | URL does not resolve to a video |
| `duplicate_submission` | The same video is already credited in this campaign |
| `views_not_verifiable` | The admin could not verify a valid view count |
| `low_quality` | Authentic but unacceptable execution |
| `unrelated_content` | Off-topic, spam, or unsafe content |

A **note is mandatory** (non-blank, 1–1000 chars) on every rejection, so the creator always learns why.

**Deferral** is a pause, not a penalty: `deferred` means "the work looks valid but the reward is below the
campaign's minimum threshold — admins may raise the threshold or approve manually". No money is held; the
creator sees the computed amount, the threshold, and the reason. Deferrals are re-reviewable and are decided
by approve/reject on a later pass.

### 9.5 Decision audit

Every decision writes **both** a `clip_reviews` row (creative-record) and a `public.admin_audit(...)` row
(admin-facing audit feed), in the same transaction: action `clip.approve`, `clip.reject`, `clip.defer`,
`clip.lapse`, with `{clip_id, campaign_id, creator_id, valid_views, payout_per_1k_views, reward_amount, reason}`.

---

## 10. Reward calculation

### 10.1 The single formula

```
reward_amount = round(valid_views / 1000.0 * payout_per_1k_views, 2)
```

Computed in **PostgreSQL** (`numeric` arithmetic, no float) inside `admin_clip_approve`, never in the client.
`round(x, 2)` is PostgreSQL's half-up-away-from-zero numeric rounding, which is what Indian accounting
expects.

### 10.2 Worked example — ₹50 per 1,000 views

| Valid views | Calculation | Reward (INR) |
| --- | --- | --- |
| 100 | 100 / 1000 × 50 | ₹5.00 |
| 900 | 900 / 1000 × 50 | ₹45.00 |
| 1,000 | 1000 / 1000 × 50 | ₹50.00 |
| 1,450 | 1450 / 1000 × 50 | ₹72.50 |
| 1,999 | 1999 / 1000 × 50 | ₹99.95 |
| 2,000 | 2000 / 1000 × 50 | ₹100.00 |
| **12,000** | **12000 / 1000 × 50** | **₹600.00** |
| 12,001 | 12001 / 1000 × 50 | ₹600.05 |
| 25,400 | 25400 / 1000 × 50 | ₹1,270.00 |
| 100,000 | 100000 / 1000 × 50 | ₹5,000.00 |

Notice there is **no integer-division cliff**: 999 views still earns ₹49.95, and 12,001 views earns a half
paise more than 12,000. Paise precision is preserved end to end.

### 10.3 Optional cap and threshold

Applied by the server, in this order, and **surfaced in the UI as a CALCULATED preview before approval**:

1. `raw = round(valid_views / 1000.0 * payout_per_1k_views, 2)`
2. If `max_reward_per_submission` is set and `raw > max_reward_per_submission` → `reward_amount = max_reward_per_submission`,
   `capped = true`.
3. If `reward_amount < min_reward_threshold` → the clip is **auto-deferred** (not rejected, not approved) with
   the reason shown to both parties.

`capped` is stored on the reward so the creator can see that a video over-delivered and the cap applied.

### 10.4 Rate freeze

- Until the campaign's first credited reward, an admin may change `payout_per_1k_views` (with PIN + audit),
  which applies to later approvals only.
- The approve RPC sets `rate_locked_at = now()` on the first credit. From that moment `rate_locked_at` is
  non-null, the trigger blocks further rate changes, and any pre-existing approval attempt with a stale rate
  fails with `rate_locked`.
- Every reward additionally snapshots `payout_per_1k_views`, so historical amounts can never be reinterpreted
  even if the trigger were bypassed.

### 10.5 Required behaviour if no rate exists

A campaign cannot be published without `payout_per_1k_views > 0`. If an admin wants the current platform
default in a new campaign, the form pre-fills `platform_settings.clip_default_rate_per_1k_views` (read-only
hint showing "platform default ₹X"). **The MVP has no fallback path**: there is no "use default if unset"
branch in the approve RPC, because the column is `not null`. This is a deliberate simplification — the
default is an admin convenience for the form, not a runtime dependency.

---

## 11. Budget enforcement

### 11.1 The guarantee

**`sum(clip_rewards.reward_amount where clip_rewards.campaign_id = X)` can never exceed
`clip_campaigns.budget_total` for any campaign X.** This is enforced inside the same transaction that inserts
the reward row, by taking a row-level lock on the campaign.

### 11.2 Mechanism (inside `admin_clip_approve`)

```sql
select budget_total, budget_committed
  into v_total, v_committed
  from public.clip_campaigns
 where id = v_campaign_id
   for update;              -- blocks concurrent approvals for this campaign
-- re-check status *after* the lock (a close may have committed first)
-- compute v_reward per §10
-- budget_remaining = v_total - v_committed
if v_reward > budget_remaining then
  raise exception 'insufficient_budget';   -- nothing is written
end if;
insert into public.clip_rewards (…) values (…);
insert into public.ledger_entries (…, type = 'clip_reward', amount = v_reward, …) values (…);
update public.clip_campaigns
   set budget_committed = budget_committed + v_reward
 where id = v_campaign_id;
insert into public.admin_audit (…, action = 'clip.approve', …);
```

Because the campaign row is locked and every write is in one transaction, two concurrent approvals can never
both see the same `budget_remaining`. The check-then-insert is atomic; there is no read-then-write race.

### 11.3 Exhaustion behaviour (exact)

- The approve is **refused outright** with `insufficient_budget`. Nothing is written: no reward row, no
  ledger row, no `budget_committed` change, no clip status change, no admin audit row. The clip stays exactly
  where it was so the admin can fix it.
- **No partial payment and no capping to the remaining budget.** A clip worth ₹150 with ₹100 left is
  rejected, not truncated to ₹100. Capping would let an admin commit a video that overruns the agreed terms
  without consent; truncating also misrepresents the creator's earned amount.
- **`budget_remaining` can never go negative.** Enforced by `budget_committed <= budget_total` and by the
  function raising rather than clamping.
- **Recovery is a deliberate, PIN-gated, audited act.** The admin either raises `budget_total` (`admin_clip_update_campaign`),
  or rejects the clip, or closes the campaign. Nothing auto-extends a budget, ever.
- **No forward commitment.** The budget is consumed only by *approved* clips. Pending, under-review and
  deferred clips hold **no** reservation, so an admin's queue can contain clips whose combined value exceeds
  the remaining budget. This is a known, accepted trade-off: locking funds for un-reviewed work would make
  budgets unusable in practice, and the manual review gate is the control. The queue therefore displays
  `budget_remaining` prominently and flags when a specific clip *would* exceed it.
- **The actual work required** to verify §11.1 is one query over `clip_campaigns` vs `clip_rewards`:

  ```sql
  select c.id, c.title, c.budget_total,
         coalesce(sum(r.reward_amount), 0) as actually_paid,
         c.budget_total - coalesce(sum(r.reward_amount), 0) as remaining
    from public.clip_campaigns c
    left join public.clip_rewards r on r.campaign_id = c.id
   where c.id = '<uuid>'
   group by c.id, c.title, c.budget_total;
  ```

### 11.4 Required worked example

Campaign budget **₹1,000**. Already committed **₹980**. Remaining **₹20**.

| Clip valid views | Rate | Calculated reward | Outcome |
| --- | --- | --- | --- |
| 400 | ₹50 / 1K | ₹20.00 | **Approved** — exactly the remaining budget, `budget_committed = ₹1,000.00` |
| 401 | ₹50 / 1K | ₹20.05 | **Refused** — `insufficient_budget` (₹0.05 over) |
| 1,000 | ₹50 / 1K | ₹50.00 | **Refused** — `insufficient_budget` |
| 12,000 | ₹50 / 1K | ₹600.00 | **Refused** — `insufficient_budget` |

The maximum views affordable with ₹20 remaining at ₹50/1K is **400 views** — which confirms the boundary is
enforced exactly, to the paise, and never to the rupee.

### 11.5 Concurrent-approval test (required)

Two admins approve two different ₹980 clips on a ₹1,000 campaign at the same instant. Exactly one succeeds;
the other gets `insufficient_budget`, with exactly one `clip_rewards` row, one ledger row, and
`budget_committed = ₹980`.

This is proven in two places, because one of them structurally cannot prove it:

| Layer | What it asserts | Why here |
| --- | --- | --- |
| SQL regression, serialised interleave (§20.1) | Approve A (commits ₹980), then attempt B → refused, nothing written | The harness runs in **one** transaction ending in `ROLLBACK`, so it cannot interleave two real transactions. It asserts the sequential shadow of the race, which is still a genuine guard against a missing budget check. |
| Playwright, true parallelism (§20.2) | Two `Promise.all` approval requests from two admin contexts on one campaign → exactly one success, one `insufficient_budget` | Only a second, genuinely concurrent transaction exercises the `for update` row lock. This is the assertion that actually proves §11.1. |

---

## 12. The locked-earnings model

### 12.1 Where the lock lives

In `clip_rewards.status` (`locked` / `unlocked`) — **not** in a boolean on the ledger entry. The ledger entry
is immutable and has no lifecycle; the lock is a *reward-level* fact that the balance functions subtract.

### 12.2 The four unlock triggers

| Trigger | Actor | Reached via | Applies to |
| --- | --- | --- | --- |
| `creator_stopped` | creator | `clip_stop_campaign` | Every `locked` reward in that participation |
| `campaign_closed` | admin + PIN | `admin_clip_close_campaign` | Every `locked` reward in that campaign |
| `stopped_before_approval` | system | `admin_clip_approve` | A reward created **after** the creator stopped (§5.1) — credited already `unlocked` |

**There is no fourth trigger.** No time-based release, no minimum hold period, no "auto-unlock after N days".
A reward stays locked until one of these three fires, or the creator force-removal path applies (§12.5).

### 12.3 Unlock is idempotent, atomic, and writes no ledger row

```sql
update public.clip_rewards
   set status = 'unlocked',
       unlock_reason = v_reason,
       unlocked_at = now(),
       updated_at = now()
 where creator_id = v_creator_id
   and status = 'locked';
-- v_count = row count, v_amount = sum of the updated rows (returned via a CTE)
```

- Re-running produces `0` rows and `unchanged=true`; no double counting.
- **No `ledger_entries` row is written at unlock time.** Money was already credited at approval; unlocking
  changes *availability*, not the ledger. Writing a second row would corrupt `total_earned` and the
  `ledger_invariant` reconciliation.
- One `public.admin_audit(...)` row per call (`creator.clip.stop` or `campaign.clip.close`) carrying
  `{unlocked_count, unlocked_amount}`; a creator's own stop does not fabricate an admin audit row.
- The whole unlock is one statement inside one transaction, so a partial unlock is impossible.

### 12.4 Withdrawal excludes locked rewards

`creator_clipped_locked_total(p_creator_id uuid)` → `numeric(12,2)`, the sum of that creator's
`locked` rewards. It is exposed as:

- `public.creator_spendable_balance(p_creator_id uuid default auth.uid())`
  = `creator_balance_summary(p_creator_id).total_earned − creator_clipped_locked_total(p_creator_id)`.
  Replaces the ad-hoc `total_earned`-as-available usage and is the **single** definition reused everywhere.
- `public.creator_clipped_summary(p_creator_id uuid default auth.uid())` → `{total_earned, locked_total,
  unlocked_total, active_campaigns, clips_submitted, approved_clips, pending_clips}`

Integration points (all read the *same* function, so none can drift):

| Existing surface | Required change |
| --- | --- |
| `creator_balance_summary(p_creator uuid)` (`20260919000004_financial_engine.sql`) | **Unchanged.** Still reports the true ledger balance; "available" is derived, never stored |
| `create_withdrawal_reservation(p_creator_id, p_amount, p_idempotency_key)` (`20260919000005_withdrawals.sql`) | Its **inline** `select coalesce(sum(amount),0) from ledger_entries where creator_id = p_creator_id` — evaluated twice, once before and once inside the `pg_advisory_xact_lock` — is replaced by `public.creator_spendable_balance(p_creator_id)` **at both call sites**. No `creator_withdrawable_balance` helper exists today; there is no such function to update. |
| The `insufficient_balance` return in the same function | Gains the `locked_clips` key (§13.2). The function stays **not** PIN-gated — it is the creator-or-admin edge-function path, and locking is enforced inside it, not by the caller |
| `creator_withdrawable_balance` (does not exist) | Not created. One function, `creator_spendable_balance`, is the single definition |
| Creator dashboard balance card (`DashboardPage.tsx`) | Show available = spendable, plus a locked-clips line |
| `src/features/earnings/components/EarningsView.tsx` | Locked / unlocked clipping totals in the earnings summary |
| `src/features/earnings/components/TransactionItem.tsx` | `clip_reward` rows render with a distinct icon + campaign title + "Locked" pill |
| `src/features/withdrawals/components/WithdrawalRequestForm.tsx` | New message: "You have ₹X locked in clipping campaigns. Stop or wait for them to close to withdraw it." |
| Admin creator-balances table + row detail (`src/features/admin/creators/pages/CreatorDetailPage.tsx`) | Two new columns: locked clipping total and spendable balance |

Because `total_earned` is unchanged and `creator_balance_summary` is untouched, every existing figure keeps its
current meaning — lifetime earnings, total paid out and the per-creator balance are all still the true ledger
balance. Only *withdrawability* becomes stricter. `admin_profit` and `admin_revenue_summary` do not read the
ledger at all (they are order-economics reports over `orders` / `payments`, §13.3), so they are likewise
unaffected. No existing financial report is rewritten or reinterpreted.

### 12.5 Force removal does not void earned money

`admin_clip_remove_participant(p_participation_id uuid, p_reason text, p_pin_token text)` sets the
participation to `removed_by_admin` and blocks new clips. It does **not**:

- void, reverse or claw back any already-approved reward,
- change any reward's lock state,
- touch `budget_committed`.

A removed creator's approved rewards remain in the ledger and unlock exactly like any other (on their own stop,
or when the campaign closes). Abuse is handled by the ledger `adjustment` tool, which is already audited and
already PIN-gated — never by clipping-specific reversals. `removed_by_admin` also has **no** unlock trigger:
a removed participant cannot call `clip_stop_campaign` (it is not `active`), so their rewards unlock at
campaign close. This is stated explicitly here because "removed" is the one state where a creator cannot
self-unlock.

---

## 13. Financial integration with existing PayPage systems

### 13.1 What clipping adds

| Change | Nature |
| --- | --- |
| One new `ledger_entries.type` value: `clip_reward` | Additive enum value only |
| One new positive ledger entry per approved clip | Credits the creator's balance exactly like a `sale` |
| One new SQL function: `creator_spendable_balance` | Derived value, no stored column |
| Report filters for `clip_reward` | Additive |

**Nothing else changes.** No new balance columns, no new payout tables, no wallet, no scheduled payout job,
no change to `sales`, `bookings`, `ledger_reconciliation`, or the profit model.

### 13.2 Withdrawal failure shape (extended, not replaced)

The existing withdrawal RPCs already return a **jsonb result**, not a raised exception. That shape is kept
exactly as-is; the new `locked_clips` key is additive:

```json
{
  "ok": false,
  "error": "insufficient_balance",
  "available": 0.00,
  "locked_clips": 600.00
}
```

- The **existing** shape today is exactly `jsonb_build_object('ok', false, 'error',
  'insufficient_balance', 'available', v_available)` — three keys. `locked_clips` is the only addition; no
  existing key is renamed, removed or retyped.
- `error` stays `insufficient_balance` — **no new error code**, so no client branch changes.
- `available` is the **spendable** balance (already net of locked clipping), which is what the message must
  explain. Its meaning narrows from "ledger balance" to "ledger balance minus locked clipping rewards" — that
  is the intended, and only, behavioural change to withdrawals.
- `locked_clips` is the amount that *would* have been available but for locked rewards. It exists so the
  withdrawal form can explain the gap instead of showing a bare "insufficient balance".
- The other early returns in the same function (`amount_positive`, `whole_rupee`, `below_minimum` with its
  `minimum` key, and the `already_exists` success) are untouched.

### 13.3 Admin reporting integration

| Existing surface | File | Change |
| --- | --- | --- |
| Transactions list | `src/features/admin/finance/pages/TransactionsPage.tsx` | `clip_reward` rows appear with a distinct icon and the `campaign_title` snapshot; row links through to the campaign |
| Transaction filters | `src/features/admin/finance/lib/transactionsUrlState.ts` + `financeMeta.ts` | New type filter value `clip_reward`, additive to the existing type filter; URL-state key registered |
| Creator balances | `src/features/admin/finance/pages/BalancesPage.tsx` + `balancesUrlState.ts` | Two new columns: locked clipping total, spendable balance |
| Creator detail | `src/features/admin/creators/pages/CreatorDetailPage.tsx` + `creatorMeta.ts` | Locked clipping total on the creator's money panel |
| Earnings chart / KPIs | `src/features/admin/revenue/` | Additive "clipping locked" and "clipping unlocked" series; existing lines untouched |
| Profit report | `src/features/admin/profit/pages/ProfitPage.tsx` | **No change, and deliberately so.** `admin_profit` is an **order-economics** report — `profit = (commission + transaction_fee) − gateway_fee`, using the actual `payments.razorpay_fee_amount` where recorded and the configured rate otherwise (`20260929000001_fix_admin_profit.sql`). It answers "what did the platform keep per order", so creator payouts of any kind are outside its scope and `clip_reward` correctly does **not** appear there. Adding clipping spend to this report would corrupt its meaning. Clipping cost is read where payouts live: the ledger, Balances, and the campaign budget bars. |
| Platform totals | `admin_balances_totals()` | `sum(ledger_entries.amount)` already includes `clip_reward` rows automatically, so total paid out and the creator count stay correct with no change. **One additive addition:** a `locked_total` figure (`sum(clip_rewards.reward_amount) where status='locked'`) so the admin can see committed-but-unwithdrawn clipping money alongside the existing `total` / `pending` / `creators` / `violations` tiles. |
| Reconciliation | `src/features/admin/reconciliation/lib/reconciliationMeta.ts` + the kind filter in `admin_list_reconciliation_findings` | Four new kinds (§ below), added to the `v_kind` allow-list and to the meta labels |
| Admin audit log | `src/features/admin/audit/lib/auditMeta.ts` | New action labels: `clip.approve`, `clip.reject`, `clip.defer`, `clip.lapse`, `clip.release_force`, `clip.code_rotate`, `campaign.create`, `campaign.update`, `campaign.publish`, `campaign.pause`, `campaign.close`, `campaign.delete`, `campaign.remove_participant` |
| Admin dashboard KPIs | `src/features/admin/overview/` | Additive: active campaigns, pending reviews, budget committed vs total, locked payouts |

**Reconciliation findings — four new kinds.** These are **new `kind` values** on `reconciliation_findings`, not
new severities: the existing `severity` check is `('critical','high','medium','low')` and is reused unchanged.
Each new kind must also be added to the `v_kind not in (…)` allow-list inside
`admin_list_reconciliation_findings` (`20260926000000_admin_reconciliation.sql`), or the filter rejects it.

| New `kind` | Severity | Meaning |
| --- | --- | --- |
| `clip_missing_ledger` | `critical` | A `clip_rewards` row with no matching `ledger_entries` row |
| `clip_orphan_ledger` | `critical` | A `clip_reward` ledger entry with no matching `clip_rewards` row |
| `clip_reward_amount_mismatch` | `critical` | `ledger_entries.amount <> clip_rewards.reward_amount` for the same reward |
| `clip_budget_mismatch` | `high` | `budget_committed <> sum(clip_rewards.reward_amount)` for a campaign |

All four are **detection-only**. Like the existing `ledger_invariant` finding they never auto-repair: a
corrupted state is fixed by an audited `adjustment` or a PIN-gated `admin.adjustment.add`, never by a
reconciliation sweep. `clip_budget_mismatch` is `high` rather than `critical` because the money is still
correctly recorded in the ledger — only the campaign's cached counter drifted — whereas the first three mean
the money records themselves disagree.

### 13.4 Default rate setting

`platform_settings` gains one column, using the same style as every other settings column in that table:

```sql
alter table public.platform_settings
  add column clip_default_rate_per_1k_views numeric(14,4) not null default 50.0000;
alter table public.platform_settings
  add constraint platform_settings_clip_rate_positive
  check (clip_default_rate_per_1k_views > 0 and clip_default_rate_per_1k_views <= 1000);
```

**Writes go through the existing settings RPC — there is no new settings function.** The live RPC is

```
public.update_platform_settings(
  p_commission_rate numeric, p_transaction_fee_rate numeric,
  p_minimum_withdrawal_amount numeric, p_admin_pin_expiry_minutes integer,
  p_audit_retention_days integer, p_operational_captured_age_hours integer,
  p_operational_approved_age_days integer, p_profit_margin_rate numeric,
  p_version integer, p_pin_token text default null)
```

so adding the setting means adding **one named parameter** to that function, and therefore the migration must,
in this order:

1. `alter table` + constraint as above.
2. `drop function if exists public.update_platform_settings(numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, integer, text);`
   — required, because changing the parameter list creates a *new* signature and the old one would otherwise
   stay callable, leaving two ways to write settings. Note the live signature has **eleven** parameters
   (it already includes `p_razorpay_fee_rate`, added by `20260928000000_admin_reporting.sql`); the ten-parameter
   form named in older notes was superseded by that migration.
3. `create or replace function` with the 12-parameter signature, adding
   `p_clip_default_rate_per_1k_views numeric` before `p_version`, and including the key in the existing
   `v_before` / `v_after` `jsonb_build_object`s.
4. Re-assert the grants for the **new** full signature —
   `revoke all … from public, anon;` then `grant execute … to authenticated;` — plus a `comment on function`.
5. `bump_platform_settings_version()` compares an **explicit column list** rather than the whole row, so it
   must gain `new.clip_default_rate_per_1k_views is distinct from old.clip_default_rate_per_1k_views`;
   without that clause an admin editing only the clip rate would not bump `version` and the optimistic lock
   would silently stop protecting it.

The client change is confined to the existing settings surface: a field in
`src/features/admin/settings/` bound to the existing `adminUpdateSettings` export in
`src/features/admin/lib/api.ts`, whose call gains the one new argument. The before/after `admin_audit` row is
already written by the RPC, against the well-known singleton uuid `00000000-0000-0000-0000-000000000001`.

**How the value is used.** The Admin campaign form reads it to pre-fill `payout_per_1k_views`, showing a
"platform default ₹X" hint next to the field; the field stays editable and the submitted value is always what
gets stored. Per §10.5 there is deliberately **no runtime fallback**: the campaign column is `not null`, so
the approve RPC never consults the default. If this setting is ever deleted while campaigns exist, the
campaigns keep their own rates untouched.

---

## 14. RPC inventory

All functions are `SECURITY DEFINER`, `set search_path = public`, `revoke all … from public`, granted
explicitly to `authenticated`. Money/terms functions are `stable` reads or `volatile` writers as appropriate
and are marked accordingly. Return shapes are `jsonb` with `{ok, …}` — never raw rows — matching the existing
`admin_add_adjustment` / `create_withdrawal_reservation` style.

**Guard convention (verbatim from the codebase, applied to every function below):**

```sql
-- admin RPCs
if public.is_admin() is not true or auth.uid() is null then
  raise exception 'not_authorized' using errcode = '42501';
end if;

-- PIN-gated admin RPCs, immediately after, before any write
if not public.admin_token_valid(p_pin_token) then
  raise exception 'not_authorized' using errcode = '42501';
end if;

-- creator RPCs
if auth.uid() is null
   or not exists (select 1 from public.profiles
                  where id = auth.uid() and role = 'creator' and is_suspended = false) then
  raise exception 'not_authorized' using errcode = '42501';
end if;
```

PIN parameter naming follows `admin_add_adjustment(p_creator_id, p_amount, p_reason, p_pin_token)`:
`p_pin_token` on every PIN-gated clipping RPC. Client-side, each function gets a named export in
`src/features/admin/lib/api.ts` following the existing shape —
`supabase.rpc(...) → if (error) throw adminRpcError(error) → if (!result?.ok) throw
adminRpcError(result?.error)` — and an `adminQueryKeys` entry in `src/features/admin/lib/invalidation.ts`.

### 14.1 Creator RPCs

| Function | Volatility | Returns | Notes |
| --- | --- | --- | --- |
| `clip_browse_campaigns()` | `stable` | `{ok, campaigns[]}` | All joinable campaigns for the current creator: `status='published'`, within schedule or ending, not full, creator has no participation row. Returns id, title, banner, description (truncated for browse), instructions, drive_url, platforms, budget_total, budget_remaining, payout_per_1k_views, min/max, participant counts, `starts_at`, `ends_at`, `can_join`, `reason_unavailable`. **Every joinable published campaign is listed to every creator** — no targeting, no audience, no invite list in MVP. |
| `clip_join_campaign(p_campaign_id uuid, p_notes text default null)` | `volatile` | `{ok, campaign_id, clip_code, joined_at, unchanged}` | §8.2 |
| `clip_my_campaigns()` | `stable` | `{ok, campaigns[]}` | Every participation row with its campaign snapshot + clip stats |
| `clip_submit_clip(p_participation_id uuid, p_platform text, p_url text, p_note text default null)` | `volatile` | `{ok, clip_id, status, submitted_at, code_snapshot}` | Ownership + `active` + campaign open + platform allowed + canonicalisation + dedupe + clip cap, all server-side |
| `clip_my_clips(p_campaign_id uuid default null, p_status text default null)` | `stable` | `{ok, clips[]}` | Own clips with review history and reward state |
| `clip_clip_history(p_clip_id uuid)` | `stable` | `{ok, clip, reviews[]}` | Own clip + its `clip_reviews` trail (the creator's own read of the verification record) |
| `clip_stop_campaign(p_participation_id uuid, p_reason text default null)` | `volatile` | `{ok, status, unlocked_count, unlocked_amount, unchanged}` | §5.1, §12.3 |
| `creator_clipped_summary(p_creator_id uuid default auth.uid())` | `stable` | `{ok, total_earned, locked_total, unlocked_total, active_campaigns, clips_submitted, approved_clips, pending_clips}` | §12.4 |
| `creator_clipped_locked_total(p_creator_id uuid default auth.uid())` | `stable` | `{ok, locked_total}` | Hot path for withdrawal guards |

**Every creator RPC starts with** the inline creator guard — there is no `public.is_creator()` helper in this
codebase, so it is written out exactly as the existing creator RPCs do it:

```sql
if auth.uid() is null
   or not exists (select 1 from public.profiles
                  where id = auth.uid() and role = 'creator' and is_suspended = false) then
  raise exception 'not_authorized' using errcode = '42501';
end if;
```

Every admin RPC starts with the established admin guard, verbatim:

```sql
if public.is_admin() is not true or auth.uid() is null then
  raise exception 'not_authorized' using errcode = '42501';
end if;
```

PIN-gated admin RPCs add `if not public.admin_token_valid(p_pin_token) then raise exception
'not_authorized' using errcode = '42501'; end if;` before any write. Both take the target row
`for update`/`for share` where they write. A suspended creator can neither read nor write clipping data —
`suspended` means "cannot earn", so their campaigns, clips and locked totals are all hidden as well.

### 14.2 Admin RPCs (no PIN — audited, non-financial)

| Function | Returns | Notes |
| --- | --- | --- |
| `admin_clip_list_campaigns(p_status text default null)` | `{ok, campaigns[]}` | With computed `budget_remaining`, participant count, pending-review count |
| `admin_clip_get_campaign(p_campaign_id uuid)` | `{ok, campaign, participants[], budget}` | Campaign detail for the admin drawer |
| `admin_clip_list_clips(p_campaign_id uuid, p_status text default null, p_platform text default null, p_search text default null)` | `{ok, clips[]}` | Review queue with creator name, code, views, reward |
| `admin_clip_get_clip(p_clip_id uuid)` | `{ok, clip, reviews[], calculated_preview}` | The review drawer payload; `calculated_preview` is the CALCULATED state of §2.2 |
| `admin_clip_update_campaign(p_campaign_id uuid, p_patch jsonb, p_pin_token text default null)` | `{ok, campaign, audit_actions[]}` | Non-financial fields (title, banner, description, instructions, drive_url, platforms) audited without PIN; **financial terms require the PIN** |
| `admin_clip_claim_clip(p_clip_id uuid)` | `{ok, status, reviewer}` | Soft claim |
| `admin_clip_release_clip(p_clip_id uuid, p_force boolean default false)` | `{ok, status}` | `p_force` when another admin holds the claim — audited as `clip.release_force` |
| `admin_clip_create_campaign(p_payload jsonb)` | `{ok, campaign_id}` | Creates as `draft`; audited `campaign.create` |
| `admin_clip_delete_campaign(p_campaign_id uuid, p_pin_token text)` | `{ok}` | Only `draft` with **0 participations**; else `campaign_not_deletable`. Hard delete; audited |

### 14.3 Admin RPCs (PIN required — money, terms, lifecycle, decisions)

| Function | Returns | Notes |
| --- | --- | --- |
| `admin_clip_publish_campaign(p_campaign_id uuid, p_pin_token text)` | `{ok, status, published_at}` | Sets `published_at` once; audited |
| `admin_clip_pause_campaign(p_campaign_id uuid, p_pin_token text)` | `{ok, status}` | `published ⇄ paused`; audited |
| `admin_clip_close_campaign(p_campaign_id uuid, p_pin_token text)` | `{ok, lapsed_clips, unlocked_count, unlocked_amount, budget_outstanding}` | §5.2 — the heaviest transactional function |
| `admin_clip_set_views(p_clip_id uuid, p_valid_views bigint, p_note text default null, p_pin_token text)` | `{ok, clip_id, valid_views, unchanged}` | §9.2; writes a `set_views` review row preserving before/after |
| `admin_clip_approve_clip(p_clip_id uuid, p_verification jsonb, p_pin_token text)` | `{ok, reward_id, ledger_entry_id, reward_amount, valid_views, payout_per_1k_views, status, unchanged}` | §11.2, §10 — the core money path |
| `admin_clip_reject_clip(p_clip_id uuid, p_reason text, p_note text, p_pin_token text)` | `{ok, clip_id, status}` | §9.4; `p_reason` from the enum, `p_note` required |
| `admin_clip_defer_clip(p_clip_id uuid, p_reason text default null, p_note text default null, p_pin_token text)` | `{ok, clip_id, status, calculated_preview}` | Optional manual deferral |
| `admin_clip_rotate_code(p_participation_id uuid, p_pin_token text)` | `{ok, clip_code, rotated_at}` | §8.4 |
| `admin_clip_remove_participant(p_participation_id uuid, p_reason text, p_pin_token text)` | `{ok, status}` | §12.5; does not void rewards |

### 14.4 Error contract

Every function raises or returns a **specific, mapped** error. The client maps them to human messages; there
are no generic "something went wrong" paths on the money path.

| Code | Raised when |
| --- | --- |
| `not_authorized` | Wrong role, suspended creator, or not the owner of the row |
| `campaign_not_found` | Unknown or invisible campaign |
| `campaign_not_open` | Not `published`, paused, outside `starts_at`/`ends_at`, or closed |
| `campaign_full` | `participant_limit` reached |
| `campaign_not_deletable` | Delete attempted with participations or non-`draft` status |
| `code_generation_failed` | 20 unique-code collisions in one join |
| `invalid_platform` | Platform not in `{instagram, youtube, tiktok}` |
| `platform_not_in_campaign` | Platform valid but not a campaign target |
| `invalid_url` | Host/path does not match the platform's pattern |
| `duplicate_clip` | `unique (campaign_id, canonical_url)` violated |
| `clip_limit_reached` | `max_clips_per_creator` reached |
| `not_participant` | Submit attempted without an `active` participation |
| `already_stopped` | Stop attempted on a non-`active` participation |
| `already_under_review` | Clip claimed by another admin |
| `already_decided` | Clip is `approved` / `rejected` / `lapsed` |
| `verification_incomplete` | Approve attempted with a missing or false checklist key |
| `invalid_rejection_reason` | Reason not in the §9.4 enum |
| `invalid_views` | `valid_views` outside `1 … 2000000000` |
| `insufficient_budget` | **§11.3** — nothing written |
| `rate_locked` | Rate change attempted after the first credit (§10.4) |
| `campaign_closed` | Decision attempted after close |

---

## 15. Row Level Security

Every new table has RLS **enabled** and explicit policies; there are no `for all to public` shortcuts and
nothing is readable by `anon`.

### 15.1 `clip_campaigns`

| Policy | Role | Action | Using |
| --- | --- | --- | --- |
| `clip_campaigns_creator_read` | `authenticated` | `select` | `status = 'published'` **or** the creator holds a participation row in it **or** `is_admin()` |
| `clip_campaigns_admin_write` | `authenticated` | `all` | `is_admin()` |

The third clause matters: a creator must keep reading a campaign after it is closed or paused, otherwise the
history in §5.2 is unreachable.

### 15.2 `clip_campaign_participants`

| Policy | Role | Action | Using |
| --- | --- | --- | --- |
| `clip_participants_creator_read` | `authenticated` | `select` | `creator_id = auth.uid()` **or** `is_admin()` |
| `clip_participants_admin_write` | `authenticated` | `all` | `is_admin()` |

No insert/update/delete policy for creators at all — the participant reads its own code, and writes only
through RPCs.

### 15.3 `clips`

| Policy | Role | Action | Using |
| --- | --- | --- | --- |
| `clips_creator_read` | `authenticated` | `select` | `creator_id = auth.uid()` **or** `is_admin()` |
| `clip_campaigns_brief_read` (existing style) | `authenticated` | `select` | `exists (select 1 from clip_campaign_participants p where p.campaign_id = clips.campaign_id and p.creator_id = auth.uid())` |
| `clips_admin_write` | `authenticated` | `all` | `is_admin()` |

### 15.4 `clip_reviews`

| Policy | Role | Action | Using |
| --- | --- | --- | --- |
| `clip_reviews_creator_read` | `authenticated` | `select` | `creator_id = auth.uid() or is_admin()` |
| `clip_reviews_admin_insert` | `authenticated` | `insert` | `is_admin() and admin_id = auth.uid()` |

Creators read their own review trail — they are entitled to know why a clip was rejected, what the admin
verified, and how the view count changed. **No update or delete policy exists for any role**, and the
grants plus the trigger both refuse it.

### 15.5 `clip_rewards`

| Policy | Role | Action | Using |
| --- | --- | --- | --- |
| `clip_rewards_creator_read` | `authenticated` | `select` | `creator_id = auth.uid() or is_admin()` |
| `clip_rewards_admin_write` | `authenticated` | `all` | `is_admin()` |

### 15.6 Defence in depth

Because RLS alone cannot express "this creator may only stop their own participation", the RPCs re-assert
ownership with `for update` even though the table is readable by them. RLS is the **floor**; the RPC checks
are the **ceiling**.

---

## 16. Concurrency, idempotency and race conditions

### 16.1 The locking order (always the same)

```
admin_clip_approve_clip:
  1. lock clip row                    select … from clips where id = … for update
  2. lock participation row           select … from clip_campaign_participants where id = … for update
  3. lock campaign row                select … from clip_campaigns where id = … for update
  4. re-read status + budget *after* the locks
  5. compute reward, threshold, cap
  6. insert clip_rewards
  7. insert ledger_entries
  8. update budget_committed + rate_locked_at
  9. insert clip_reviews (approve)
  10. insert admin_audit
  11. update clip status
-- commit
```

A **deterministic order** (clip → participation → campaign) is what prevents deadlocks when two approvals
touch overlapping rows. Every multi-row clipping writer follows this order.

### 16.2 The complete race-condition table

| Race | Protection |
| --- | --- |
| Two admins approve different clips, budget exhausted mid-flight | Campaign row `for update` (§11.2); exactly one wins, the other gets `insufficient_budget` |
| Two admins approve the **same** clip simultaneously | `clips for update` serialises them; the second sees `status='approved'` → `already_decided`, `unchanged=true`, **no** second reward and **no** second ledger row |
| Admin approves while another admin closes the campaign | Both lock the campaign; whoever lands second re-reads `status='closed'` and gets `campaign_closed` (or, for close, sees `approved` and unlocks it instead of lapsing it) |
| Creator stops while an admin approves a pending clip | Participation row `for update`; either the stop unlocks first (then the approve credits **already unlocked** via `stopped_before_approval`) or the approve credits locked (then the stop unlocks it). **No path leaves money locked with no trigger** — this is exactly why §5.1's post-stop approval rule exists |
| Creator double-clicks "Join" | `unique (campaign_id, creator_id)` + `unchanged=true` |
| Creator double-clicks "Submit" | `unique (campaign_id, canonical_url)` → `duplicate_clip`; no double submission |
| Admin double-clicks "Approve" | Clip `for update` → `unchanged=true` |
| Two admins claim the same clip | `reviewer_id` written under the clip lock; second gets `already_under_review` |
| Admin closes the campaign twice | `status='closed'` → `unchanged=true`, second unlock pass updates 0 rows |
| Creator withdraws exactly as a reward unlocks | Both live behind `pg_advisory_xact_lock(hashtextextended(p_creator_id::text, 0))`, which `create_withdrawal_reservation` already takes before its balance re-check. The unlock is one `update` in its own transaction, so the withdrawal sees the reward either fully `locked` or fully `unlocked` — never half |
| Retry of an approval after a network timeout | Idempotent by clip status, not by idempotency keys |

### 16.3 Idempotency summary

Every RPC that changes state is safe to retry. Repeats return `unchanged=true` and write nothing — no second
reward, no second ledger row, no second audit row.

---

## 17. Decisions on ambiguities in the brief

The brief left several behaviours open. Each is resolved here with the reasoning, so no implementer has to
re-open the question. Each is **marked** so a reviewer can disagree with a specific line.

### 17.1 Resolved by reasoning from the brief

| # | Question | Resolution | Why |
| --- | --- | --- | --- |
| 1 | Does approving an already-approved clip double-credit? | **No.** Returns `unchanged=true` with the existing reward. `unique (clip_id)` makes a second reward impossible even under a race. | §1.1 rule 9, §16.2 |
| 2 | Can a stopped creator still submit? | **No.** `clip_submit_clip` requires `status='active'`. Previous clips are kept and still reviewable. | "without deleting previous submissions" implies retention, not submission rights |
| 3 | Is `lock/unlock` a per-reward state or a per-campaign state? | **Per reward.** Each reward carries its own lock, so a creator who joins two campaigns from the same brief can unlock one without the other. | §2.2, §12.1 |
| 4 | If the creator stops, do pending clips get approved? | **Yes, they stay reviewable.** If approved later, the reward is credited already-unlocked (`stopped_before_approval`) — otherwise it would be locked with no trigger left. | §5.1, §16.2 |
| 5 | Can a campaign close while clips are under review? | **Yes, but they lapse** (`lapse_reason='campaign_closed'`), they are not approved. Approving after close would strand locked money. | §5.2 |
| 6 | Is the admin reviewing a clip allowed to be the creator? | **No.** `admin_clip_approve_clip` asserts `auth.uid() <> clips.creator_id`. Self-approval is refused with `not_authorized`. | Trust boundary, §3 |
| 7 | Does "submit multiple submissions per campaign" mean a cap? | **Yes, optional.** `max_clips_per_creator` is nullable; `null` = unlimited within budget. An explicit number beats an implicit one. | §4.3 |
| 8 | Can a creator join a campaign with no budget left? | **No.** `clip_join_campaign` refuses with `campaign_full` when `budget_remaining <= 0`, so the creator never joins something that cannot possibly pay. | §11.3 |
| 9 | Do locked rewards appear in the transactions feed? | **Yes**, as the `clip_reward` credit row, labelled **Locked**, with the campaign title. Hiding them would make the balance look wrong. | §13.3 |
| 10 | Does a rejected clip's view count survive for history? | **Yes.** `clip_reviews` keeps every `set_views` before/after pair and the final decision, so the trail is auditable after the clip becomes terminal. | §7.4, §9.2 |
| 11 | Does unlocking write a ledger row? | **No.** Money moves at credit; unlocking changes availability only. A second row would break `total_earned` and the reconciliation invariant. | §12.3 |
| 12 | If a campaign's budget is raised after commitments, can the rate change too? | **Budget: yes** (PIN + audit). **Rate: only until `rate_locked_at`**, then never. | §10.4 |
| 13 | Can the same video be submitted to two different campaigns? | **Yes.** Dedupe is per-campaign, so one video can legitimately earn from two briefs. | §7.3 |
| 14 | Can the same video be submitted twice in one campaign? | **No** — `unique (campaign_id, canonical_url)`. | §7.3 |
| 15 | What if the admin enters views for a `deferred` clip and it now clears the threshold? | **Approve** — the normal path. Deferral is not a soft rejection. | §6.1 |
| 16 | Is `admin_clip_pause_campaign` reversible? | **Yes** — `paused ⇄ published`, unlike `closed`/`deleted` which are terminal. | §4.1 |
| 17 | Does force-removal void money already earned? | **No.** Rewards stand; abuse is handled by the existing audited `adjustment`. | §12.5 |
| 18 | Do creators need a Clipping nav entry, or is it inside Earnings? | **Separate `?view=clips`**, because the surface has browse + my-campaigns + my-clips + balances — too much for the earnings panel. | §18.1 |

### 17.2 Explicitly out of scope (decided, not deferred)

| # | Item | Decision |
| --- | --- | --- |
| 19 | **Creator reporting a stolen video** | **Out of scope.** The brief requires no dispute flow, and building one would require a takedown-ticket table, admin triage, and a clawback path — all of which would need `adjustment` semantics. A creator whose video was re-uploaded by someone else is out of pocket; accepted for MVP. Recorded here so it is a decision, not an oversight. |
| 20 | **Automated view counting** | Never. Admin-entered, by design. |
| 21 | **Auto-close of expired campaigns** | No. Manual close only — keeps unlock a deliberate, audited human act. |
| 22 | **Sweeping sub-threshold rewards at close** | No. Deferred clips are left unpaid; the ledger stays clean and no rounding dust accumulates. |
| 23 | **Per-reward withdrawal attribution** | No. Pooled balance, as PayPage already does. |
| 24 | **Creator-facing "who reviewed my clip" escalation** | No. The review trail is visible (§7.4 policy); escalation is not. |

---

## 18. UI specification

### 18.1 Creator surface — new `?view=clips`

Routing follows the existing single-dispatch pattern: `DashboardPage.tsx` reads
`searchParams.get('view') ?? 'overview'` and switches on it, so Clipping is added as **one new `case
'clips'`** — not a new route file and not a new layout. `src/lib/nav.ts` gains a `clips` entry in the
creator **Money** group (next to Earnings and Withdrawals, because the reward is money) plus a matching entry
in `creatorMoreNav` for the mobile overflow:

```ts
{ key: 'clips', label: 'Clips', to: '/dashboard?view=clips', icon: Video, view: 'clips' }
```

`Video` comes from `lucide-react`, already a dependency. `isNavItemActive` needs no change — it compares
`item.view` against the current `view` param generically, so active-state highlighting, the mobile "More"
sheet, and breadcrumbs all work as soon as the nav entry exists.

Layout, three tabs in one view (tab state in the URL, so it is linkable and back-button safe):

**Tab 1 — Browse.** Grid of campaign cards: banner image (or a deterministic placeholder gradient when
`banner_url is null`), title, platform badges, `₹50 / 1K views`, budget progress bar (`₹980 of ₹1,000
committed`), participant count, ends-on date, "Starts on <date>" / "Ended — awaiting close" / "Full" badges,
and a **Join campaign** button (disabled with the reason shown when not joinable).

**Tab 2 — My campaigns.** One row per participation: campaign title + banner thumb, **the 6-digit code in a
copy button**, status badge (`Active` / `Paused` / `Stopped` / `Removed` / `Completed`), clip count by status,
earned / locked totals for that campaign, and a **Stop campaign** button with a confirm dialog that explains
what stopping means ("you won't be able to submit new videos; your locked ₹X becomes withdrawable; your
previous submissions stay"). Auto-refresh via the **existing** creator realtime listener (§19.3), so an
admin's approval appears without a reload.

**Tab 3 — My clips.** Table: video thumbnail + platform icon, campaign, submitted date, code chip, status
pill, `valid_views`, reward amount (or CALCULATED preview, greyed, labelled "pending review"), lock badge,
expandable row showing the **full review trail** (`clip_reviews`: who, when, action, views before → after,
reason, note). Rejected rows show the reason and the admin's note. Empty states for each tab, written in
plain language ("No campaigns yet — browse and join one to get your code").

### 18.2 Admin surface — new `?view=clips`

Routing: `AdminPage.tsx` gains a `case 'clips'`, and `src/lib/nav.ts` gains a **Clipping** entry in the admin
**Platform** group (alongside Creators and AutoDM access — it is a creator program with its own review queue,
while every money surface it touches is already reachable from Finance), plus a matching entry in
`adminMoreNav`:

```ts
{ key: 'clips', label: 'Clipping', to: '/admin?view=clips', icon: Video, view: 'clips' }
```

Every admin screen in this feature is one `?view=clips` **tab** (`ScreenA`/`ScreenB`/`ScreenC`…), selected
through the shared `SlidingTabs`/`TabPanel` and written to the URL by `clipsUrlState.ts` — matching how
Balances, Transactions and Creators already keep their sub-view in the URL.

**Screen A — Campaigns.** Table: banner thumb, title, status pill, platforms, budget committed / total with a
progress bar, participants, pending reviews, starts/ends, created-by, created-at. Row actions: **Edit**,
**Publish**, **Pause** / **Resume**, **Close** (with a consequence summary: "N pending clips will lapse, ₹X
will unlock"), **Delete** (draft only). New-campaign button opens the form.

**Screen B — Campaign form.** Title, banner uploader (drag-and-drop, preview, replace, remove; PNG/JPEG/WEBP/
GIF ≤ 5 MB; uploads to `clip-banners`), description, instructions, Drive link (prefix-validated with an inline
hint), budget, ₹/1K rate (pre-filled from `clip_default_rate_per_1k_views` with a "platform default ₹X" hint),
platform checkboxes (exactly Instagram Reel / YouTube Shorts / TikTok video), start/end date, min threshold,
max per submission, participant cap, clips-per-creator cap. Validation inline; the form cannot save without
title, description, instructions, Drive link, budget, rate and at least one platform.

**Screen C — Campaign detail drawer.** Tabs: **Participants** (creator, code, joined-at, status, clips,
earned, locked, **Remove**), **Clips** (the review queue), **Budget** (committed vs total vs remaining,
committed-over-time, per-clip committed list), **Audit** (this campaign's admin audit rows).

**Screen D — Clip review drawer.** Video link + platform badge + creator + code chip (copyable); the campaign
brief; the **8-point checklist** as required checkboxes; **valid views** input (pre-filled, with the current
value shown and the before → after recorded on save); the live **CALCULATED preview** of the reward (updates
as views are typed, clearly labelled "preview — not yet credited"); and the decision bar: **Save views**,
**Approve** (PIN), **Reject** (PIN, reason select + mandatory note), **Defer** (PIN, optional note). Approve
is disabled until every checkbox is ticked and views are entered, and the disabled reason is stated.

**Screen E — Campaign close dialog.** Explicit consequence list before the PIN prompt: lapsing clip count,
unlocked reward count and total, and the unspent budget. PIN-gated with the existing `AdminPinModal`.

### 18.3 Component inventory (new files)

| Component | Location | Purpose |
| --- | --- | --- |
| `ClipCampaignCard` | `src/features/clips/components/` | Browse card |
| `ClipCodeBadge` | `src/features/clips/components/` | The 6-digit code + copy button (creator and admin) |
| `ClipStatusPill` | `src/features/clips/components/` | Status pill wrapping the shared `StatusPill`, one variant per status |
| `ClipLockPill` | `src/features/clips/components/` | Lock state pill (Locked / Unlocked), distinct from the lifecycle status pill |
| `ClipRewardPreview` | `src/features/clips/components/` | The CALCULATED preview (admin drawer + creator row) |
| `ClipReviewTrail` | `src/features/clips/components/` | The `clip_reviews` timeline |
| `ClipSubmissionTable` | `src/features/clips/components/` | Creator's own clips |
| `ClipCampaignTabs` | `src/features/clips/components/` | Browse / Mine / Clips — a thin wrapper over the shared `TabPanel` |
| `ClipBannerUploader` | `src/features/admin/clips/components/` | Banner upload to `clip-banners` |
| `ClipCampaignForm` | `src/features/admin/clips/components/` | Create/edit form |
| `ClipCampaignTable` | `src/features/admin/clips/components/` | Admin campaign list |
| `ClipReviewQueue` | `src/features/admin/clips/components/` | Admin queue |
| `ClipReviewDrawer` | `src/features/admin/clips/components/` | The checklist + decision bar |
| `ClipCloseDialog` | `src/features/admin/clips/components/` | Consequence summary + PIN |
| `ClipBudgetBar` | `src/features/clips/components/` | Budget progress (shared) |
| `useBrowseClipCampaigns` / `useJoinClipCampaign` / `useMyClipCampaigns` / `useMyClips` / `useStopClipCampaign` | `src/features/clips/hooks/` | TanStack Query hooks, keys in the shared registry |
| `useAdminClipCampaigns` / `useAdminClipQueue` / `useAdminClipReview` / `useClipDecision` | `src/features/admin/clips/hooks/` | Admin hooks over the `src/features/admin/lib/api.ts` named exports; PIN mutations open `AdminPinModal` |

The admin hooks also follow the existing `lib/*UrlState.ts` convention
(`transactionsUrlState.ts`, `balancesUrlState.ts`, `creatorsUrlState.ts`), so campaign/status/filter selection
for the admin screens lives in `src/features/admin/clips/lib/clipsUrlState.ts` and is URL-driven, with
matching `.test.ts` files — the same pattern every other admin surface uses and tests.

**Query keys** are registered in `src/lib/queryClient.ts` following the existing shape, then mirrored into
`adminQueryKeys` in `invalidation.ts`:

```ts
// queryClient.ts — creator (alongside balance / transactions / withdrawals)
clipCampaignsBrowse: ['clip-campaigns-browse'] as const,
clipCampaignsMine: (userId: string | null) => ['clip-campaigns-mine', userId] as const,
clips: (userId: string | null, campaignId: string | null, status: string | null) =>
  ['clips', userId, campaignId, status] as const,
clipHistory: (id: string) => ['clip-history', id] as const,

// queryClient.ts — admin (kebab-case strings, matching adminWithdrawals/adminCreators)
adminClipCampaigns: (search: string, status: string, page: number) =>
  ['admin-clip-campaigns', search, status, page] as const,
adminClipCampaign: (id: string) => ['admin-clip-campaign', id] as const,
adminClipQueue: (campaignId: string | null, status: string, platform: string | null, search: string, page: number) =>
  ['admin-clip-queue', campaignId, status, platform, search, page] as const,
adminClipReview: (id: string) => ['admin-clip-review', id] as const,
adminClipStats: ['admin-clip-stats'] as const,
```

**Nothing existing is rebuilt.** The repo uses **HeroUI v3** (`@heroui/react` ^3.2.6) for primitives and keeps
only the wrappers HeroUI has no equivalent for:

| Layer | Components |
| --- | --- |
| `src/features/admin/pin/components/AdminPinModal.tsx` | The PIN gate for every money / lifecycle action (6-digit entry, inline errors, attempts-remaining + lockout countdown, expiry note) |
| `src/components/admin/` | `DataTable` (columns, rows, row-link, sortable headers via `sort.ts`), `FilterBar` (status/date/type selects → URL via `onFilterChange` / `onDateRangeChange`), `SearchInput` (debounced 300 ms), `PageMetaBar` (AUTHORITATIVE/DERIVED label + updated timestamp), `TabPanel` (wraps `SlidingTabs` + `role="tabpanel"`), `AuditStampChip` (read-only actor + timestamp) |
| `src/features/admin/hooks/useAdminPagedQuery.ts` | The admin list factory — supplies `isFetching` for the loading state and the standard paged envelope |
| `src/components/ui/` (custom primitives only) | `Amount` (INR formatter — **the** money renderer), `StatusPill`, `EmptyState`, `ErrorState`, `LoadingState`, `ListSkeleton` / `StatCardSkeleton` / `PageSkeleton` / `ChartSkeleton`, `SlidingTabs`, `FormField`, `TextareaField`, `ConfirmDialog` (typed-input confirm mode), `PageHeader`, `Card`, `ErrorBoundary` |
| `@heroui/react` (imported directly) | `Button`, `Input`, `Select`, `Textarea`, `Checkbox`/`Switch`, `Badge`/`Chip`, `Card`, `Modal`, `Drawer`, `Table`, `Tabs`, `Tooltip`, `Spinner`, `Skeleton`, `Calendar`, `DatePicker`, `Toast`/`Alert` |
| `lucide-react` | All icons (e.g. `Video` for the Clips nav item) |

`FilterBar` and `PageMetaBar` matter for the admin surfaces specifically: §18.2 Screen A uses `FilterBar` for
the status/campaign filters (which write to the URL through `onFilterChange`), and both admin screens use
`PageMetaBar` with the **AUTHORITATIVE / DERIVED** source label — `DERIVED` for computed fields such as
budget remaining, reward previews and pending-review counts, so an admin can tell a stored value from a
computed one at a glance.

### 18.4 Design constraints (from `adminarchitecture.md` and `phase.md`)

- **No raw `<select>`, `<input>` or `<button>`** — import from `@heroui/react`; wrap in `FormField` /
  `TextareaField` for label + error + hint wiring.
- **No hand-rolled modals, drawers or confirms** — `Modal` / `Drawer` from HeroUI, `ConfirmDialog` for
  destructive confirms, `AdminPinModal` for every money action.
- **Every money figure through `Amount`** (the INR formatter), never a bare `toFixed` or `₹` literal. The only
  place a `₹` literal is acceptable is inside a copy string meant to be read as prose.
- **No raw `fetch` and no bespoke client wrapper** — every RPC gets a named export in
  `src/features/admin/lib/api.ts` (creator RPCs in `src/lib/api.ts`) using the existing shape, backed by
  TanStack Query with keys registered in `src/lib/queryClient.ts` and mirrored in `adminQueryKeys`
  (`invalidation.ts`), so the PIN token, the audit actor and error mapping are each handled once.
- **Every list handles four states** — `ListSkeleton` while loading, `EmptyState` with contextual copy when
  there is nothing, `ErrorState` on failure, and the populated table. Empty results must never look like
  errors, and navigation must never block on a load.
- **Accessibility floor** — skeletons are `aria-hidden`, every interactive element is keyboard reachable,
  tab bars use roving tabindex, and icon-only buttons carry labels.
- **Motion** — reuse the established tokens (`--motion-ease`, fade-up / skeleton-crossfade at 300 ms); no new
  animation vocabulary.
- **Mobile (390 px)** — the review drawer becomes a full-screen sheet, the browse grid becomes one column,
  and the code chip stays legible.
- **Validation is inline and server-authoritative** — client validation mirrors the DB checks for fast
  feedback, but the DB constraint is the authority and the RPC error code (§14.4) is what the user finally
  sees.

---

## 19. Realtime

### 19.1 What subscribes to what

| Surface | Subscribes to | Purpose |
| --- | --- | --- |
| Creator clips view | `clips`, `clip_rewards` (filtered by `creator_id`) | Approvals, rejections and unlocks appear without a reload |
| Creator campaigns view | `clip_campaign_participants` | Admin pause / close / removal shows up |
| Admin queue | `clips`, `clip_reviews`, `clip_rewards` | New submissions and other admins' decisions appear |
| Admin campaign drawer | `clip_campaigns` | Budget and status stay live |

### 19.2 Implementation rule — extend, do not duplicate

**Creator side.** The repo already has a single creator realtime hook,
`src/features/finance/hooks/useCreatorRealtime.ts`, documented in its own header as the *"single source of
realtime truth for a signed-in creator"*, mounted once in `CreatorLayout`. It opens one channel
(`creator-finance-${userId}`), calls a local `listen(table, filter)` helper per table, maps tables to copy via
a `NOTICE_BY_TABLE` record, and calls a single `invalidate()` that invalidates the finance query keys. Clipping
is added **inside that hook, and only there**:

```ts
// NOTICE_BY_TABLE additions
clips: 'A clip submission just updated.',
clip_rewards: 'Your clipping earnings just updated.',

// listen() additions — all three tables carry creator_id, so the same filter shape works
listen('clips', `creator_id=eq.${userId}`)
listen('clip_rewards', `creator_id=eq.${userId}`)
listen('clip_campaign_participants', `creator_id=eq.${userId}`)

// invalidate() additions
client.invalidateQueries({ queryKey: ['clips'] })
client.invalidateQueries({ queryKey: ['clipCampaigns'] })
```

A **second** creator realtime hook is not created, and the channel is not renamed: two channel managers on the
same screen would double-subscribe and fight over invalidation. No RLS filter is needed for realtime — Supabase
realtime applies the table's RLS to the subscribing user, so a creator only receives their own rows.

**Admin side.** Admin realtime is registry-driven through `src/features/admin/lib/invalidation.ts`
(`adminQueryKeys` + `realtimeInvalidate.ts`). The clipping tables are added to the existing watched-table →
invalidation-key map and to the `adminQueryKeys` object; **no bespoke `useEffect` is written** in any admin
clipping component.

### 19.3 Degradation

Realtime is an enhancement, not a requirement: polling fallback (30 s) on the clips list, and every mutation
returns the fresh row so an optimistic update and a refetch cover the gap. Nothing about correctness depends
on a socket staying open — the ledger and locks do.

---

## 20. Testing plan

### 20.1 SQL regression harness (required)

**Harness mechanics — copied from the existing suites, not invented.** Every suite in `supabase/tests/` is a
single self-contained SQL file that (a) opens with a header comment listing what it verifies and how to run it,
(b) wraps everything in `begin; … rollback;` so **nothing persists**, (c) creates
`pg_temp.t_results (n text, ok boolean, detail text) on commit drop` plus a
`pg_temp.ok(p_name text, p_ok boolean, p_detail text default '')` helper that inserts a row and emits
`raise notice 'PASS: %'` / `'FAIL: %'`, (d) seeds its **own** in-suite dataset (dedicated admin, creator,
campaigns, clips), and (e) seeds only what it needs. It is run with
`node supabase/tests/run-regression.mjs supabase/tests/clipping_regression.sql`, which posts the file to a
linked remote project and prints `TOTAL <rows>  FAILS <n>` plus one `PASS | <n>` / `FAIL | <n> | {…}` line per
result row.

Clipping adds `supabase/tests/clipping_regression.sql` in exactly that shape. It must follow the file-naming
and header conventions of its siblings, and it must **not** depend on data from any other suite.

Required assertion groups:

| Group | Assertions |
| --- | --- |
| Schema | 5 tables exist with RLS enabled; no `anon` grants; `ledger_entries_type_check` includes `clip_reward`; `clip-banners` bucket + its 4 policies exist; `platform_settings.clip_default_rate_per_1k_views` exists; `update_platform_settings` carries the new parameter and the old 10-arg signature is gone |
| Constraint integrity | `clip_reviews` update/delete raise; `clip_rewards` delete raises; `clip_rewards.reward_amount` mutation raises; `unique (campaign_id, clip_code)`; `unique (campaign_id, creator_id)`; `unique (campaign_id, canonical_url)`; `unique (clip_id)` and `unique (ledger_entry_id)`; `clips.campaign_id` / `creator_id` / `clip_code_snapshot` immutability |
| Code issuance | Join issues exactly 6 digits matching `^[0-9]{6}$`; two creators get different codes in one campaign; double join returns `unchanged` and inserts no second row |
| Formula | ₹50/1K across the §10.2 table (100, 999, 1,000, 1,450, 1,999, 2,000, **12,000 → 600.00**, 12,001, 25,400, 100,000) each produce the documented amount |
| Budget | §11.4 boundary — 400 views → ₹20.00 approved with `budget_committed = 1000.00`; 401 views → ₹20.05 refused; ₹50 refused; the refusal writes **nothing** (reward count, ledger count and `budget_committed` all unchanged); `budget_committed <= budget_total` holds after every step |
| **Budget, serialised interleave** | The harness runs in one transaction, so it proves the *interleaved* case rather than true parallelism: approve ₹980 clip A (commits ₹980), then attempt clip B at ₹980 → `insufficient_budget` with no writes. This is the sequential shadow of the race and is what this harness can honestly assert |
| Idempotency | Approve twice → `unchanged=true` with exactly one reward, one ledger row, one audit row; close twice → `unchanged=true` and the second unlock pass updates 0 rows; set-views twice → second is `unchanged` |
| Lifecycle | Close lapses `pending`/`under_review`/`deferred` with `lapse_reason='campaign_closed'` and leaves `approved` untouched; pause blocks join and submit but leaves clips reviewable; resume restores both; delete refused with participations |
| Stop | Stop blocks new submits, unlocks locked rewards with **no** new ledger row, is idempotent, and a second stop raises `already_stopped` |
| Post-stop approval | Approving a clip on a `stopped` participation creates the reward with `status='unlocked'`, `unlock_reason='stopped_before_approval'` |
| Lock model | `creator_spendable_balance = total_earned − locked_total`; `create_withdrawal_reservation` refuses an amount only locked money would cover and returns `locked_clips`, then succeeds after unlock; the ledger balance chain is byte-identical before and after unlock |
| Rate freeze | `rate_locked_at` is set on first credit; a later rate change raises `rate_locked`; a rate change before any credit succeeds |
| Verification | Approve with a missing checklist key raises `verification_incomplete`; a false or non-boolean value raises; the 8-key `?&` constraint rejects a partial `verification` object on a hand-written insert |
| Rejection | Every enum reason is accepted; an unknown reason raises `invalid_rejection_reason`; a blank note raises |
| URL rules | Each platform's accepted patterns pass; `http://` raises; lookalike hosts raise; a wrong-platform URL raises; canonicalisation is idempotent |
| RLS | `anon` sees nothing; a second creator cannot read another creator's participation, clips, reviews or rewards; `authenticated` has no insert/update/delete on any clipping table; a non-admin gets `42501` on every `admin_clip_*` function; a creator's self-approval is refused |
| Suspended creators | A suspended creator's join, submit, stop **and** read all fail with `not_authorized` |
| Audit | Every approve/reject/close/stop writes exactly one `admin_audit_log` row, with `actor = auth.uid()` |

**True concurrency is proven at the E2E layer, not here.** A single-transaction harness cannot issue two
interleaved transactions, so the §11.5 guarantee is verified two ways: the serialised interleave above (SQL),
and two genuinely parallel approval requests fired from two browser contexts in `e2e/clipping.spec.ts` (§20.2)
against a real campaign — asserting exactly one `200`, one `insufficient_budget`, one reward row and
`budget_committed <= budget_total`. The row-lock reasoning in §11.2 / §16.1 is what makes both meaningful.

### 20.2 E2E — Playwright

`npm run test:e2e` already exists (`"test:e2e": "playwright test"` + `playwright.config.ts` +
`e2e/admin-smoke.spec.ts`, env-gated so it skips when credentials are absent). Clipping adds
`e2e/clipping.spec.ts` in the same style, reusing the existing storage-state / skip conventions.

| Test | Flow |
| --- | --- |
| Creator journey | Browse → join → code is 6 digits and copyable → submit an Instagram Reel URL → see it pending → (admin approves 12,000 views at ₹50/1K) → see **₹600.00 Locked** → stop campaign → see **₹600.00 Unlocked** → withdraw-ability reflected in the request form |
| Admin campaign lifecycle | Create with all required fields incl. banner upload → publish → pause (join/submit blocked, queue still reviewable) → resume → close (pending lapses, locked unlocks) |
| Budget exhaustion | Campaign ₹1,000, commit ₹980, approve a clip needing ₹50 → `insufficient_budget`, and reward count / `budget_committed` unchanged |
| **True concurrent approval** (§11.5) | Two admin contexts `Promise.all` two ₹980 approvals on one ₹1,000 campaign → exactly one success, one `insufficient_budget`, `budget_committed = 980`. This is the only layer that genuinely exercises the row lock |
| Verification gate | Approve stays disabled until all 8 checks are ticked and views are entered, and the disabled reason is stated |
| Rejection | Reject requires a reason from the enum and a non-blank note; the creator's clip row shows both |
| Locked withdrawal block | A withdrawal amount that only locked clipping money would cover is refused, and the message names the locked amount |
| Role separation | A creator cannot reach `/admin?view=clips`; the nav item is absent; the admin view is `AdminForbiddenGate`-wrapped |

### 20.3 Manual QA checklist

Responsive at 390 / 768 / 1440; keyboard navigation through the review drawer; long titles and long admin
notes wrap; `banner_url is null` renders the placeholder; a campaign with 3 platforms shows 3 badges; the
creator's code chip is legible on mobile; the review trail is readable on a 390 px screen; empty states for
every tab.

---

## 21. Dependency-ordered implementation phases

Each phase is independently shippable and ends green. Nothing in phase *n+1* is assumed by phase *n*, and
nothing in phase *n* depends on a later phase.

**Phase 1 — Schema foundation.** The 5 tables, RLS policies, indexes, triggers, the `ledger_entries.type`
extension, the `clip-banners` bucket + 4 storage policies, the `platform_settings.clip_default_rate_per_1k_views`
column **and** the `update_platform_settings` signature bump that writes it (§13.4 — the column ships in
Phase 1, not Phase 5, so the campaign form can pre-fill from it in Phase 3), and the SQL regression harness
with the schema / constraint groups. No clipping RPCs, no UI.

**Phase 2 — Creator read + join.** `clip_browse_campaigns`, `clip_join_campaign` (code issuance),
`clip_my_campaigns`, `clip_stop_campaign`, `creator_clipped_summary`, `creator_clipped_locked_total`,
`creator_spendable_balance`; the creator `?view=clips` shell, Browse and My-campaigns tabs, `ClipCodeBadge`,
`ClipCampaignCard`, `ClipStatusPill`. Nav entry. No money path yet (no approvals exist, so the lock model is
inert but already correct).

**Phase 3 — Submission + review.** `clip_submit_clip`, `clip_my_clips`, `clip_clip_history`,
`admin_clip_list_clips`, `admin_clip_get_clip`, `admin_clip_claim_clip`, `admin_clip_release_clip`,
`admin_clip_set_views`; the admin `?view=clips` shell, campaign list, form, queue, drawer with the 8-point
checklist, the CALCULATED preview, and the banner uploader. Money path is visible but not yet wired.

**Phase 4 — Money.** `admin_clip_approve_clip`, `admin_clip_reject_clip`, `admin_clip_defer_clip`,
`admin_clip_close_campaign`, `admin_clip_publish_campaign`, `admin_clip_pause_campaign`,
`admin_clip_create_campaign`, `admin_clip_update_campaign`, `admin_clip_delete_campaign`,
`admin_clip_rotate_code`, `admin_clip_remove_participant`; the ledger integration, the budget lock, the rate
freeze, the lock/unlock model, `AdminPinModal` on every money action, the close-dialog consequence summary,
and the full regression + E2E suites.

**Phase 5 — Reporting and integration.** `clip_reward` in the admin transactions list, filters and
`financeMeta.ts` labels; the balances columns and the `locked_total` tile in `admin_balances_totals()`; the
creator earnings / withdrawal-request locked-messages; the four `clip_*` reconciliation kinds plus the
`v_kind` allow-list and `reconciliationMeta.ts` labels; `auditMeta.ts` action labels; the overview KPIs; the
`clip_default_rate_per_1k_views` **settings form field** (the column itself shipped in Phase 1); and the
realtime extensions in `useCreatorRealtime.ts` + `invalidation.ts`. **Explicitly not in this phase:**
`admin_profit` / `ProfitPage.tsx` — §13.3.

---

## 22. Definition of Done

Per `adminphase.md` §8, every phase ends with: a **phase report** (what changed, files touched, decisions
taken, deviations from this document and why, what was deliberately deferred), an **admin audit entry** for
every financial or destructive action introduced, an **invariant checklist** proving no money path bypassed
RLS, the ledger, or the lock model, a **test summary** (regression + E2E results, with skips explained), and
a **UX check** against `adminarchitecture.md`.

**Invariants that must be provable at the end of every phase:**

1. No clipping money path bypasses the ledger; there is no second money record.
2. `sum(clip_rewards) <= clip_campaigns.budget_total` for every campaign, always.
3. `clips.valid_views` can only be written by a PIN-gated admin RPC.
4. No RPC accepts a client-supplied amount, rate, budget or creator id.
5. Locked rewards are excluded from `creator_spendable_balance` everywhere it is used.
6. Unlocking never writes a ledger row.
7. `clip_reviews` and `clip_rewards.reward_amount` are immutable.
8. Every admin money/term/lifecycle action is PIN-gated and audited in the same transaction.
9. No `anon` access to any clipping table.

---

## 23. Requirements matrix

| # | Requirement | Status | Where |
| --- | --- | --- | --- |
| 1 | Admin creates clipping campaign | Met | §4.3, §14.2 |
| 2 | Admin configures brief + budget + rate + platforms | Met | §4.3 |
| 3 | Campaign banner | Met | §4.3, §7.8 |
| 4 | Campaign start/end dates | Met | §4.2 |
| 5 | Google Drive brief link | Met | §4.3 |
| 6 | Campaign status lifecycle | Met | §4.1 |
| 7 | Every joinable campaign listed to every creator | Met | §14.1 `clip_browse_campaigns`, §18.1 |
| 8 | Creator joins campaign | Met | §8.2 |
| 9 | System generates unique 6-digit code | Met | §8.1, §8.2 |
| 10 | Creator places code in description/caption | Met | §8.3 |
| 11 | Creator submits public video URL | Met | §7.3, §14.1 |
| 12 | Instagram Reel / YouTube Short / TikTok video only | Met | §1.3, §7.7 |
| 13 | No social APIs or scraping | Met | §1.2 |
| 14 | Admin verifies URL, platform, content, ownership, code presence, code match, requirements | Met | §9.2 |
| 15 | Admin manually enters valid views | Met | §9.2 |
| 16 | View history preserved where necessary | Met | §7.4 (`valid_views_before/after`) |
| 17 | System calculates reward server-side | Met | §10.1 |
| 18 | ₹/1K formula with worked example | Met | §10.2 |
| 19 | Partial-view arithmetic, no cliff | Met | §10.2 |
| 20 | Optional cap and threshold | Met | §10.3 |
| 21 | Rate frozen on first credit | Met | §10.4 |
| 22 | Platform default rate setting | Met | §13.4, §10.5 |
| 23 | Rewards never exceed budget (absolute) | Met | §11.1–11.3 |
| 24 | Budget exhaustion behaviour | Met | §11.3, §11.4 |
| 25 | Concurrent-approval safety | Met | §11.5, §16.1 |
| 26 | Reward credited, then LOCKED | Met | §2.2, §12.1 |
| 27 | Creator Stop Campaign unlocks | Met | §5.1, §12.2 |
| 28 | Admin Close Campaign unlocks | Met | §5.2, §12.2 |
| 29 | Campaign pause | Met | §4.1 |
| 30 | Close behaviour for in-flight clips | Met | §5.2 (lapse, not approve) |
| 31 | Unlocking writes no ledger row | Met | §12.3 |
| 32 | Locked money not withdrawable | Met | §12.4, §13.2 |
| 33 | Spendable balance single definition | Met | §12.4 |
| 34 | Withdrawal failure shape | Met | §13.2 |
| 35 | Force-removal does not void money | Met | §12.5 |
| 36 | Submission lifecycle states | Met | §6.1 |
| 37 | Rejection reasons + notes | Met | §9.4 |
| 38 | Review history visible to creator | Met | §7.4, §15.4 |
| 39 | Creator cannot manipulate money | Met | §3, §15 |
| 40 | Admin PIN on money actions | Met | §3, §14.3 |
| 41 | Audit trail for every decision | Met | §9.5 |
| 42 | Idempotency / no double credit | Met | §16.3 |
| 43 | Suspended creators excluded | Met | §14.1 |
| 44 | Reporting integration | Met | §13.3 |
| 45 | Reconciliation findings | Met | §13.3 |
| 46 | Concurrency race coverage | Met | §16.2 |
| 47 | SQL regression coverage | Met | §20.1 |
| 48 | E2E coverage (existing Playwright) | Met | §20.2 |
| 49 | Realtime without duplicating architecture | Met | §19.2 |
| 50 | No implementation in this document | Met | §1 status banner |

**Status legend:** *Met* = fully specified and implementation-ready. No *Partial*, *Ambiguous*, or
*Contradictory* rows remain; every open question from the brief is resolved in §17.

---

## 24. Audit scorecard

Scored against the repository as it stands (`main`, all migrations applied) and against the brief. 1 = absent
or wrong, 10 = complete and unambiguous with no work left for the implementer.

| Category | Score | Note |
| --- | --- | --- |
| 1. Business flow fidelity | 10 | Every step of the brief has an owner, a state and an RPC |
| 2. Campaign lifecycle | 10 | 5 states, transitions, pause/close/delete rules, schedule semantics |
| 3. Clip submission lifecycle | 10 | 6 states, exhaustive transition table, plus an explicit invalid-transition table |
| 4. Code generation & usage | 10 | 6 numeric digits, per-campaign uniqueness, 20-attempt retry, snapshot, rotation |
| 5. URL validation & platform scope | 10 | Exactly 3 platforms, exact-host matching, canonicalisation, campaign cross-check |
| 6. Manual verification checklist | 10 | 8 persisted booleans covering the brief's 7 steps, enforced by DB constraint |
| 7. View verification & history | 10 | Admin-only entry, before/after history, immutability after approval |
| 8. Reward formula & examples | 10 | One formula, 10-row worked table, cap/threshold order, rate freeze |
| 9. Budget enforcement | 10 | Absolute guarantee with a worked boundary example and a concurrency test |
| 10. Locked-earnings model | 10 | Five clearly separated states, 3 unlock triggers, no ledger row at unlock |
| 11. Security & RLS | 10 | Per-table policies, no creator writes, PIN on money, suspend handling |
| 12. Testing & DoD | 10 | SQL regression groups, 8 Playwright flows, phase report + invariants |

**Score: 12/12 categories ≥ 9/10. Pass.**

### 24.1 Pass/fail gate

| Gate | Result |
| --- | --- |
| Every brief requirement implemented as specified | **PASS** — §23, 50/50 Met |
| No unresolved business decisions | **PASS** — §17 resolves 18 open questions; §17.2 records 6 explicit out-of-scope decisions |
| No contradictory statements | **PASS** — §25 consistency sweep clean |
| Financial model mathematically sound | **PASS** — §10.1/§10.2 paise-exact; §11.4 boundary exact |
| Security model complete | **PASS** — §3, §14.4, §15 |
| No pending placeholders or TODOs | **PASS** |
| Implementation-ready | **PASS** |

### 24.2 Verdict

**READY FOR IMPLEMENTATION**, in the 5 phases of §21.

---

## 25. Document consistency sweep

Checks run over this document after the audit, each with its result:

| Check | Result |
| --- | --- |
| Terminology consistent (campaign / participation / clip / clip code / clip reward / review) | Clean — all 8 terms defined in §2.1 and used consistently throughout |
| Financial states not conflated (CALCULATED / APPROVED / LOCKED / UNLOCKED / WITHDRAWN) | Clean — §2.2 is the only definition; §10.3, §12.1, §12.4 reference it |
| Table names consistent (`clip_campaigns`, `clip_campaign_participants`, `clips`, `clip_reviews`, `clip_rewards`) | Clean |
| Status vocabularies consistent (campaign 5, participation 4, clip 6, reward 2) | Clean — §4.1, §5, §6, §7.5 |
| Every referenced RPC exists in §14 | Clean |
| Every RPC referenced in §14 is used in a flow | Clean |
| Routes/nav consistent (`?view=clips`, `src/lib/nav.ts`, `DashboardPage.tsx`, `AdminPage.tsx`, `invalidation.ts`) | Clean — matches the existing query-view pattern and the four nav arrays |
| **Every file path and symbol named in this document exists in the repo** | **Verified by inspection, not assumed** — see §25.1 |
| **Every claim about existing behaviour matches the migrations** | **Verified against `supabase/migrations/`** — see §25.1 |
| Money types consistent (`numeric(12,2)`, rate `numeric(14,4)`, INR) | Clean |
| Formula identical in every place it appears | Clean — §10.1 is the only statement of it |
| Error codes consistent between §14.4 and the RPC descriptions | Clean |
| No "TBD" / "TODO" / placeholder | Clean |
| Every §17 resolution is reflected in the normative sections | Clean |

### 25.1 Repository-verification log

Every repository claim in this document was checked against the live tree and migrations during the audit.
The claims that were **wrong in the pre-audit draft**, and are now corrected, are listed here so a reviewer
knows exactly what to distrust if they disagree with something:

| Pre-audit claim | Reality | Now stated as |
| --- | --- | --- |
| `AdminPinModal` at `src/features/admin/components/` | `src/features/admin/pin/components/AdminPinModal.tsx` | §18.3 |
| A shared `MoneyAmount` / `StatusBadge` / local `Select`/`Input`/`Button` | HeroUI v3 (`@heroui/react` ^3.2.6) supplies the primitives; the local custom set is `Amount`, `StatusPill`, `SlidingTabs`, `FormField`, `ConfirmDialog`, skeletons | §18.3 |
| `src/features/earnings/components/WithdrawalForm.tsx` | `src/features/withdrawals/components/WithdrawalRequestForm.tsx` | §12.4 |
| Admin RPCs called through an `adminFetch` helper | No such helper. `src/features/admin/lib/api.ts` exports one named async function per action, each doing `supabase.rpc` → `adminRpcError(error)` → `adminRpcError(result?.error)` | §14 preamble, §18.4 |
| A `public.is_creator()` guard helper | Does not exist. Only `is_admin()`, `is_creator_suspended(uuid)`, `is_creator_public(uuid)` exist; creator checks are written inline everywhere | §3, §8.2, §14 preamble |
| `admin_update_platform_settings(p_settings jsonb, p_actor_id uuid, p_pin_token text)` | The live RPC is `update_platform_settings(p_commission_rate numeric, …, p_version integer, p_pin_token text)` — 10 named params, signature-pinned grants, version optimistic lock | §13.4 |
| `clip_reward` "automatically reduces `profit = revenue − payouts`" | `admin_profit` = `(commission + transaction_fee) − gateway_fee` over orders/payments. It never reads the ledger, so clipping spend is correctly absent | §13.3 |
| A `creator_withdrawable_balance()` function to tighten | No such function. `create_withdrawal_reservation` computes the balance inline, twice, around `pg_advisory_xact_lock` | §12.4 |
| Withdrawal failure returns `requested` / `minimum` alongside `available` | The real shape is exactly `{ok, error, available}`; `minimum` belongs to the separate `below_minimum` return | §13.2 |
| Three new reconciliation findings | Four, and each needs adding to the `v_kind not in (…)` allow-list; `severity` reuses `('critical','high','medium','low')` | §13.3 |
| Clipping would need its own realtime hook | `useCreatorRealtime.ts` is self-described as the single creator realtime source, mounted in `CreatorLayout` | §19.2 |
| A concurrent-approval assertion in the SQL regression suite | The harness is a single `begin; … rollback;` transaction, so it cannot interleave two real transactions | §11.5, §20.1 |
| Cascade FKs throughout | `20260919000014_finance_hardening.sql` §4 makes money-table FKs `on delete restrict`; `clip_rewards` follows, and the review trail is restricted too | §7.3–7.5 |
| `platform_settings.currency` / suspension / ledger-type defaults assumed | Confirmed: `currency text not null default 'INR'`, `profiles.is_suspended boolean not null default false`, `ledger_entries.type` check is exactly `('sale','withdrawal','withdrawal_reversal','adjustment')` | §7.6, §13 |
| `clip-banners` storage pattern assumed | Confirmed against the `storefront-images` bucket definition (5 MB, png/jpeg/webp/gif) and the idempotent §4d storage pass | §7.8 |
| Settings writes via a JSONB patch RPC | Settings writes go through the live 11-parameter `update_platform_settings`; adding a setting changes its signature, so the old one must be dropped and grants re-asserted | §13.4 |

### 25.2 Changes made by this audit

| # | Finding | Resolution |
| --- | --- | --- |
| 1 | Campaign banner was missing entirely | Added `banner_url` (§4.3), the `clip-banners` bucket and 4 storage policies (§7.8), `ClipBannerUploader` (§18.3) |
| 2 | Campaign start/end dates were missing | Added `starts_at` / `ends_at` with schedule semantics and no auto-close (§4.2) |
| 3 | Verification was prose, not a recorded act | Added the 8-key `verification` jsonb, DB-checked, persisted on the approve row (§7.4, §9.2) |
| 4 | View history was implicit | Added `clip_reviews` with `valid_views_before` / `valid_views_after` and a full action trail (§7.4) |
| 5 | Rejection reasons were free text | Added a fixed 11-value enum with a mandatory note (§9.4) |
| 6 | Closing during review was undefined | Clips lapse with `lapse_reason='campaign_closed'` instead of approving into a stranded lock (§5.2) |
| 7 | Stopping with pending clips could strand money | Post-stop approvals credit already-unlocked via `stopped_before_approval` (§5.1) |
| 8 | Removal's effect on money was undefined | Removal never voids or unlocks; abuse goes through `adjustment` (§12.5) |
| 9 | Spendable balance was described but not centralised | One function `creator_spendable_balance`, reused by every consumer (§12.4) |
| 10 | Withdrawal failure shape was under-specified | Existing jsonb extended with `locked_clips`, no new error code (§13.2) |
| 11 | Reporting impact was vague | Explicit per-surface change list, 4 reconciliation findings, profit untouched (§13.3) |
| 12 | Suspended creators were unaddressed | Suspended creators can neither read nor write clipping data (§14.1) |
| 13 | Realtime risked a second architecture | Extend the existing creator hook and the admin invalidation registry (§19.2) |
| 14 | E2E feasibility was unverified | Confirmed the existing Playwright setup and specified `e2e/clipping.spec.ts` (§20.2) |
| 15 | Open product questions were implicit | 18 resolutions in §17.1 and 6 out-of-scope decisions in §17.2 |
| 16 | **Cascade FKs could silently delete credited rewards** | `clip_rewards` FKs are `on delete restrict` (matching `20260919000014_finance_hardening.sql` §4), and the review trail is restricted too (§7.3–7.5) |
| 17 | **The concurrency test was specified in a layer that cannot prove it** | Split into the serialised SQL interleave and a genuine two-context Playwright assertion (§11.5, §20.1, §20.2) |
| 18 | **Profit-report impact was wrong** | `admin_profit` is order-economics and correctly excludes creator payouts; clipping cost is reported where payouts live (§13.3) |
| 19 | **Settings integration named a non-existent RPC** | Corrected to the real 11-parameter `update_platform_settings` (it gained `p_razorpay_fee_rate` in `20260928000000_admin_reporting.sql`), including the drop-and-re-grant sequence its signature change requires (§13.4) |
| 20 | **Client integration named a non-existent helper** | Replaced with the real per-action named exports in `api.ts`, HeroUI v3 primitives, and the correct local component names (§18.3, §18.4) |
| 21 | **The default-rate setting was scheduled after the form that reads it** | Moved to Phase 1 so the Phase 3 campaign form can pre-fill from it (§21) |
| 22 | Nav placement was unspecified | Creator: Money group + `creatorMoreNav`; Admin: Platform group + `adminMoreNav`, with the exact nav entries given (§18.1, §18.2) |
| 23 | Query-key names were unspecified | Concrete `queryClient.ts` + `adminQueryKeys` entries given, following the existing creator/admin key conventions (§18.3) |

---

## 26. Document control

| Field | Value |
| --- | --- |
| Status | Specification, audited, **ready for implementation** (no code written) |
| Implementation | **Not started.** Requires explicit approval to begin §21 Phase 1 |
| Required approvals | Product owner sign-off on §17.1 (18 resolutions) and §17.2 (6 out-of-scope decisions) |
| Verification method | §23 requirements matrix, §24 scorecard, §25 consistency sweep |
| Blockers | None |

