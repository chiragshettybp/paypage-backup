import type { PlatformSettings } from './types'

export interface FeeBreakdown {
  gross: number
  commissionRate: number
  commissionAmount: number
  transactionFeeRate: number
  transactionFeeAmount: number
  creatorNet: number
}

/**
 * Fee Engine — the single CLIENT-SIDE mirror of the server Fee Engine.
 *
 * Server authority: public.platform_fee_split() (numeric(12,2)) decides the
 * snapshot persisted on orders/bookings and the NET ledger credit. This module
 * is DISPLAY ONLY — it must never be persisted or sent to the backend.
 *
 * Integer-paise rule: all math below runs in integer paise (₹1 = 100 paise)
 * with a single rounding per component, mirroring SQL round(x, 2). JS floats
 * never touch authoritative money; gross input is quantized to paise first.
 */
export function computeFees(gross: number, settings: Pick<PlatformSettings, 'commission_rate' | 'transaction_fee_rate'>): FeeBreakdown {
  const grossPaise = toPaise(gross)
  const commissionRate = Number(settings.commission_rate)
  const transactionFeeRate = Number(settings.transaction_fee_rate)
  const commissionPaise = Math.round((grossPaise * commissionRate) / 100)
  const transactionFeePaise = Math.round((grossPaise * transactionFeeRate) / 100)
  const creatorNetPaise = grossPaise - commissionPaise - transactionFeePaise
  return {
    gross: fromPaise(grossPaise),
    commissionRate,
    commissionAmount: fromPaise(commissionPaise),
    transactionFeeRate,
    transactionFeeAmount: fromPaise(transactionFeePaise),
    creatorNet: fromPaise(creatorNetPaise),
  }
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function toPaise(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 100)
}

export function fromPaise(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.round(n) / 100
}