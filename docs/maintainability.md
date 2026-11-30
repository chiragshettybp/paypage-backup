# PayPage — Maintainability & Tech-Debt Ledger

Status: **audit record.** A conformance scan of the codebase. Numeric claims are
from the current tree.

## 1. Debt markers

**0** `TODO`, **0** `FIXME`, **0** `HACK`, **0** `XXX` across `src/` and
`supabase/` (case-sensitive, whole-word). The only case-insensitive hits are
`XXXXXXXX` placeholders in user-facing copy
(`src/features/clips/lib/platformRules.ts:78-79`).

Interpretation: either the codebase is genuinely tidy, or debt is tracked
out-of-band. Either way there is no in-repo marker trail to lean on — keep it
that way and track debt in this file instead of `// TODO`.

## 2. Largest modules

Top by line count (non-test):

| Lines | File |
|---|---|
| 1814 | `src/features/admin/lib/types.ts` |
| 1757 | `src/features/admin/lib/api.ts` |
| 1173 | `src/lib/api.ts` |
| 986 | `src/features/admin/support/pages/SupportConfigPage.tsx` |
| 910 | `src/lib/types.ts` |
| 897 | `src/features/admin/support/pages/SupportTicketDetailPage.tsx` |
| 855 | `src/features/admin/clips/components/ClipReviewBody.tsx` |
| 719 | `src/features/pages/editor/InspectorPanel.tsx` |
| 666 | `src/features/storefront/builder/InspectorPanel.tsx` |
| 633 | `src/features/admin/commerce/pages/PaymentDetailPage.tsx` |

Watch-list: `admin/lib/api.ts` + `admin/lib/types.ts` + `src/lib/api.ts` are the
central chokepoints; they are large but cohesive (one export per RPC, per
`AGENTS.md`). The two separate `InspectorPanel.tsx` files are a candidate for a
shared abstraction if they drift. `SupportConfigPage` / `SupportTicketDetailPage`
are the largest single screens.

## 3. Dependencies

- Runtime: React 19, React Router 7, HeroUI 3.2, `@supabase/supabase-js` 2,
  TanStack Query 5, GSAP, lucide-react.
- Tooling: TypeScript `~5.6.2` (patch-only line), Vite 6, Vitest 5,
  ESLint 10, Tailwind 4, Playwright 1.63, `esbuild 0.25.12` (pinned for the
  edge checker).
- Lockfile: `lockfileVersion: 3`; **0** entries marked `deprecated`.
- **No dependency/security audit gate** in CI (`docs/analytics.md` Gap A3).
  Audit status requires registry data and was not run here.

Follow-ups: (a) add `npm audit --audit-level=high` (or Dependabot) to CI;
(b) review whether the TypeScript `~5.6.2` tilde is intentional.

## 4. Test coverage signals

- **107** Vitest files (`src/**/*.test.ts(x)`).
- **16** Playwright specs (`e2e/*.spec.ts`), env-gated except the new
  credential-free `e2e/seo-a11y.spec.ts`.
- **20** SQL regression suites (`supabase/tests/*.sql`), single-transaction,
  `ROLLBACK`-terminated.

Money paths are well covered (server fee engine `platform_fee_split`, ledger
invariant, capture/credit, withdrawal reservation race, clip reward math,
checkout + withdrawal idempotency). See `docs/regressiontest.md`.

**Untested money-adjacent module**: `src/lib/fee.ts` `computeFees()` has no
direct unit test (its `fromPaise`/`toPaise` helpers are exercised indirectly).
It is documented as display-only and must never be persisted or sent, so risk is
bounded — but it is the one financial mirror without a dedicated test. Add one.

## 5. Code conventions conformance

- **Frontend primitives**: `AGENTS.md` requires HeroUI primitives and local
  wrappers only. An audit found **77 raw `<button>`** and **64 raw
  `<input>/<select>/<textarea>`** outside `src/components/ui/` (excluding
  tests). See the product/UX report for the file list. This is the largest
  convention drift.
- **List states**: `AGENTS.md` requires ListSkeleton / EmptyState / ErrorState /
  populated on every list. Most comply; exceptions:
  `features/clips/components/MyClipsTab.tsx` (uses EmptyState for loading and
  error), `admin/overview/pages/OverviewPage.tsx` (empty alerts pane shows a
  perpetual skeleton), and two dev-only pages.
- **One named api export per RPC** and TanStack Query key mirroring are followed
  (`src/lib/api.ts`, `src/features/admin/lib/api.ts`,
  `src/lib/queryClient.ts`, `adminQueryKeys`).

## 6. Documentation debt

- Support system: now documented in `docs/support.md` (was undocumented).
- Privacy/retention: now in `docs/privacy.md`.
- Operations/DR: now in `docs/operations.md`.
- Notifications: now in `docs/notifications.md`.
- `SUPPORT_SYSTEM_PLAN.md` describes a system that was not built — either
  reconcile it or mark it historical.
- `src/lib/observability.ts` previously pointed at `docs/privacy.md`, which now
  exists.

## 7. Recommended next steps

1. Add an audit/Dependabot gate to CI.
2. Add a direct unit test for `src/lib/fee.ts`.
3. Work down the raw-element list, starting with money/checkout-adjacent
   screens (`WithdrawalRequestForm`, `AdjustmentModal`, revenue/profit filters).
4. Fix the stub: theme workspace "Unpublish" is a no-op
   (`ThemeWorkspaceView.tsx:213`).
5. Keep this file as the debt trail (no in-repo `TODO`s by convention).
