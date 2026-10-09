import { describe, expect, it } from 'vitest'
import {
  campaignBudgetLeftLabel,
  campaignBudgetShareLabel,
  campaignBudgetView,
} from './campaignBudget'

/**
 * Phase 7 §12's budget example, as display logic: ₹1,000 budget with ₹600
 * committed leaves ₹400; committing to the total leaves ₹0.00 and the label
 * must say "Full" rather than counting down to zero; anything above the total
 * is clamped and flagged rather than shown as a negative balance. The hard
 * ceiling itself is enforced server-side — these are the words around it.
 */
describe('campaignBudget display', () => {
  it('shows remaining budget and percentage from the two server figures', () => {
    const view = campaignBudgetView(600, 1000)
    expect(view.remaining).toBe(400)
    expect(view.share).toBe(60)
    expect(view.full).toBe(false)
    expect(view.over).toBe(false)

    expect(campaignBudgetLeftLabel(600, 1000)).toBe('₹400.00 left of ₹1,000.00')
    expect(campaignBudgetShareLabel(600, 1000)).toBe('60% committed')
  })

  it('says "Full" once budget_remaining is 0 or below', () => {
    const exact = campaignBudgetView(1000, 1000)
    expect(exact.remaining).toBe(0)
    expect(exact.full).toBe(true)
    expect(campaignBudgetLeftLabel(1000, 1000)).toBe('Full — ₹1,000.00 committed')

    // Over-committed is still "Full" — the ceiling was hit either way.
    expect(campaignBudgetView(1200, 1000).full).toBe(true)
    expect(campaignBudgetLeftLabel(1200, 1000)).toBe('Full — ₹1,000.00 committed')
  })

  it('clamps the over-budget state instead of rendering a negative figure', () => {
    const over = campaignBudgetView(1_500, 1_000)
    expect(over.remaining).toBe(0)
    expect(over.share).toBe(100)
    expect(over.over).toBe(true)
    expect(campaignBudgetLeftLabel(1_500, 1_000)).toBe('Full — ₹1,000.00 committed')
    expect(campaignBudgetShareLabel(1_500, 1_000)).toBe('100% committed')
  })

  it('never divides by a zero or absent total', () => {
    expect(campaignBudgetView(100, 0)).toMatchObject({ share: 0, remaining: 0, full: false })
    expect(campaignBudgetLeftLabel(100, 0)).toBe('No budget set')
    expect(campaignBudgetShareLabel(null, null)).toBe('0% committed')
    // Nothing committed against a real budget is 100% remaining, not "Full".
    expect(campaignBudgetView(0, 1000).full).toBe(false)
    expect(campaignBudgetLeftLabel(0, 1000)).toBe('₹1,000.00 left of ₹1,000.00')
  })

  it('never produces a non-finite figure, whatever it is fed', () => {
    const view = campaignBudgetView(Number.NaN, 1000)
    expect(Number.isFinite(view.share)).toBe(true)
    expect(Number.isFinite(view.remaining)).toBe(true)
    expect(Number.isFinite(view.share) && view.share >= 0 && view.share <= 100).toBe(true)
  })
})
