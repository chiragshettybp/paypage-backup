/**
 * Pure formatters for the campaign Report tab (Phase 10).
 *
 * Percentages are derived from server-provided numerator/denominator pairs
 * and clamped to 0…100, so the tab can never render a nonsense figure from
 * rounded strings. Money is never formatted here: every money figure renders
 * through `Amount` at the component layer.
 */

/** Clamp a ratio to a displayable 0…100 percentage. Zero-safe: 0/0 is 0. */
export function clampPercent(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return 0
  const value = (numerator / denominator) * 100
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

/** Committed share of the budget: committed / total, clamped. */
export function committedShare(committed: number, total: number): number {
  return clampPercent(committed, total)
}

/** Funnel conversion: approved / submitted, clamped. */
export function funnelConversion(approved: number, submitted: number): number {
  return clampPercent(approved, submitted)
}

/** Rejection share of the funnel: rejected / submitted, clamped. */
export function funnelRejectionShare(rejected: number, submitted: number): number {
  return clampPercent(rejected, submitted)
}
