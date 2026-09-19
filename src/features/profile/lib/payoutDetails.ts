export interface PayoutDetails {
  account_holder_name: string
  account_number: string
  ifsc_code: string
}

export type PayoutField = keyof PayoutDetails

export type PayoutErrors = Partial<Record<PayoutField, string>>

export const EMPTY_PAYOUT_DETAILS: PayoutDetails = {
  account_holder_name: '',
  account_number: '',
  ifsc_code: '',
}

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/
const ACCOUNT_RE = /^\d{9,18}$/

export function parsePayoutDetails(value: Record<string, unknown> | null | undefined): PayoutDetails {
  const source = value ?? {}
  const read = (key: PayoutField) =>
    typeof source[key] === 'string' ? (source[key] as string) : ''
  return {
    account_holder_name: read('account_holder_name'),
    account_number: read('account_number'),
    ifsc_code: read('ifsc_code'),
  }
}

export function normalizePayoutDetails(details: PayoutDetails): PayoutDetails {
  return {
    account_holder_name: details.account_holder_name.trim().replace(/\s+/g, ' '),
    account_number: details.account_number.replace(/\D/g, ''),
    ifsc_code: details.ifsc_code.trim().toUpperCase(),
  }
}

export function validatePayoutDetails(details: PayoutDetails): PayoutErrors {
  const normalized = normalizePayoutDetails(details)
  const errors: PayoutErrors = {}

  if (normalized.account_holder_name.length < 2) {
    errors.account_holder_name = 'Enter the account holder name (at least 2 characters).'
  } else if (normalized.account_holder_name.length > 60) {
    errors.account_holder_name = 'Account holder name must be 60 characters or fewer.'
  }

  if (!ACCOUNT_RE.test(normalized.account_number)) {
    errors.account_number = 'Enter a valid account number (9–18 digits).'
  }

  if (!IFSC_RE.test(normalized.ifsc_code)) {
    errors.ifsc_code = 'Enter a valid IFSC code (e.g. HDFC0001234).'
  }

  return errors
}

export function isPayoutDetailsComplete(details: PayoutDetails): boolean {
  return Object.keys(validatePayoutDetails(details)).length === 0
}

export function hasPayoutDetails(value: Record<string, unknown> | null | undefined): boolean {
  return isPayoutDetailsComplete(parsePayoutDetails(value))
}
