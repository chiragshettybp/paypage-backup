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
 * Fee Engine — the single source of commission/transaction-fee math.
 * Used everywhere fees are shown or persisted (checkout, orders, earnings).
 * The resulting rates/amounts are snapshotted onto the transaction row at
 * purchase time so later admin fee changes never rewrite history.
 */
export function computeFees(gross: number, settings: Pick<PlatformSettings, 'commission_rate' | 'transaction_fee_rate'>): FeeBreakdown {
  const commissionRate = Number(settings.commission_rate)
  const transactionFeeRate = Number(settings.transaction_fee_rate)
  const commissionAmount = round2((gross * commissionRate) / 100)
  const transactionFeeAmount = round2((gross * transactionFeeRate) / 100)
  const creatorNet = round2(gross - commissionAmount - transactionFeeAmount)
  return {
    gross,
    commissionRate,
    commissionAmount,
    transactionFeeRate,
    transactionFeeAmount,
    creatorNet,
  }
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function toPaise(n: number): number {
  return Math.round(n * 100)
}

export function fromPaise(n: number): number {
  return round2(n / 100)
}