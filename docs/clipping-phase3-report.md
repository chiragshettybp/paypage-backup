# Clipping Phase 3 — Phase Report

**Phase:** 3 — Creator discovery, campaign participation & the 6-digit clip code
**Plan:** `docs/clippingphase.md` §5
**Status:** **Conditionally complete — 11 of 12 gate lines proven. One open.**

The open line is `✓ e2e creator join + admin participants pass`. The suite is written and type-checks,
but every test skips without credentials, so it is unproven. Per `clippingphase.md` §1.1, a gate is
either satisfied or it is not; this phase is therefore recorded as conditionally complete, not complete.

---

## 1. What shipped

### Database — `supabase/migrations/20261001000003_clipping_participation.sql`

One migration, no schema change. Five `SECURITY DEFINER` RPCs plus supporting functions:

| RPC | Role | Purpose |
| --- | --- | --- |
| `clip_browse_campaigns()` | authenticated | Joinable campaigns with `can_join` + `reason_unavailable` |
| `clip_join_campaign(uuid, text)` | authenticated | Idempotent join; issues the 6-digit code |
| `clip_my_campaigns()` | authenticated | Creator's own participations with snapshot + stats |
| `admin_clip_rotate_code(uuid, text)` | authenticated | PIN-gated code reissue |
| `admin_clip_remove_participant(uuid, text, text)` | authenticated | PIN-gated removal with audited reason |

`p_notes` is accepted on join for arity parity and deliberately not stored.

### Creator UI — `src/features/clips/`

Browse / My campaigns / My clips tabs at `/dashboard?view=clips`, URL-backed. Join is a two-step
flow: the card opens a `ConfirmDialog` carrying the code obligation, and only a confirmed click
calls the RPC — the dialog is never a second source of eligibility truth. Codes are grouped for
display (`911 327`) but always copied raw. Stop campaign ships visible and disabled, labelled
"available from Phase 8".

### Admin UI — `src/features/admin/clips/`

Campaign list, create/edit drawer, and the Participants tab at
`/admin?view=clips&screen=campaign&id=<uuid>&tab=participants`. Rotate and remove sit behind the
shared Admin PIN modal; remove additionally requires a non-blank reason and the typed word `REMOVE`.
Participant sorting is local (`sortRows` / `toggleSortDirection`), not a server round-trip.

---

## 2. Phase Completion Gate, line by line

| # | Gate line | Evidence |
| --- | --- | --- |
| 1 | published campaigns browsable with budget, schedule, platforms | T6 |
| 2 | join issues unique 6-digit code within 20 attempts | T7 (collision-retry asserted) |
| 3 | code visible + copyable to its creator and to admins only | T8, T11, `ClipCodeBadge.test.tsx` |
| 4 | no RPC exists to edit a code | **T5 structural assertion** — see §4 |
| 5 | creator B cannot read creator A's code | T8 isolation, T12 RLS |
| 6 | no direct DML on `clip_campaign_participants` for authenticated | T5 grants, T12 |
| 7 | admin Participants tab complete with code, join date, status, counts | T11 |
| 8 | rotate + remove PIN-gated, audited, idempotent, money-neutral | T9, T10 |
| 9 | stop button present but disabled (Phase 8) | `MyCampaignsTab.tsx:195` |
| 10 | `clipping_regression.sql` groups pass | 156 assertions, 0 fail |
| 11 | **e2e creator join + admin participants pass** | **OPEN — 10 tests, all skipped** |
| 12 | no money surface changed; `budget_committed` still 0 | asserted in T6–T12 |

### Definition of Done

- [x] Browse shows joinable campaigns with budget/schedule/platforms and explains why a campaign is not joinable
- [x] Joining issues a 6-digit numeric code, unique per campaign, inside 20 attempts
- [x] Code is copyable, shown in My campaigns, never editable
- [x] Double join is idempotent — one row, one code, no second audit or error
- [x] A creator cannot read another creator's participation; a suspended creator reads nothing
- [x] `authenticated` has no direct insert/update/delete on the participation table
- [x] Admin Participants tab shows creator, code, join date, status, submission count and zeroed money
- [x] Rotate issues a new code, audits the previous one, touches no existing snapshot
- [x] Remove marks the row, audits the reason, is idempotent, moves no money
- [x] Stop Campaign visible but disabled with a stated reason
- [x] Loading / empty / error states present and distinct on both tabs
- [~] Usable at 390 px — asserted by E2E, unproven until that suite runs
- [x] Vitest: url-state + meta + code-format + component tests pass
- [x] SQL: code issuance + participation authorization + rotation + removal + RLS groups pass
- [~] E2E: creator join + admin participants — **written, not run**
- [x] Regression: full existing suite green; no money surface changed
- [~] Phase report written — this document

---

## 3. Two production bugs that execution found and review missed

Both shipped in the migration as first written. Neither would have been caught by type-checking,
linting, the unit suite, or reading the SQL.

### 3.1 `clip_my_campaigns()` failed for every creator who had ever joined

`jsonb_agg(to_jsonb(c) order by c.joined_at desc, c.id desc)` — but the subquery projects
`p.id as participation_id`, so `c.id` did not exist. A parse error on first execution, meaning the
My campaigns tab returned nothing for anyone with a participation. Fixed at
`20261001000003_clipping_participation.sql:343` to order by `c.participation_id`.

### 3.2 Admin code rotation was entirely non-functional

`admin_clip_rotate_code` updates `clip_code`, but the Phase 1 `clip_code_immutable_guard` trigger
rejects any code change unless `paypage.clip_code_write = '1'` — and no function set it. Every rotate
raised `clip_code_immutable`. Fixed with a transaction-local
`set_config('paypage.clip_code_write', '1', true)` at
`20261001000003_clipping_participation.sql:447`.

The lesson generalises: Phase 1's immutability guard has exactly one legitimate writer, and it is
Phase 3 that introduces it. Any later phase that writes a guarded column needs the same treatment,
and the T5 assertion in §4 is the mechanism that will catch a missing one.

---

## 4. Gate line 4 is now proven, not reviewed

"No RPC exists to edit a code" cannot be established by reading code. T5 asserts it structurally by
scanning `pg_proc` for any function whose body assigns a `clip_code` and requiring exactly one
match:

```sql
select coalesce(array_agg(f.proname order by f.proname), '{}'::name[])
into v_code_writers
from pg_proc f
join pg_namespace ns on ns.oid = f.pronamespace
where ns.nspname = 'public'
  and f.prosrc ~* 'set\s+(public\.)?clip_code\s*=';

perform pg_temp.ok('clipping p3: no RPC edits a clip code except audited rotation',
  v_code_writers = array['admin_clip_rotate_code']::name[],
  v_code_writers::text);
```

The pattern deliberately ignores `set_config('paypage.clip_code_write', ...)`, which is rotation
announcing its own write to the trigger. A future migration that adds a code editor fails here
instead of in review.

---

## 5. Verification evidence

| Gate check | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | pass, including `e2e/clipping.spec.ts` |
| Lint | `npm run lint` | 0 errors; 4 pre-existing `react-refresh` warnings |
| Build | `npm run build` | succeeds; existing mixed-import warning in `src/lib/validators.ts` |
| Unit | `npx vitest run` | 56 files, 504 passed, 2 skipped |
| SQL | `docker exec clippg psql -U postgres -v ON_ERROR_STOP=1 -f /clip.sql` | **156 assertions, 0 fail, 0 skip** |
| SQL syntax | `libpg-query` (temp, outside repo) | parse OK |
| E2E | `npx playwright test` | 20 discovered; 10 clipping tests **skipped** |

The SQL suite runs inside one transaction that always rolls back. The 156 assertions comprise the
74 that already passed against Supabase in Phase 1 plus 82 new Phase 3 assertions, so the Phase 1
baseline is confirmed unbroken rather than assumed.

### How the SQL was actually run

`supabase/config.toml` does not exist in this repo, so `supabase db start` was not available. A
throwaway `postgres:16` container (`clippg`, port 55432) stands in, with a minimal `auth`/`storage`
shim and `search_path = "$user", public, extensions` so unqualified `crypt()` / `gen_salt()` resolve.
All 42 migrations applied, skipping only `20260919000015_expire_stale_checkout.sql`, which needs
`pg_cron`. The parser (`libpg-query`) and the bootstrap/seed SQL live in
`%LOCALAPPDATA%\Temp\opencode`, outside the repository, so the dependency and the shim never touch
the project.

---

## 6. Deviations from the plan

Recorded per `clippingphase.md` §1.2, which requires deviations to be written down with a reason.

1. **Migration filenames omit the `p<N>_` infix.** §1.3 specifies
   `YYYYMMDDHHMMSS_clipping_p<N>_<slug>.sql`; the applied files are `…_clipping_schema.sql`,
   `…_clipping_campaign_admin.sql`, `…_clipping_participation.sql`. Not renamed: Phase 1 and Phase 2
   are already recorded as applied under those names in `supabase_migrations.schema_migrations`, and
   renaming an applied migration makes the deploy script re-apply it. Internal consistency across
   the already-applied set was judged more valuable than matching the plan's prose. §18 of the plan
   should be corrected to match reality.

2. **The E2E gate line is open.** Detailed in §8.

3. **`libpg-query` is not a project dependency.** Installed under `%TEMP%\opencode\sqlcheck` rather
   than added to `package.json`, since the plan does not require it and it is a verification aid, not
   a shipped tool.

---

## 7. Test-suite shape

`supabase/tests/clipping_regression.sql` is one growing file in the house shape
(`begin … rollback` + `pg_temp.t_results` + `pg_temp.ok()`), extended with new groups each phase:

- **T1–T4** — Phase 1 schema, constraints, RLS, settings (pre-existing)
- **T5** — Phase 3 function surface: signatures via `to_regprocedure`, grants, no schema change, no
  realtime, and the code-writer assertion of §4
- **T6** — browse semantics, including every non-joinable reason and `budget_committed = 0`
- **T7** — join: issuance, collision retry, repeat-join idempotency, refusal reasons
- **T8** — My Campaigns: snapshot, isolation, no suspended access
- **T9** — rotate: PIN, audit, snapshot immutability, attempt accounting
- **T10** — remove: idempotency, reason audit, money neutrality
- **T11** — Admin drawer payload and participant visibility
- **T12** — RLS: no direct writes, creator-scoped reads

Fixtures are created by `setup_p3_*` helpers inside `pg_temp` and are passed to `anon` through a
transaction-local setting rather than a grant, because `pg_temp.p3_ids` holds `pin_token`.

---

## 8. Open items

| # | Item | Needs |
| --- | --- | --- |
| 1 | Run `e2e/clipping.spec.ts` green | `E2E_CREATOR_EMAIL`, `E2E_CREATOR_PASSWORD`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_ADMIN_PIN`, `E2E_CLIP_CAMPAIGN_ID`, plus a reachable app |
| 2 | Apply `20261001000003` to Supabase | Replacement Supabase PAT; `run-regression.mjs` reads `%TEMP%\supabase-cred.bin` |
| 3 | Rerun `clipping_regression.sql` on Supabase | Same credentials |
| 4 | Close this report | Items 1–3 |

`E2E_CLIP_CAMPAIGN_ID` is a required variable rather than "first row in the table" because a join is
irreversible under `unique (campaign_id, creator_id)`: a re-run must not silently bind to a campaign
the previous run already consumed. The rotate and remove tests mutate the same row and must run in
file order.

**The Supabase PAT shared earlier in this work is exposed and must be rotated.** It was deleted, but
deletion is not revocation of the credential's history.

### Also still open, unrelated to Phase 3

`pricing_regression.sql`, `catalogue_regression.sql` and `payments_regression.sql` were already
stale before clipping work began. They were not repaired here and should not be read as passing.

---

## 9. Phase 4 readiness

The plan's handoff conditions, verified rather than assumed:

- [x] Creators hold a `participation_id` for a published, in-schedule campaign
- [x] `platforms`, `min_reward_threshold` and `max_clips_per_creator` are readable by the submission
      function for validation
- [x] `clips.clip_code_snapshot` exists and the participation's current code is retrievable
      server-side, so Phase 4 can copy it without trusting the client
- [x] `unique (campaign_id, canonical_url)` is enforced, giving dedupe a hard guarantee
- [x] The canonicalisation trigger exists, so `canonical_url` is server-derived and unspoofable
- [x] Admin review does **not** exist yet — the creator slice stands alone and nothing is faked

Carried into Phase 4:

- Any new writer of a Phase 1 guarded column needs its transaction-local flag, or the guard rejects
  it. §3.2 is the precedent.
- Submission money stays untouched: no ledger, no `budget_committed`, no rewards until Phase 7.
- Phase 4 must state plainly in the UI that submissions await review.
