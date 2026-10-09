import { describe, expect, it } from 'vitest'
import {
  earningsLockedHint,
  insufficientBalanceMessage,
  withdrawalLockedLine,
} from './lockedMoneyCopy'

describe('withdrawalLockedLine', () => {
  it('formats a positive lock into the muted informational line', () => {
    expect(withdrawalLockedLine(600)).toBe(
      '₹600.00 is locked in clipping campaigns and cannot be withdrawn yet.',
    )
  })

  it('formats the lock with the standard two-decimal rupee figure', () => {
    expect(withdrawalLockedLine(640.5)).toBe(
      '₹640.50 is locked in clipping campaigns and cannot be withdrawn yet.',
    )
  })

  it('returns null at zero locked - no empty "you have nothing locked" row', () => {
    expect(withdrawalLockedLine(0)).toBeNull()
  })

  it('returns null for a negative lock, which the server never produces', () => {
    expect(withdrawalLockedLine(-1)).toBeNull()
  })
})

describe('insufficientBalanceMessage', () => {
  it('names the locked amount and the two release actions when locked and some spendable both exist', () => {
    expect(insufficientBalanceMessage(640, 600)).toBe(
      '₹600.00 of your balance is locked in clipping campaigns. Stop the campaign or ask the admin to close it to make that money available.',
    )
  })

  it('says no funds are available when everything is locked (clamped 0.00 floor)', () => {
    expect(insufficientBalanceMessage(0, 600)).toBe('No funds are currently available to withdraw.')
  })

  it('keeps the generic pre-Phase-9 message when no money is locked', () => {
    expect(insufficientBalanceMessage(640, 0)).toBe('Insufficient balance. Available: ₹640.00.')
  })

  it('keeps the generic message when nothing is available and nothing is locked', () => {
    expect(insufficientBalanceMessage(0, 0)).toBe('Insufficient balance. Available: ₹0.00.')
  })

  it('formats the available figure with two decimals in the generic branch', () => {
    expect(insufficientBalanceMessage(640.5, 0)).toBe(
      'Insufficient balance. Available: ₹640.50.',
    )
  })
})

describe('earningsLockedHint', () => {
  it('offers the exact release conditions, never a promise of automatic unlock', () => {
    expect(earningsLockedHint()).toBe(
      'Unlocks when you stop the campaign or the admin closes it',
    )
  })
})