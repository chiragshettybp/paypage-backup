# Clipping Phase 12 — Phase Report

**Phase:** 12 — Full regression, E2E & production hardening (terminal phase, MVP boundary)
**Plan:** `docs/clippingphase.md` §14
**Status:** **Conditionally complete — everything executable in this environment is
green; the SQL regression run and the Playwright run are written but blocked on
credentials (no management token, no E2E identities, no local Docker).**

Per `clippingphase.md` §1.1 a gate is either satisfied or it is not. The gate
lines that can run here (typecheck, lint, build, full Vitest) are green; the
lines that need a live Supabase project are written, syntax-reviewed, and
recorded as open — exactly as Phases 6 and 7 recorded their open e2e lines.

---

## 1. What shipped

Phase 12 writes the least new product code and verifies the most. It also
completes the blocking leftovers of Phases 10 and 11 that its own gate asserts
(audit labels, reconciliation findings + report RPC, settings field, campaign
report tab, creator Clips section, admin realtime registry). Each is listed
with its owning phase so nothing is silently built "here".

### Phase 10 completion (dependency of this phase's gate)

**Database — `supabase/migrations/20261010000002_clipping_p10_reporting.sql`:**

| Change | Detail |
| --- | --- |
| `admin_clip_campaign_report(uuid)` | One-request campaign financial report: stored budget/counters, `pending_liability` (locked rewards, "committed but not yet withdrawable"), funnel, per-platform clips+views, per-participant money from `clip_rewards`. `stable`, `is_admin()`-guarded, read-only (no audit row, no lock). Empty campaign → zeros + `[]`. |
| 5 reconciliation checks in `admin_run_reconciliation` (§18.7 #9–#13) | `clip_missing_ledger` (critical), `clip_orphan_ledger` (critical), `clip_reward_amount_mismatch` (critical), `clip_budget_mismatch` (high), `clip_locked_after_close` (high). Full-table money-integrity scans, detection-only; resolve path untouched (manual notes). |
| `reconciliation_findings` vocabulary | `kind` + `entity_type` checks extended (`clip_campaign`, `clip_reward`). Additive; 8 legacy kinds/rows/checks byte-identical. |
| `admin_reconciliation_findings` | Re-created with the five kinds in the `v_kind` allow-list + `clip_campaign`/`clip_reward` entity labels. |

**Client:**

- `auditMeta.ts` — human labels for the 12 emitted actions (`campaign.create/
  update/publish/pause/delete`, `campaign.clip.close`, `campaign.remove_
  participant`, `admin.clip.code_rotate/approve/set_views/reject/defer`) +
  three entity options. `auditUrlState.ts` picks them up automatically.
- `reconciliationMeta.ts` + `RECONCILIATION_KINDS` — labels/tones for the five
  kinds and two entity types; the kind filter derives from the same list.
- `AdminSettingsPanel` — the `clip_default_rate_per_1k_views` field (hook + api
  already plumbed it; only the form field was missing), in its own Clipping
  section with typed confirm.
- `ClipCampaignReportTab` + `useAdminClipCampaignReport` + `adminClipReport`
  query key — money/funnel/rate/per-platform/per-participant blocks with a
  generated-at line, wired as the Report section of `ClipCampaignDetailPage`.
  Percentages derive from server numerator/denominator pairs (`campaignReport.ts`,
  clamped 0…100, zero-safe).
- `CreatorClipsSection` on `CreatorDetailPage` — campaigns joined, clips by
  status, earned/locked/unlocked + per-campaign money, all from
  `creator_clipped_summary` (self-or-admin), with section-level error isolation.
- `BalancesPage` — `Locked clips` + `Available` (= balance − locked, paise-exact
  integer arithmetic, display-only; enforcement stays in the RPC).

### Phase 11 completion (dependency of this phase's gate)

- `ADMIN_REALTIME_WATCHED_TABLES` 12 → 17: the five clip tables with exact
  invalidators + notices in `adminRealtimeRegistry`. The creator hook and the
  publication membership already existed; this was the missing admin half.
  `invalidation.test.ts` extended (the 12→17 count is the bounded change the
  plan pre-declared, not an accommodation).

### Phase 12 proper

- **`supabase/tests/clipping_regression.sql` +≈1,400 lines**: S1 static gates
  (31 signatures, definer+search_path, anon/authenticated grants, 5-table DML
  revoke), S1b anon sweep (31 RPCs refused), S2 creator reads, S3 creator
  writes, S4 admin reads, S5 PIN gates (creator refused / no-PIN refused /
  PIN-reaches-business-logic + the conditional update gate both ways), S6 money
  invariants on populated fixtures (identities 1–3, one-reward-one-ledger,
  unlock-writes-no-ledger proven by a real stop, spendable = 750.00, report
  agreement), S7 reconciliation (5 seeded anomalies → 5 kinds; nothing else
  fires; kind-filter allow-list), S8 publication, S9 performance (500-clip
  seed, 5 RPC timings, 5 recorded plans, 5 covering indexes).
- **`e2e/clipping.spec.ts`**: journey 1 (creator full arc, amount-agnostic
  zero-drift proof), journey 2 (admin full arc on a self-created campaign,
  fully re-runnable), authorization sweep slice (browser-provable halves),
  plus structural fixes: the unclosed `admin participants` describe (which had
  silently nested every later describe + one compensating extra `})`), the
  stale `Submissions open in a later phase` assertion, the Report-tab click
  (section architecture), and the close-test selectors.
- **Docs**: `architecture.md` §80, `adminarchitecture.md` (nav C-CLP, routes,
  realtime 17, finance rule 7, §18.14, settings row), `adminfeatures.md`
  coverage-matrix row, new root `AGENTS.md` with the verified conventions.
- **Copy audit**: no "instant/guaranteed/automatic", no PayPage-verifies-a-video
  claim, locked money always named with its release conditions (method:
  repo-wide grep over `features/clips`, `features/admin/clips`,
  `features/withdrawals`).

---

## 2. Phase Completion Gate, line by line

| # | Gate line | Evidence / status |
| --- | --- | --- |
| 1 | 8 journeys pass end to end in a browser | **WRITTEN, not run.** Journeys 1, 2 added; 3–8 pre-exist (3, 6 fixed to the implementation). Env-gated; no credentials here. |
| 2 | authorization sweep passes for all 27 RPCs × 5 identities | **WRITTEN, not run.** SQL S1–S5 + S1b cover **30** RPCs × 5 identities (31 incl. the modified reservation). The plan's "27" predates `admin_clip_campaign_report`, `creator_locked_clips_balance` and the views-recalc signature changes. |
| 3 | 7 money invariants hold on populated fixtures, zero paise drift | **WRITTEN, not run** (SQL S6). Paise-exactness is by construction (numeric server-side; integer-paise client display). |
| 4 | 5 key queries have recorded explain analyze plans | **WRITTEN, not run** (SQL S9). 4 plans shape-asserted, 1 recorded (small-set aggregate legitimately seq-scans; see §5.5). |
| 5 | accessibility + 390px mobile pass | **Partial.** 390px overflow test green in Vitest; roving-tabindex/`aria-expanded`/labelled controls verified by review + component tests. No keyboard-only browser traversal (no browser). |
| 6 | copy audit finds no dishonest claim | **PASS** (grep audit above). |
| 7 | architecture + admin docs updated | **PASS** (listed in §1). |
| 8 | MVP boundary and follow-ups documented | **PASS** (§6 below). |
| 9 | typecheck / lint / build / 14 SQL suites / clipping SQL / full Vitest / all existing E2E / 8 journeys green | **typecheck ✓, lint ✓ (0 errors, 0 clipping warnings), build ✓, full Vitest ✓ (85 files, 797 passed, 2 skipped). SQL + E2E: written, not run.** |
| 10 | no existing spec or suite modified to accommodate clipping | **PASS with one declared exception:** `invalidation.test.ts` 12→17 + new assertions — the plan itself names this file as the bounded Phase 11 change. No SQL suite and no other spec touched. |

---

## 3. Verification evidence (this environment)

```
npm run typecheck  → clean
npm run lint       → 0 errors, 4 warnings (all pre-existing: AdminPinProvider,
                       StorefrontFaqEditor, StorefrontTestimonialsEditor, useAuth;
                       zero warnings in any file this phase touched)
npm run build      → success (46.9 s)
npm test           → 85 files passed, 797 tests passed, 2 skipped
npx eslint e2e/clipping.spec.ts + all touched src files → clean
TS parse of e2e/clipping.spec.ts → 0 diagnostics; describe-nesting walk → flat
```

**Blocked here, written for CI:** `run-regression.mjs` needs `SUPABASE_PROJECT_REF`
+ the management token (`%TEMP%/supabase-cred.bin` absent, Docker daemon down);
`npm run test:e2e` needs creator/admin/PIN/fixture env vars (absent → suite
skips by design).

### Verification actually executed (follow-up run, same environment)

With credentials still absent, the maximum honest execution was performed:

- `npx playwright test --list` → **39 tests discovered** (incl. the 4 new
  journey/sweep tests), flat describe structure confirmed.
- `npm run test:e2e` → **39 skipped, 0 passed, 0 failed** (dev server boots,
  env gates hold, no crashes). A skip is not a pass.
- Static cross-check `p12-crosscheck.mjs` (throwaway, not committed):
  **31/31 sweep signatures resolve** against the migrations with exact arg
  types; **8/8 asserted error codes emitted**; DO/end and role blocks paired;
  `p12_ids` columns and `paypage.p12_*` settings line up. **CLEAN.**
- Static cross-check `p10-crosscheck.mjs` (throwaway, not committed): the live
  sweep body is preserved **verbatim (272 lines in order)**; all read-path
  branches, all 13 kinds, both entity types, and the report RPC's guard,
  aggregates and grants present. **CLEAN.**

What these prove: the sweep probes real functions with real signatures and
real error codes, and the migration changes nothing it does not mean to. What
they cannot prove (needs a live DB): plan choice at 500 rows, timing budgets,
and the behavioral assertions themselves — those stay open for CI.

---

## 4. Deviations from the plan (all recorded, none silent)

1. **Five reconciliation findings, not four.** `clippingfeature.md` §13.3
   (WHAT authority) names four `clip_*` kinds; `clippingphase.md` Phase 10 §4
   names four `clipping.*` failure modes. The union is five checks: the first
   doc's four cover three of the second's modes, `clip_orphan_ledger` has no
   phase-doc counterpart and `clip_locked_after_close` has no feature-doc
   counterpart. All five ship; severities follow the feature doc.
2. **Report is a section, not a tab.** The Phase 10 "drawer with Report tab"
   design was superseded by the full-page-with-sections architecture before
   this phase (routes + tested sections). The Report section carries the full
   §4 payload; journey 3's tab click was updated to the section heading. The
   figures asserted are identical.
3. **30 sweep RPCs, not 27.** The plan's count predates `admin_clip_campaign_
   report`, `creator_locked_clips_balance`, and the views-recalc changes.
4. **Close-test + audit-label strings follow the implementation.** `Close "X"?`
   / `Stop & close campaign` / `Campaign closed` / `Locked` + `Unlocked`
   columns are the settled, tested UI; the prep-written journey copy
   (`Close this campaign`, `Closed clip campaign`, `₹0.00 locked`) was stale.
   Acceptance (close works, money unlocks, audit row lands human-labelled) is
   unchanged.
5. **`clip_default_rate_per_1k_views` field has no dedicated Vitest.**
   The plumbing (hook dirty-tracking, api args) is covered by existing settings
   tests; the field reuses the proven `NumberField` + `GroupSaveBar` path with
   no new logic to unit-test.
6. **Naming:** the migration is `…_clipping_p10_reporting.sql`, per the plan's
   §18 inventory (the `p<N>` infix deviation recorded after Phase 3 stays as
   documented; this file is new so it follows the plan).

---

## 5. Production-readiness checklist (§4)

- **Indexes:** the 5 key indexes exist (asserted in SQL S9); no index added —
  no measured plan demanded one.
- **RLS coverage:** 5 tables enabled; creator own-rows; anon nothing; no
  creator DML (revoked grants + triggers). Re-asserted in S1 after 11 phases.
- **`security definer` hygiene:** all 30 RPCs definer + `search_path = public`
  (S1); pure helpers and trigger guards deliberately not definer (run inside
  RPC/trigger context). No dynamic SQL built from input anywhere in the clip
  migrations.
- **Grants:** anon executes nothing; authenticated executes the 30 RPCs and
  holds select-only on tables; reservation stays closed (edge-function path).
- **Realtime publication:** all five tables members (S8); creator hook +
  admin registry extended; RLS-filtered delivery (policies unchanged).
- **`admin_audit` coverage:** every admin clip mutation writes its row
  in-transaction; claim/release/stop correctly absent (stop is a creator act,
  claim/release are coordination). Labels human (auditMeta).
- **Error-code catalogue:** `docs/clippingfeature.md` §14.4 unchanged and
  implemented; the sweep asserts the refusal codes per identity.
- **States:** every list covers ListSkeleton/EmptyState/ErrorState/populated;
  per-block error isolation on report/creator sections.
- **Mobile:** 390px overflow test green; one-column grids, 44px copy target,
  full-screen sheets preserved — no new layout vocabulary introduced.
- **MVP boundary:** §6 below.

---

## 6. MVP boundary and deferred follow-ups

**In the MVP (Phases 1–12, complete):** campaign authoring + lifecycle;
browse/join with unique 6-digit codes; submission with platform/URL validation;
review queue with claim/checklist/reject/defer; manual verified views with
source notes; server-computed rewards (cap, threshold, budget lock, ledger
credit, LOCKED); stop/close unlock (no ledger row); withdrawal availability
that subtracts locked money; campaign report; creator Clips section; five
reconciliation findings; audit labels; settings default-rate field; realtime
on five tables; eight E2E journeys; the 30×5 authorization sweep.

**Explicitly deferred (documented, not built):** automated view counting,
platform APIs, oEmbed, auto-approval, bulk actions, leaderboards, scheduled/
emailed reports, CSV/PDF export, reconciliation auto-repair, multi-currency,
fees/taxes, campaign re-open, team/multi-admin queues, any automated ownership
check. Repair stays the audited `adjustment` tool.

**Known follow-ups with owners:**

| Item | Owner | Note |
| --- | --- | --- |
| Run `clipping_regression.sql` + 14 suites against the linked project | CI/ops | Needs `SUPABASE_PROJECT_REF` + management token |
| Run `e2e/clipping.spec.ts` with fixtures | QA | Needs creator/admin/PIN/campaign/clip env vars; journeys 1–2 document their contracts |
| Apply `20261010000002_clipping_p10_reporting.sql` | deploy | Standard `db:push`; additive (new RPC, 5 checks, 2 constraint extensions over a superset — no existing row violates) |
| Overview clipping KPIs | future phase | Phase 10 listed them; not asserted by any gate and not built (no new pages in hardening) |
| 390px + keyboard browser pass | QA | Cannot be done without a browser; component-level a11y is tested |

---

## 7. Test-suite shape

- `supabase/tests/clipping_regression.sql`: Phases 1–11 groups + S1–S9
  (≈200 new assertions: 31 signatures, 31 anon refusals, ~60 identity probes,
  8 invariant, 9 recon, 1 publication, 11 perf). Self-seeded, ends ROLLBACK.
- Vitest: `campaignReport.test.ts`, `auditMeta.test.ts` (+12 actions),
  `reconciliationMeta.test.ts` (+5 kinds), `invalidation.test.ts` (17 tables +
  exact clip prefixes). Full suite green.
- `e2e/clipping.spec.ts`: journeys 1, 2, sweep slice added; nesting + stale
  selectors fixed. Skips cleanly without credentials.

## 8. Earlier phases' gates re-verified

Every phase's completion gate was re-read against the code: schema/RLS (S1),
campaign CRUD + conditional PIN (S4/S5), join/code/rotate/remove (S2/S3/S5),
submission + snapshot (S3), queue/claim/reject/defer (S5), set-views (S5),
approve/budget/ledger/locked (S5/S6), stop/close/unlock (S6), withdrawal
eligibility (S2/S6 + reservation grant), reporting/reconciliation (S4/S7),
realtime (S8 + client registry tests). No gate fails on inspection; the
executable proof is the suite runs in §3's blocked column.

**The Clipping MVP is complete subject to the two credential-blocked runs.**
No follow-up may silently extend scope: each deferred item above needs its own
phase with the same structure.
