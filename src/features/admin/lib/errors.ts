type ErrorLike = { message?: string; code?: string } | string | null | undefined

function errorParts(error: ErrorLike): { code: string | null; message: string } {
  if (typeof error === 'string') return { code: null, message: error }
  if (error && typeof error === 'object') {
    return { code: error.code ?? null, message: error.message ?? '' }
  }
  return { code: null, message: '' }
}

const WITHDRAWAL_ERROR_MESSAGES: Record<string, string> = {
  withdrawal_not_found: 'That withdrawal no longer exists.',
  invalid_action: 'Invalid review action.',
  invalid_state: 'Only pending withdrawals can be reviewed.',
  reason_required: 'Please enter a reason for rejection.',
  invalid_reference: 'Enter a valid transaction / UTR reference (4–64 characters).',
  reference_mismatch: 'This withdrawal was already completed with a different reference.',
  not_authorized: 'You don’t have access to this information.',
}

const CREATOR_ERROR_MESSAGES: Record<string, string> = {
  creator_not_found: 'That creator no longer exists.',
  invalid_role: 'Role must be either Creator or Admin.',
  cannot_demote_last_admin: 'You can’t demote the last remaining admin.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  invalid_status: 'Please choose a valid status filter.',
  not_authorized: 'You don’t have access to this information.',
}

const CATALOGUE_ERROR_MESSAGES: Record<string, string> = {
  product_not_found: 'That product no longer exists.',
  session_not_found: 'That session no longer exists.',
  invalid_status: 'Please choose a valid moderation status.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const THEME_ERROR_MESSAGES: Record<string, string> = {
  theme_not_found: 'That theme no longer exists.',
  theme_not_published: 'That theme isn’t published yet.',
  invalid_theme_config: 'The theme config has issues — click Validate to see them.',
  invalid_name: 'Theme name must be at least 2 characters.',
  invalid_thumbnail: 'Thumbnail must be a valid https URL.',
  invalid_status: 'Please choose a valid theme status.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const NOT_AUTHORIZED = 'You don’t have access to this information.'
const RATE_LIMITED = 'Too many requests. Please wait a moment and try again.'
const DATE_RANGE = 'Please choose a valid date range up to 365 days.'
const GENERIC_RPC = 'We couldn’t load this right now. Please try again.'
const MUTATION_FAILED = 'We couldn’t complete that request. Please try again.'

export function adminRpcError(error: ErrorLike): Error {
  const { code, message } = errorParts(error)
  const haystack = code ?? message

  if (WITHDRAWAL_ERROR_MESSAGES[haystack]) return new Error(WITHDRAWAL_ERROR_MESSAGES[haystack])
  if (CREATOR_ERROR_MESSAGES[haystack]) return new Error(CREATOR_ERROR_MESSAGES[haystack])
  if (CATALOGUE_ERROR_MESSAGES[haystack]) return new Error(CATALOGUE_ERROR_MESSAGES[haystack])
  if (THEME_ERROR_MESSAGES[haystack]) return new Error(THEME_ERROR_MESSAGES[haystack])
  if (haystack === 'Invalid status filter.' || haystack === 'Invalid role filter.') {
    return new Error('Please choose a valid filter.')
  }
  if (haystack === 'Invalid price range.') {
    return new Error('The minimum price can’t be higher than the maximum.')
  }

  if (code === '22023' || /Invalid date range/.test(haystack) || /365 days/.test(haystack)) {
    return new Error(DATE_RANGE)
  }
  if (code === '42501' || /not_authorized/.test(haystack) || /permission denied/.test(haystack) || /row-level security/.test(haystack)) {
    return new Error(NOT_AUTHORIZED)
  }
  if (/RATE_LIMIT/.test(haystack) || /rate limit/i.test(haystack)) {
    return new Error(RATE_LIMITED)
  }
  if (/PGRST\d{3}/.test(haystack)) {
    return new Error(GENERIC_RPC)
  }
  return new Error(MUTATION_FAILED)
}