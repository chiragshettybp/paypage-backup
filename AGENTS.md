# AGENTS.md — PayPage working conventions

This file states the conventions an implementation agent must follow. They are
verified against the live tree and migrations, not aspirational. Full detail
lives in `docs/architecture.md`, `docs/adminarchitecture.md`,
`docs/adminfeatures.md`, `docs/clippingfeature.md`, `docs/clippingphase.md`.

## Source-of-truth priority

```
running code → migrations → business/financial logic → adminfeatures.md → documentation
```

If a doc conflicts with verified code, code wins and the doc is updated.

## Money discipline (non-negotiable)

- The ledger (`ledger_entries`) is the only money record. No wallet, no stored
  balance, no second ledger. Balances are derived, never stored.
- Money is `numeric(12,2)` (rate `numeric(14,4)`). No client-side money
  arithmetic; the server computes, the client renders through `Amount`.
- Every financial mutation runs server-side in one transaction, is idempotent,
  and (admin side) is PIN-gated + audited in the same transaction.
- Unlocking / availability changes never write ledger rows.

## Clipping conventions (`docs/clippingfeature.md` §2–§16)

- Flow: admin campaign → creator join (server-issued 6-digit code) → submit URL
  → admin review → admin-entered valid views → server-computed reward →
  LOCKED → stop/close unlocks → existing withdrawal rail.
- Reward = `round(valid_views / 1000.0 × payout_per_1k_views, 2)`, PostgreSQL
  numeric only. Cap then threshold. Rate frozen on first credit.
- Budget: `sum(rewards) <= budget_total`, enforced under a campaign row lock.
  Lock order everywhere: clip → participation → campaign.
- Five tables: `clip_campaigns`, `clip_campaign_participants`, `clips`,
  `clip_reviews` (append-only), `clip_rewards` (immutable, undeletable).
- 30 RPCs (`clip_*` creator, `admin_clip_*` admin) + the modified
  `create_withdrawal_reservation`. All `SECURITY DEFINER`, `search_path =
  public`, `{ok, …}` jsonb, explicit grants, no client amount/rate/budget/id.
- Guards verbatim: admin `is_admin()` first, then `admin_token_valid()` before
  any write; creator inline role + `is_suspended = false` check.
- RLS: creators read own rows only; no creator DML anywhere (revoked grants +
  triggers). `anon` reads nothing.
- Audit actions: `campaign.*` (lifecycle), `campaign.clip.close`,
  `campaign.remove_participant`, `admin.clip.*` (code_rotate, approve,
  set_views, reject, defer). Labels in `auditMeta.ts`.
- Reconciliation kinds: 8 legacy + 5 clip (`clip_missing_ledger`,
  `clip_orphan_ledger`, `clip_reward_amount_mismatch`, `clip_budget_mismatch`,
  `clip_locked_after_close`). Detection-only; repair is the audited
  `adjustment` tool.
- Realtime extends `useCreatorRealtime` and `adminRealtimeRegistry`; never a
  second system. Report tabs are snapshots with a generated-at line.
- No social APIs, no URL fetching, no auto-approval, no bulk actions.

## Frontend

- Primitives from `@heroui/react`; local wrappers only (`Amount`,
  `StatusPill`, `DataTable`, dialogs, skeletons, `FormField`, `ConfirmDialog`,
  `AdminPinModal`). No raw inputs/buttons, no hand-rolled modals.
- Every list: `ListSkeleton` / `EmptyState` / `ErrorState` / populated. No
  `₹` literals outside prose. 390 px usable, keyboard reachable.
- One named api export per RPC (`src/lib/api.ts` creator,
  `src/features/admin/lib/api.ts` admin); TanStack Query keys in
  `src/lib/queryClient.ts` mirrored in `adminQueryKeys`; invalidation
  functions per surface, never blanket invalidation.

## Testing

- `npm run typecheck`, `npm run lint`, `npm run build` green at every gate.
- Vitest (`npm test`) for pure logic/components.
- SQL regression: `node supabase/tests/run-regression.mjs
  supabase/tests/<suite>.sql` (needs `SUPABASE_PROJECT_REF` + the management
  token). Suites are single-transaction, self-seeded, ending in `ROLLBACK`.
  Never modify an existing suite to accommodate new code.
- Playwright (`npm run test:e2e`) is env-gated and skips without credentials;
  a skip is not a pass. Journey fixtures are one-shot by design (join is
  irreversible, budget is consumed); the file documents its reset contract.
