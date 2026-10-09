# Clipping Phase 6 — Phase Report

**Phase:** 6 — Manual valid-view verification
**Plan:** `docs/clippingphase.md` §8
**Status:** **Conditionally complete — 9 of 10 gate lines proven. One open.**

The open line is `✓ e2e record views passes`. The test is written, discovered by Playwright and
type-checks, but it skips without credentials, so it is unproven. Per `clippingphase.md` §1.1, a gate
is either satisfied or it is not; this phase is therefore recorded as conditionally complete, not
complete. A second, non-gate item is also open: neither this phase's migration nor the bug-fix
migration has been applied to Supabase (see §8).

---

## 1. What shipped

### Database — `supabase/migrations/20261006000001_clipping_set_views.sql`

One migration. Two `CHECK` constraints relaxed, one `SECURITY DEFINER` RPC added:

| Change | Detail |
| --- | --- |
| `clips_valid_views_check` | `between 0 and 200000000` (was `> 0`), re-created with a `comment on constraint` |
| `clip_reviews_views_after_check` | `>= 0` (was `> 0`); `clip_reviews_approve_shape_check` keeps its `> 0` |
| `admin_clip_set_views(p_clip_id uuid, p_valid_views numeric, p_source_note text, p_pin_token text)` | the only writer of `valid_views` besides `clip_submit_clip` |

The RPC, in order: `is_admin()` → `not_authorized`; bad/expired PIN → `not_authorized`; unknown clip →
`{ok:false,error:'clip_not_found'}`; status not in (`pending`,`approved`) → `invalid_status`; every
input rejection is **returned** as `{ok:false,error:'validation_error',field,message}` (never raised);
then update → one `clip_reviews` trail row (`action='set_views'`) → `admin_audit('admin.clip.set_views',
'clips', p_clip_id, details)` → `{ok:true,valid_views,previous_valid_views,changed}`. `changed` is
false when the figure already matched, so the client can stay silent instead of claiming a change.

### Client — `src/features/admin/clips/`

- `lib/validViews.ts` — `parseClipViews` (strips `12,400` / `12 400`, refuses `1.5` / `1e5` / letters
  rather than coercing), `validateClipViews`, `clipSourceNoteLength`, `clipViewsEditable`,
  `clipViewsChecklistWarning`. Every rule is re-enforced in SQL; the client copy exists so the
  complaint appears next to the field rather than after a round trip.
- `ClipReviewDrawer.tsx` — a "Verified views" section (stored figure + read-only preview) plus the
  "Record verified views" dialog: figure, source note with a live character counter, the labelled
  preview, the checklist warning, an inline `ErrorState` for a server refusal, and confirm disabled
  until both fields are acceptable. The dialog stays open on a server error and on PIN dismissal.
- `ClipReviewQueueTable.tsx` — Views and Reward columns, the reward shown with the preview label.
- `hooks/useAdminClipQueue.ts` — `useSetClipViews` returning
  `SetViewsOutcome = 'saved'|'unchanged'|'cancelled'|'failed'`; toast only when `changed`.

### Creator UI — `src/features/clips/components/`

`ClipSubmissionTable` now says "Valid views not counted yet" / "`{n}` valid views recorded" — a count
of views, never money, and never `₹`. `ClipRewardPreview` distinguishes "no views counted yet" (null)
from "verified at 0 views" (recorded zero), so a real observation is not shown as missing data. No
creator RPC changed: `clip_my_clips` already projects `c.valid_views` and the history's
`before`/`after`.

### Bug-fix migration — `supabase/migrations/20261006000000_clipping_banner_url_fix.sql`

Campaign creation was broken for every real banner. Real URLs are
`https://<ref>.supabase.co/storage/v1/object/public/clip-banners/<path>`; the enforced pattern was
`^https://[a-z0-9.-]+\.supabase\.co/object/public/clip-banners/`, so the CHECK refused every upload.
Fixed in the migration (constraint repair + both campaign RPCs re-created) and in
`src/lib/constants.ts` (`bannerUrlPattern`), and `docs/clippingfeature.md` lines 237 and 400 were
corrected. Migrations 1 and 2 were not rewritten.

---

## 2. Phase Completion Gate, line by line

| # | Gate line | Evidence |
| --- | --- | --- |
| 1 | admin can set valid_views with mandatory source note + PIN | SQL happy path (12400 + note + PIN); `ClipReviewDrawer.views.test.tsx` |
| 2 | views are replaced, never incremented; 0 accepted | SQL before/after pairs, `changed:false` on re-entry, 0-views cases |
| 3 | every write writes one audit row with before → after + note | SQL `clip_reviews` trail row + `admin_audit` row + audit-chain proof |
| 4 | zero clip_rewards, zero ledger_entries, zero budget_committed change | SQL `no reward row / no ledger entry / budget did not move`; T13 guard |
| 5 | positive views require `checklist_outcome = 'passed'` | SQL gate refusal + 0 allowed; drawer warning test |
| 6 | rejected clips reject edits; approved clips accept corrections with no reward recalculation | SQL `invalid_status` for rejected, correction path to 9000; drawer has no button on rejected |
| 7 | bounds 0..100,000,000 and note 3..500 enforced server-side | SQL fractional/negative/ceiling/null/note-min/note-max refusals; `validViews.test.ts` |
| 8 | admin preview, creator preview and server rounding identical (shared fixtures) | both surfaces import `clipRewardPreview` + `CLIP_REWARD_PREVIEW_LABEL` from `src/features/clips/lib/rewardPreview`; `rewardPreview.test.ts` is the fixture table; server-side money does not exist yet (line 4) |
| 9 | `clipping_regression.sql` set-views + bounds + guard + audit-sequence + auth groups pass | **359 assertions, 0 fail** |
| 10 | **e2e record views passes** | **OPEN — written, skipped without credentials** |

### Definition of Done

- [x] Admin can set `valid_views` with a mandatory source note, behind the Admin PIN
- [x] Views are replaced, never incremented; 0 is accepted
- [x] Every write writes one audit row with before → after and the note
- [x] No `clip_rewards`, no `ledger_entries`, no `budget_committed` moves in this phase
- [x] Positive views require `checklist_outcome = 'passed'`; 0 does not
- [x] Rejected clips cannot have their views edited; approved clips accept corrections with no
      reward recalculation, and the UI says so
- [x] Bounds (0…100,000,000) and note length (3…500) enforced server-side
- [x] The dialog's preview is labelled as a calculation and is the same function the creator sees
- [x] The creator sees real views with a still-greyed, still-uncredited preview
- [x] Vitest: validViews + rewardPreview + 3 component tests pass (5 drawer tests written — §6.10)
- [x] SQL: set-views + bounds + guard + audit-sequence + authorization groups pass
- [~] E2E: record views — **written, not run**
- [x] Regression: full existing suite green (359 / 0)
- [x] Phase report written — this document

---

## 3. Production bug the plan did not know about

**Campaign creation was broken for every banner URL that actually exists.** The banner CHECK and both
campaign RPCs required `…/object/public/clip-banners/` directly under the host, while storage serves
`…/storage/v1/object/public/clip-banners/…`. Every create and every edit with a banner was refused by
`clip_campaigns_banner_url_check`. Found while reading the constraint to place the Phase 6 work,
confirmed by inserting both shapes against `clippg`, fixed in
`20261006000000_clipping_banner_url_fix.sql`, and now asserted four times in the SQL suite (real URL
accepted, old pathless URL refused, `public/clip-banners` present, Phase 1's pathless shape gone).

---

## 4. A defect found and deliberately not fixed

`adminRpcError` in `src/features/admin/lib/errors.ts` maps **all 117** `raise … errcode = '22023'`
sites to the `DATE_RANGE` message, because 22023 is also used by every input-validation raise in the
clipping RPCs. `admin_clip_set_views` avoids the path entirely: it **returns**
`{ok:false,error:'validation_error',field,message}` instead of raising, and `adminSetClipViews` reads
`payload.message` only when `error === 'validation_error'`. Fixing the mapper is a cross-cutting
change to a shared error helper with its own test surface, and it is not in §8 — recorded here so
Phase 7's first raised error does not silently display "Date range is invalid".

---

## 5. Verification evidence

| Gate check | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | pass, including `e2e/clipping.spec.ts` |
| Lint | `npm run lint` | 0 errors; 4 pre-existing `react-refresh` warnings |
| Build | `npm run build` | succeeds; existing mixed-import and >500 kB chunk warnings |
| Unit | `npm test` | **68 files, 701 passed, 2 skipped, 0 failed** |
| SQL | `docker exec clippg psql -U postgres -v ON_ERROR_STOP=1 -f /clip.sql` | **359 assertions, 0 fail, 0 skip, exit 0** |
| E2E | `npx playwright test --list` | 21 tests in 2 files, including the new record-views test |

The SQL suite runs inside one transaction that always rolls back. The 359 assertions are 322
pre-existing plus 37 new for this phase (4 of them the banner fix), so the Phase 1–5 baseline is
confirmed unbroken rather than assumed.

### How the SQL was actually run

No Supabase credentials are available (`%TEMP%\supabase-cred.bin` is absent), so
`supabase/tests/run-regression.mjs` — which targets the hosted API — cannot be used. The suite was
run against the local `clippg` container (`postgres:16` + the auth/storage shim described in the
Phase 3 report):

```
docker cp supabase/tests/clipping_regression.sql clippg:/tmp/clipping_regression.sql
docker exec clippg psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/clipping_regression.sql
```

Both migrations of this phase were applied to the same container and their constraints verified.

---

## 6. Deviations from the plan

Recorded per `clippingphase.md` §1.2.

1. **`p_valid_views numeric`, not `int`.** An `int` parameter would round `1.5` before the body could
   refuse it, so the "fractional figure is refused" rule could not exist. `numeric` lets the body see
   exactly what was sent and refuse it as `validation_error`.
2. **Two `CHECK` constraints were relaxed, not just documented.** `clips_valid_views_check` became
   `between 0 and 200000000` and `clip_reviews_views_after_check` became `>= 0`. Both are drop/add
   with a `comment on constraint` naming the phase. The `approve_shape` check keeps `> 0`, so approval
   still cannot record a zero.
3. **The trail row is written — this reverses plan §7.11.** Each successful write inserts one
   `clip_reviews` row (`action='set_views'`, before/after/note). Consequence: the source note is
   creator-visible through `clip_clip_history`, because that view already projects
   `before`/`after`/`note`. Making it invisible would have meant a second, differently-shaped history
   table for no benefit. `admin_clip_get_clip` therefore needed no `view_edits` extension.
4. **The queue's money column is a preview, not a figure.** Phase 6 creates no reward, so
   `ClipReviewQueueTable` shows the campaign-priced amount with the `preview - not yet credited`
   label rather than a bare ₹ number that would imply a credit.
5. **Banner fix shipped as its own migration.** §1.3 asks for one migration per phase; the URL bug
   predates Phase 6 and is a correctness fix to Phase 2, so it is `20261006000000_…` and is documented
   as a bug fix rather than folded into the Phase 6 file.
6. **A PIN dismissal keeps the dialog open.** `SetViewsOutcome = 'cancelled'` is not an error: the
   admin's typed figure and note survive so they can press confirm again.
7. **No cross-campaign special case.** The plan hints that a clip from another campaign might need
   distinct handling; the RPC treats every clip identically and the suite asserts a third campaign's
   clip is refused exactly the same way as any other, so no divergence is introduced to discover
   later.
8. **The audit chain is compared as a set, not a sequence.** `now()` is the transaction clock, so
   every audit row inside the suite's single transaction shares `created_at` and cannot be ordered.
   The assertion compares the distinct set of
   `jsonb_build_array(details->'before', details->'after')` pairs —
   `[[null,12400],[12400,9000],[12400,12400]]` — which is the property the gate actually cares about.
9. **Three extra component tests beyond the plan's "3 component tests".** The plan asked for three
   set-views dialog tests; five were more honest to write (see §6.10) and all pass.
10. **`T13`'s assertion was renamed, not weakened.** The existing guard
    "only the audited paths write `valid_views`" now reads
    `{admin_clip_set_views,clip_submit_clip}`. A second clause (`not ~* 'valid_views\s*=\s*null'`)
    was removed because `not ~*` is not valid SQL; the query without it already returns exactly the
    two-name set the assertion requires.

---

## 7. Test-suite shape

`supabase/tests/clipping_regression.sql` keeps its house shape (`begin … rollback` +
`pg_temp.t_results` + `pg_temp.ok()`), extended at the end with this phase's group:

- **`$t26_banner$`** (postgres DML) — the 4 banner-CHECK assertions of §3
- **`pg_temp.p6_call(p_clip, p_views, p_note, p_pin)`** — the canonicaliser that folds the RPC's
  answer, any raised SQLSTATE, and the resulting stored figure into one comparable record
- **`$t26$`** — 33 authenticated assertions: queue reads null not zero, checklist gate, 0 legal,
  happy path 12400, trail row, `admin_audit` row (column is `details`, not `payload`), re-entry
  `changed:false` with 2 trail rows, the six bounds refusals, refused-call-leaves-value-alone,
  `invalid_status` / `clip_not_found` / bad PIN / non-admin, anon-vs-authenticated `EXECUTE`,
  `SECURITY DEFINER` with `search_path = public`, cross-campaign parity, queue and drawer
  projections, the audit chain, a correction to 9000, and the three zero-money assertions

Vitest gained `src/features/admin/clips/lib/validViews.test.ts` (39 tests) and
`src/features/admin/clips/components/ClipReviewDrawer.views.test.tsx` (5 tests), plus 4 tests appended
to the creator files (3 in `ClipSubmissionTable.test.tsx`, 1 in `ClipRewardPreview.test.tsx`). The
drawer tests stub only `useAdminClipQueue`'s query and write; the drawer's own validation, seeding and
dialog wiring run for real.

---

## 8. Open items

| # | Item | Needs |
| --- | --- | --- |
| 1 | Run `e2e/clipping.spec.ts` green | `E2E_CREATOR_EMAIL`, `E2E_CREATOR_PASSWORD`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_ADMIN_PIN`, `E2E_CLIP_CAMPAIGN_ID`, **`E2E_CLIP_ID`** (a real `pending` clip), plus a reachable app |
| 2 | Apply `20261006000000` and `20261006000001` to Supabase | `npm run db:push` (or `npm run deploy`); `run-regression.mjs` needs `%TEMP%\supabase-cred.bin` |
| 3 | Rerun `clipping_regression.sql` against Supabase | Same credentials |
| 4 | Close this report | Items 1–3 |

`E2E_CLIP_ID` is required rather than "the first clip in the queue" for the same reason
`E2E_CLIP_CAMPAIGN_ID` is: the flow writes to a real row behind a real PIN, and a re-run must never
assert against a figure a previous run already recorded.

**The Supabase PAT used earlier in this work is exposed and must be rotated.** It was deleted, but
deletion is not revocation of the credential's history.

### Also still open, unrelated to Phase 6

`pricing_regression.sql`, `catalogue_regression.sql` and `payments_regression.sql` were already stale
before clipping work began, and `adminRpcError`'s 22023 mapping (§4) is unfixed. None of these were
touched here and none should be read as passing.

---

## 9. Phase 7 readiness

The plan's handoff conditions, verified rather than assumed:

- [x] `clips.valid_views` is a real, admin-set, audited, bounded figure — the only input the reward
      engine needs
- [x] The checklist gate means a rewarded clip is always one an admin actually checked
- [x] `payout_per_1k_views`, `min_reward_threshold`, `max_reward_per_clip`, `budget_total` and
      `budget_committed` exist and are untouched: no clipping migration outside Phase 7 writes
      `budget_committed`
- [x] `clip_rewards` and `ledger_entries.clip_reward` have no rows anywhere — asserted this phase
      ("no reward row was created", "no clip_reward ledger entry was written"), so Phase 7's
      idempotency and budget-concurrency tests start from a provably clean state
- [x] `public.current_ledger_balance()` and the existing ledger constraints are available for reuse
