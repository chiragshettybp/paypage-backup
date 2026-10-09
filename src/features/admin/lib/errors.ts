type ErrorLike = { message?: string; code?: string; details?: string } | string | null | undefined

function errorParts(error: ErrorLike): { code: string | null; message: string; details: string } {
  if (typeof error === 'string') return { code: null, message: error, details: '' }
  if (error && typeof error === 'object') {
    return { code: error.code ?? null, message: error.message ?? '', details: error.details ?? '' }
  }
  return { code: null, message: '', details: '' }
}

const WITHDRAWAL_ERROR_MESSAGES: Record<string, string> = {
  withdrawal_not_found: 'That withdrawal no longer exists.',
  invalid_action: 'Invalid review action.',
  invalid_state: 'Only pending withdrawals can be reviewed.',
  reason_required: 'Please enter a reason for rejection.',
  invalid_reference: 'Enter a valid transaction / UTR reference (8–64 characters).',
  reference_mismatch: 'This withdrawal was already completed with a different reference.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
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
  storefront_not_found: 'We couldn’t find your storefront to apply this theme.',
  invalid_theme_config: 'The theme config has issues — click Validate to see them.',
  invalid_name: 'Theme name must be at least 2 characters.',
  invalid_thumbnail: 'Thumbnail must be a valid https URL.',
  invalid_status: 'Please choose a valid theme status.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const COMMERCE_ERROR_MESSAGES: Record<string, string> = {
  order_not_found: 'That order no longer exists.',
  booking_not_found: 'That booking no longer exists.',
  invalid_state: 'This booking can’t be changed from its current state.',
  reason_required: 'Please enter a reason for the cancellation.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const PAYMENT_ERROR_MESSAGES: Record<string, string> = {
  payment_not_found: 'That payment no longer exists.',
  invalid_state: 'That payment can’t be changed from its current state.',
  reason_required: 'Please enter a reason — it is recorded with the audit trail.',
  reason_too_short: 'The reason must be at least 10 characters.',
  payment_not_capturable: 'This payment has no gateway payment id yet, so it can’t be captured here.',
  payment_not_refundable: 'This payment has no gateway payment id, so it can’t be refunded here.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const FINANCE_ERROR_MESSAGES: Record<string, string> = {
  reason_required: 'Please enter a reason — it is recorded with the audit trail.',
  reason_too_short: 'The reason must be at least 10 characters.',
  amount_zero: 'The adjustment amount can’t be zero.',
  amount_out_of_range: 'That amount is outside the allowed range.',
  creator_not_found: 'That creator no longer exists.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const RECONCILIATION_ERROR_MESSAGES: Record<string, string> = {
  finding_not_found: 'That finding no longer exists.',
  finding_already_resolved: 'This finding has already been resolved.',
  auto_restore_failed: 'The automatic fix couldn’t be applied.',
  adjustment_failed: 'The ledged adjustment behind this fix couldn’t be written.',
  entity_not_found: 'The order or booking for this finding no longer exists.',
  reconciliation_sweep_failed: 'The sweep couldn’t be completed — please check the server log and try again.',
  reason_required: 'Please enter a resolution note — it becomes part of the audit trail.',
  reason_too_short: 'The resolution note must be at least 10 characters.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const SETTINGS_ERROR_MESSAGES: Record<string, string> = {
  version_conflict: 'Another admin changed these settings while you were editing. Review the latest values and save again.',
  commission_out_of_range: 'Commission must be between 0 and 100%.',
  transaction_fee_out_of_range: 'Transaction fee must be between 0 and 50%.',
  fee_sum_invalid: 'Commission + transaction fee must stay below 100% so creators keep a positive net.',
  minimum_withdrawal_out_of_range: 'Minimum withdrawal must be 0 or higher.',
  pin_expiry_out_of_range: 'PIN expiry must be between 1 and 1440 minutes.',
  audit_retention_out_of_range: 'Audit retention must be at least 1 day, or blank to keep everything.',
  operational_captured_age_out_of_range: 'Captured-payment age threshold must be at least 1 hour.',
  operational_approved_age_out_of_range: 'Approved-withdrawal age threshold must be at least 1 day.',
  profit_margin_out_of_range: 'Profit margin must be between 0 and 100%.',
  clip_rate_out_of_range: 'Default clip rate must be above ₹0 and at most ₹1,000 per 1,000 views.',
  settings_not_found: 'Platform settings are missing — please contact support.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: 'You don’t have access to this information.',
}

const AUTODM_ERROR_MESSAGES: Record<string, string> = {
  request_not_found: 'That AutoDM request no longer exists.',
  invalid_action: 'Invalid review action.',
  note_required: 'Please write a reason so the creator knows what to fix.',
  not_authorized: 'You don’t have access to this information.',
}

const CLIP_CAMPAIGN_ERROR_MESSAGES: Record<string, string> = {
  campaign_not_found: 'That campaign no longer exists.',
  campaign_not_deletable: 'Only an empty draft campaign can be deleted.',
  campaign_has_participants: "Creators have already joined this campaign, so it can't be deleted. Pause it instead.",
  campaign_not_published: "This campaign isn't published yet.",
  campaign_closed: "This campaign is closed, so its details can no longer be changed.",
  // Phase 8 close. The close RPC returns the draft case as the shared
  // `invalid_status` code; this client-side code is what the drawer displays
  // for it, so its name deliberately differs from the campaign_moderation
  // "invalid_status" phrase that the review queue uses.
  close_not_allowed: 'This campaign was never published — nothing to close.',
  rate_locked: 'The ?/1K rate is frozen because this campaign has already paid out.',
  unchanged: 'Nothing changed - the campaign already matches those values.',
  invalid_payload: "We couldn't read those campaign details. Refresh the page and try again.",
  invalid_title: 'Title must be between 3 and 120 characters.',
  invalid_description: 'Please write a description of 2,000 characters or fewer.',
  invalid_instructions: 'Please write instructions of 4,000 characters or fewer.',
  invalid_drive_url: 'The drive link must start with https://drive.google.com/.',
  invalid_platforms: 'Pick at least one platform: Instagram, YouTube or TikTok.',
  invalid_budget: 'Total budget must be more than ?0.',
  invalid_payout_rate: 'The ?/1K rate must be above ?0 and at most ?1,000.',
  invalid_min_reward_threshold: "The minimum reward threshold can't be negative.",
  invalid_max_reward: 'The maximum reward per submission must be more than ?0.',
  invalid_participant_limit: 'The participant cap must be at least 1.',
  invalid_max_clips: 'The clips-per-creator cap must be at least 1.',
  invalid_schedule: 'The end date must be after the start date.',
  invalid_banner_url: 'The banner must be an image from the clip-banners bucket.',
  pin_required: 'Your PIN session has expired. Enter your PIN to continue.',
  not_authorized: "You don't have access to this information.",
  // Phase 3 participation errors
  campaign_not_open: 'This campaign is not accepting new participants right now.',
  campaign_full: 'This campaign has reached its participant limit or has no budget remaining.',
  not_participant: "You can't join this campaign — you don't have an active participation.",
  already_stopped: 'You have already stopped participating in this campaign.',
  code_generation_failed: 'Could not generate a unique code. Please try again.',
  invalid_reason: 'Please enter a reason for this action.',
  // Phase 5 review queue
  //
  // `invalid_status` and `invalid_note` here are the clip review ones. They share
  // their names with the moderation status filter and the participant-removal
  // reason, and each map is consulted before the next, so the first match wins -
  // which is why the clip-specific wording below is written to read correctly for
  // the review queue rather than borrowing either phrase.
  clip_not_found: 'That clip no longer exists.',
  invalid_status: 'This clip has already been decided, so it can’t be changed.',
  already_claimed: 'Another reviewer is already looking at this clip.',
  invalid_rejection_reason: 'Please choose a reason for the rejection.',
  invalid_note: 'Please write a note explaining this - the creator will see it.',
  invalid_checklist: 'The verification checklist has an unexpected answer.',
  invalid_checklist_outcome: 'Please choose a valid checklist filter.',
  // Phase 7 approve-and-credit
  already_approved: 'This clip has already been approved and paid out.',
  checklist_not_passed: 'The review checklist has to pass before this clip can be approved.',
  views_not_recorded: 'Record the valid view count before approving this clip.',
  verification_incomplete: 'Tick all eight approval checks before approving.',
  budget_exceeded: "This campaign's budget is fully committed. No money was moved.",
  // Views recalc: an approved clip should always carry its reward; if it does
  // not, the ledger is inconsistent and the edit is refused with nothing written.
  reward_not_found: "This clip's reward record is missing, so the views can't be repriced. No money was moved.",
}

const NOT_AUTHORIZED = 'You don’t have access to this information.'
const RATE_LIMITED = 'Too many requests. Please wait a moment and try again.'
const DATE_RANGE = 'Please choose a valid date range up to 365 days.'
const GENERIC_RPC = 'We couldn’t load this right now. Please try again.'
const MUTATION_FAILED = 'We couldn’t complete that request. Please try again.'

export function adminRpcError(error: ErrorLike): Error {
  const isPlainString = typeof error === 'string'
  const { code, message, details } = errorParts(error)
  const haystack = code ?? message
  const text = message.trim()

  function map(base: string): Error {
    let detail = details.trim()
    if (!detail && !isPlainString && !/PGRST/.test(code ?? '')) {
      detail = text
    }
    return new Error(detail ? `${base} (${detail})` : base)
  }

  if (WITHDRAWAL_ERROR_MESSAGES[haystack]) return map(WITHDRAWAL_ERROR_MESSAGES[haystack])
  if (CREATOR_ERROR_MESSAGES[haystack]) return map(CREATOR_ERROR_MESSAGES[haystack])
  if (CATALOGUE_ERROR_MESSAGES[haystack]) return map(CATALOGUE_ERROR_MESSAGES[haystack])
  if (THEME_ERROR_MESSAGES[haystack]) return map(THEME_ERROR_MESSAGES[haystack])
  if (COMMERCE_ERROR_MESSAGES[haystack]) return map(COMMERCE_ERROR_MESSAGES[haystack])
  if (PAYMENT_ERROR_MESSAGES[haystack]) return map(PAYMENT_ERROR_MESSAGES[haystack])
  if (FINANCE_ERROR_MESSAGES[haystack]) return map(FINANCE_ERROR_MESSAGES[haystack])
  if (RECONCILIATION_ERROR_MESSAGES[haystack]) return map(RECONCILIATION_ERROR_MESSAGES[haystack])
  if (SETTINGS_ERROR_MESSAGES[haystack]) return map(SETTINGS_ERROR_MESSAGES[haystack])
  if (AUTODM_ERROR_MESSAGES[haystack]) return map(AUTODM_ERROR_MESSAGES[haystack])
  if (CLIP_CAMPAIGN_ERROR_MESSAGES[haystack]) return map(CLIP_CAMPAIGN_ERROR_MESSAGES[haystack])

  const FILTER_MESSAGES = [
    'Invalid status filter.',
    'Invalid role filter.',
    'Invalid payment status filter.',
    'Invalid type filter.',
    'Invalid scope filter.',
    'Invalid slot flag filter.',
    'Invalid kind filter.',
    'Invalid sort.',
  ]
  if (FILTER_MESSAGES.includes(text) || FILTER_MESSAGES.includes(haystack)) {
    return map('Please choose a valid filter.')
  }
  if (text === 'Invalid price range.' || haystack === 'Invalid price range.') {
    return map('The minimum price can’t be higher than the maximum.')
  }

  if (
    /90 days/.test(text) ||
    /90 days/.test(haystack) ||
    /maximum 90 days/.test(text)
  ) {
    return map('A reconciliation sweep can only look back up to 90 days.')
  }

  if (
    text.includes('Invalid date range') ||
    text.includes('365 days') ||
    haystack.toLowerCase().includes('date range') ||
    code === '22023'
  ) {
    return map(DATE_RANGE)
  }
  if (
    code === '42501' ||
    /not_authorized/.test(haystack) ||
    /permission denied/.test(haystack) ||
    /row-level security/.test(haystack)
  ) {
    return map(NOT_AUTHORIZED)
  }
  if (haystack === 'token_secret_missing') {
    return map('The Admin PIN security key isn’t configured. Please contact support.')
  }
  if (haystack === 'invalid_base64url') {
    return map('Your PIN session is invalid — enter your PIN to continue.')
  }
  if (/RATE_LIMIT/.test(haystack) || /rate[ _-]?limit/i.test(haystack)) {
    return map(RATE_LIMITED)
  }
  if (/PGRST\d{3}/.test(haystack) || /PGRST\d{3}/.test(code ?? '')) {
    return map(GENERIC_RPC)
  }
  return map(MUTATION_FAILED)
}