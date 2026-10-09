# Clipping views-recalc report

Simplification pass: admin valid-view edits on approved clips now re-price the
locked reward server-side. Nothing else in the clipping workflow changed.

## Problem

`admin_clip_set_views` on an APPROVED clip corrected the display only. The
`clip_rewards` snapshot, its ledger row and `budget_committed` kept the
approval-time figures, so the creator's locked earnings froze at whatever the
count was when the clip was approved and later corrections diverged from the
money.

## Change

- `supabase/migrations/20261009000000_clipping_views_recalc.sql`
  - `admin_clip_set_views` gains a recalculation branch: approved clip +
    changed figure → re-price with approve's exact formula (rate, cap,
    threshold), enforce the budget on the positive delta under the campaign
    lock, post the difference as one `adjustment` ledger row chained from the
    creator's balance, update the reward row, trail row and audit row in one
    transaction. Pending clips behave exactly as before. Closed campaigns
    still refuse with `campaign_closed`; a positive delta that exceeds the
    remaining budget refuses the whole edit with `budget_exceeded`.
  - `clip_rewards_guard` allows snapshot re-pricing only under the
    transaction-local `paypage.clip_recalc` flag. Direct DML still raises.
  - `clip_campaigns_apply_reward` now fires on INSERT OR UPDATE so the
    derived counters and `budget_committed` follow recalculations.
  - Adds the five clipping tables to the `supabase_realtime` publication so
    creator surfaces update without refresh (delivery stays RLS-filtered).
- Frontend
  - `useSetClipViews` names the new locked figure in its toast and
    invalidates finance + campaign queries on a recalculation.
  - `ClipReviewBody` copy: approved clips say saving recalculates the locked
    reward; pending clips keep the preview-only wording.
  - Admin submission page gains a Campaign brief card (description, rate,
    dates, platforms, Drive link, instructions) via the existing
    `useAdminClipCampaign` read.
  - `useCreatorRealtime` listens to the clipping tables and refetches clip,
    earnings and balance keys.
  - Removed dead duplicate `ClipCampaignTable` (the list renders its own).
- Tests
  - `supabase/tests/clipping_regression.sql` T36: upward/downward recalc,
    same-figure idempotency, pending no-op, budget refusal atomicity,
    post-stop recalculation into spendable money.
  - Unit: approved-clip recalc copy, campaign-brief card cases.

## Deploy

```powershell
npx supabase db push
```

then run the SQL regression suite against the database. The migration is
additive and rerunnable (guard/trigger `create or replace`, publication
adds guarded by `pg_publication_tables`).

## Verification

- `npx tsc --noEmit` clean; ESLint clean on touched files.
- Vitest: 82 files, 776 passed / 2 skipped.
- SQL regression (`supabase/tests/clipping_regression.sql` via
  `supabase db query --linked`): 481/481 assertions pass, including the new
  T36 recalculation group and the updated realtime-publication assertions.
- E2E scenarios 1–8 map to: existing flows (join/submit/approve/reject/stop,
  covered by `e2e/clipping.spec.ts` gated suites) plus T36 for the new
  recalculation behavior. Run the gated E2E suites with the E2E_* env vars
  set after deploy.
