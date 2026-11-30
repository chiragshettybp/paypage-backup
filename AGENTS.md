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
  Never modify an existing suite to accommodate new code. To run *all* suites as
  a pass/fail gate, use `npm run regression:sql` (or the manual
  `sql-regression.yml` workflow); the per-suite developer runner prints `FAILS`
  but exits 0, so it is not a gate on its own.
- Playwright (`npm run test:e2e`) is env-gated and skips without credentials;
  a skip is not a pass. Journey fixtures are one-shot by design (join is
  irreversible, budget is consumed); the file documents its reset contract.

## CI/CD gates (see `docs/ci-cd.md`)

Every push/PR runs the same gates a developer must run locally:

| Gate | Command | CI job |
|---|---|---|
| Types | `npm run typecheck` | `web` |
| Lint | `npm run lint` | `web` |
| Migrations valid/ordered/non-destructive | `npm run check:migrations` | `web` |
| `.env.example` parity | `npm run check:env-example` | `web` |
| Unit/component tests | `npm test` | `web` |
| Build | `npm run build` | `web` |
| No server-only secret in bundle | `npm run check:bundle-secrets` | `web` |
| Edge functions parse + logging policy | `npm run check:edge` | `edge` |
| Credential-free e2e | `npx playwright test e2e/smoke.spec.ts e2e/seo-a11y.spec.ts` | `e2e` |
| Prod dependency audit | `npm audit --omit=dev --audit-level=high` | `deps` |

`npm run verify` runs the local web gates in one shot. Releases are
`workflow_dispatch`-only (`release.yml`) and Environment-gated; migrations are
never auto-applied.

## AI coding-agent change protocol

An agent changing this repo follows these ten steps. They are not optional and
are enforced by `ci.yml` where a machine can check them.

1. **Read before you write.** Load this file plus the doc(s) for the area, then
   the live code and migrations. Code wins over docs; if they disagree, fix the
   doc in the same change.
2. **One intent per change.** No drive-by refactors, renames, formatting, or
   dependency bumps. An unrelated cleanup is a separate change.
3. **Preserve money invariants.** Never add a wallet, a stored balance, or a
   second ledger; never move money arithmetic to the client; unlocking must
   never write `ledger_entries`. Ledger rows stay append-only.
4. **Migrations are append-only and forward-only.** Add a new
   `YYYYMMDDHHMMSS_snake_name.sql`; never edit an applied migration; never
   include a statement-level destructive op (`DROP DATABASE`, `DROP SCHEMA`,
   bare `TRUNCATE`) — `check:migrations` blocks it. A `drop column`/`drop
   constraint` is allowed only as a reviewed, data-preserving forward migration.
5. **Respect the RPC contract.** `SECURITY DEFINER`, `search_path = public`,
   `{ok, …}` jsonb, explicit grants, admin `is_admin()` then
   `admin_token_valid()` before any write; no client-supplied amount, rate,
   budget, or id.
6. **Use the frontend primitives.** `@heroui/react` plus the local wrappers; no
   raw inputs/buttons, no hand-rolled modals, no `₹` literals in code. Every new
   env var is added to `.env.example` (or `check:env-example` fails).
7. **Run the gates you claim.** Execute `typecheck`, `lint`, `test`, `build`,
   `check:edge`, `check:migrations`, `check:env-example`, `check:bundle-secrets`
   and report the observed result — never a result you did not see.
8. **Test the new behaviour.** Add/adjust Vitest for logic and components; add a
   new single-transaction SQL suite for SQL. Never modify an existing SQL
   regression suite to accommodate new code.
9. **Never leak or fabricate secrets.** Do not print, log, or commit secret
   values; do not put a server-only secret in client code/env (the bundle scan
   catches `service_role`).
10. **Report honestly.** Separate *implemented*, *locally tested*,
    *deployment-verified*, and *blocked/unverified*. State what you could not
    verify (live Supabase/Razorpay, Deno typecheck, Environment secrets) instead
    of implying it passed.

### Change report format

```
## Change
<what and why, one paragraph>

## Files
<path — one-line reason>

## Verification
<exact command → observed result, one per line>

## Risk / rollback
<blast radius; how to revert; forward-fix if a migration shipped>

## Blocked / unverified
<what needs a live env or credentials, and how to check it>
```
