import { CLIP_LIMITS } from '../../../../lib/constants'
import type { ClipPlatform } from '../../../../lib/types'
import type { AdminClipCampaign, AdminClipCampaignInput } from '../../lib/types'

/**
 * Client-side mirror of the `clip_campaigns` CHECK constraints in
 * `20261001000001_clipping_schema.sql`. The server is the authority - these
 * checks exist so the admin sees the problem next to the field instead of after
 * a round trip. Keep each rule in step with the migration.
 */

export type ClipFieldErrors = Partial<Record<keyof AdminClipCampaignInput, string>>

export interface ClipValidationResult {
  valid: boolean
  errors: ClipFieldErrors
  /** Field order for focusing the first problem. */
  firstInvalid: keyof AdminClipCampaignInput | null
}

/** The form holds strings (native inputs are text-ish), so numbers arrive as
 *  `''`, `'1000'` or a real number. Normalise to number | null. */
function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(String(value).trim())
  return Number.isFinite(n) ? n : null
}

function toInt(value: unknown): number | null {
  const n = toNumber(value)
  if (n === null) return null
  return Number.isInteger(n) ? n : null
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim()
}

function toPlatforms(value: unknown): ClipPlatform[] {
  return Array.isArray(value) ? (value.filter((item) => CLIP_LIMITS.platforms.includes(item as never)) as ClipPlatform[]) : []
}

/** Mirrors the SQL `banner_url` CHECK: an https public-storage URL inside the
 *  `clip-banners` bucket. Banners are uploaded rather than pasted, so the only
 *  accepted shape is the one `uploadPublicFile` returns. */
export function isValidClipBannerUrl(value: unknown): boolean {
  return CLIP_LIMITS.bannerUrlPattern.test(toText(value))
}

export function isValidClipDriveUrl(value: unknown): boolean {
  return CLIP_LIMITS.driveUrlPattern.test(toText(value))
}

/** Validate a whole campaign form. `fieldValues` is deliberately
 *  `Record<string, unknown>`-shaped so a form of raw input values can be checked
 *  before it is cast to `AdminClipCampaignInput`. */
export function validateClipCampaign(fieldValues: Record<string, unknown>): ClipValidationResult {
  const errors: ClipFieldErrors = {}

  const title = toText(fieldValues.title)
  if (title.length < CLIP_LIMITS.titleMin || title.length > CLIP_LIMITS.title) {
    errors.title = `Title must be ${CLIP_LIMITS.titleMin}-${CLIP_LIMITS.title} characters.`
  }

  const description = toText(fieldValues.description)
  if (description.length < 1 || description.length > CLIP_LIMITS.description) {
    errors.description = `Description is required (max ${CLIP_LIMITS.description} characters).`
  }

  const instructions = toText(fieldValues.instructions)
  if (instructions.length < 1 || instructions.length > CLIP_LIMITS.instructions) {
    errors.instructions = `Instructions are required (max ${CLIP_LIMITS.instructions} characters).`
  }

  const driveUrl = toText(fieldValues.drive_url)
  if (!CLIP_LIMITS.driveUrlPattern.test(driveUrl)) {
    errors.drive_url = 'Must be a Google Drive link (https://drive.google.com/…).'
  }

  const bannerRaw = toText(fieldValues.banner_url)
  if (bannerRaw !== '' && !isValidClipBannerUrl(bannerRaw)) {
    errors.banner_url = 'Banner must be uploaded from this app, not pasted as a link.'
  }

  const platforms = toPlatforms(fieldValues.platforms)
  if (platforms.length < 1) {
    errors.platforms = 'Choose at least one platform.'
  } else if (platforms.length > CLIP_LIMITS.platformMax) {
    errors.platforms = `Choose at most ${CLIP_LIMITS.platformMax} platforms.`
  }

  const budgetTotal = toNumber(fieldValues.budget_total)
  if (budgetTotal === null || budgetTotal <= 0) {
    errors.budget_total = 'Total budget must be greater than 0.'
  }

  const payout = toNumber(fieldValues.payout_per_1k_views)
  if (payout === null || payout <= 0 || payout > CLIP_LIMITS.payoutPer1kViewsMax) {
    errors.payout_per_1k_views = `Payout per 1,000 views must be between 0 and ${CLIP_LIMITS.payoutPer1kViewsMax}.`
  }

  const minThreshold = toNumber(fieldValues.min_reward_threshold)
  if (minThreshold === null || minThreshold < 0) {
    errors.min_reward_threshold = 'Minimum reward threshold cannot be negative.'
  } else if (payout !== null && minThreshold > payout) {
    errors.min_reward_threshold = 'Must not exceed the payout per 1,000 views.'
  }

  const maxReward = toNumber(fieldValues.max_reward_per_submission)
  if (maxReward !== null && maxReward <= 0) {
    errors.max_reward_per_submission = 'Maximum reward per submission must be greater than 0.'
  }

  const participantLimit = toInt(fieldValues.participant_limit)
  if (participantLimit !== null && participantLimit <= 0) {
    errors.participant_limit = 'Participant limit must be greater than 0.'
  }

  const maxClips = toInt(fieldValues.max_clips_per_creator)
  if (maxClips !== null && maxClips <= 0) {
    errors.max_clips_per_creator = 'Maximum clips per creator must be greater than 0.'
  }

  const startsAt = toText(fieldValues.starts_at)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsAt)) {
    errors.starts_at = 'Choose a start date.'
  }

  const endsAt = toText(fieldValues.ends_at)
  if (endsAt !== '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endsAt)) {
      errors.ends_at = 'Use a valid date.'
    } else if (startsAt !== '' && endsAt <= startsAt) {
      errors.ends_at = 'End date must be after the start date.'
    }
  }

  const firstInvalid = (Object.keys(errors) as (keyof AdminClipCampaignInput)[])[0] ?? null
  return { valid: firstInvalid === null, errors, firstInvalid }
}

/**
 * The form holds every field as a string, so a stored campaign and a form both
 * normalise through this shape. Keys match `AdminClipCampaignInput`, which keeps
 * validation, diffing and submission on one vocabulary. A type alias rather than
 * an interface so it stays assignable to `Record<string, unknown>` for the
 * validation helpers.
 */
export type ClipCampaignFormValues = {
  title: string
  banner_url: string
  description: string
  instructions: string
  drive_url: string
  platforms: ClipPlatform[]
  budget_total: string
  payout_per_1k_views: string
  min_reward_threshold: string
  max_reward_per_submission: string
  participant_limit: string
  max_clips_per_creator: string
  starts_at: string
  ends_at: string
}

/** Empty form values. `banner_url` and `ends_at` are '' for "not set", which is
 *  what the optional-input contract expects. */
export function emptyClipCampaignFormValues(): ClipCampaignFormValues {
  return {
    title: '',
    banner_url: '',
    description: '',
    instructions: '',
    drive_url: '',
    platforms: [],
    budget_total: '',
    payout_per_1k_views: '',
    min_reward_threshold: '',
    max_reward_per_submission: '',
    participant_limit: '',
    max_clips_per_creator: '',
    starts_at: '',
    ends_at: '',
  }
}

function toDateInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Seed the form from a stored campaign. Dates become `YYYY-MM-DD` because that
 *  is what a native date input speaks; the server stores the timestamptz. */
export function clipCampaignToFormValues(campaign: AdminClipCampaign): ClipCampaignFormValues {
  return {
    title: campaign.title,
    banner_url: campaign.banner_url ?? '',
    description: campaign.description,
    instructions: campaign.instructions,
    drive_url: campaign.drive_url,
    platforms: [...campaign.platforms],
    budget_total: String(campaign.budget_total),
    payout_per_1k_views: String(campaign.payout_per_1k_views),
    min_reward_threshold: String(campaign.min_reward_threshold),
    max_reward_per_submission: campaign.max_reward_per_submission === null ? '' : String(campaign.max_reward_per_submission),
    participant_limit: campaign.participant_limit === null ? '' : String(campaign.participant_limit),
    max_clips_per_creator: campaign.max_clips_per_creator === null ? '' : String(campaign.max_clips_per_creator),
    starts_at: toDateInput(campaign.starts_at),
    ends_at: toDateInput(campaign.ends_at),
  }
}

/** Value-tolerant equality, so `'1000'` from a text input does not read as a
 *  change against the stored `1000`, and `''` matches a stored `null`. */
export function sameClipValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  const aEmpty = a === null || a === undefined || a === ''
  const bEmpty = b === null || b === undefined || b === ''
  if (aEmpty || bEmpty) return aEmpty && bEmpty
  if (typeof a === 'number' || typeof b === 'number') {
    return Number(a) === Number(b)
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index])
  }
  return false
}

/**
 * The keys the admin actually changed. Sending only these matters beyond
 * tidiness: the server asks for a PIN when a patch names a financial term, so
 * re-saving an untouched form must not include one.
 */
export function toClipCampaignPatch(
  before: AdminClipCampaignInput,
  fieldValues: ClipCampaignFormValues | Record<string, unknown>,
): Partial<AdminClipCampaignInput> {
  const after = toClipCampaignInput(fieldValues)
  const patch: Record<string, unknown> = {}

  for (const key of Object.keys(after) as (keyof AdminClipCampaignInput)[]) {
    const previous = before[key]
    const next = after[key]
    if (!sameClipValue(previous, next)) patch[key] = next
  }

  return patch as Partial<AdminClipCampaignInput>
}

/**
 * Coerce raw input values into the shape the RPCs accept. Runs after
 * `validateClipCampaign`, so it can assume the numbers parse; it still returns
 * `null` rather than `NaN` for anything that slipped through.
 */
export function toClipCampaignInput(fieldValues: Record<string, unknown>): AdminClipCampaignInput {
  const bannerRaw = toText(fieldValues.banner_url)
  const endsRaw = toText(fieldValues.ends_at)

  return {
    title: toText(fieldValues.title),
    banner_url: bannerRaw === '' ? null : bannerRaw,
    description: toText(fieldValues.description),
    instructions: toText(fieldValues.instructions),
    drive_url: toText(fieldValues.drive_url),
    platforms: toPlatforms(fieldValues.platforms),
    budget_total: toNumber(fieldValues.budget_total) ?? 0,
    payout_per_1k_views: toNumber(fieldValues.payout_per_1k_views) ?? 0,
    min_reward_threshold: toNumber(fieldValues.min_reward_threshold) ?? 0,
    max_reward_per_submission: toNumber(fieldValues.max_reward_per_submission),
    participant_limit: toInt(fieldValues.participant_limit),
    max_clips_per_creator: toInt(fieldValues.max_clips_per_creator),
    starts_at: toText(fieldValues.starts_at),
    ends_at: endsRaw === '' ? null : endsRaw,
  }
}
