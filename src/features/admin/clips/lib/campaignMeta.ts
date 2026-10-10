import type { StatusTone } from '../../../../components/ui/StatusPill'
import type { ClipCampaignStatus, ClipPlatform } from '../../../../lib/types'
import type { AdminClipCampaign, AdminClipCampaignInput, ClipCampaignFinancialField } from '../../lib/types'
import { sameClipValue } from './campaignValidation'

/**
 * Presentation + policy metadata for the Clipping campaign surfaces. Pure
 * functions only, so both the table and the form can rely on them and the
 * behaviour is testable without React.
 */

export interface ClipStatusMeta {
  label: string
  tone: StatusTone
}

/** `published` reads as "Live" in the UI; the enum value stays `published`. */
export const CLIP_STATUS_META: Record<ClipCampaignStatus, ClipStatusMeta> = {
  draft: { label: 'Draft', tone: 'slate' },
  published: { label: 'Live', tone: 'green' },
  paused: { label: 'Paused', tone: 'amber' },
  closed: { label: 'Closed', tone: 'blue' },
}

export function clipStatusMeta(status: ClipCampaignStatus): ClipStatusMeta {
  return CLIP_STATUS_META[status] ?? CLIP_STATUS_META.draft
}

/** FilterBar options. The empty value means "All statuses" and is dropped
 *  from the URL, matching every other admin list. */
export const CLIP_STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'All statuses' },
  ...(['draft', 'published', 'paused', 'closed'] satisfies ClipCampaignStatus[]).map((status) => ({
    value: status,
    label: CLIP_STATUS_META[status].label,
  })),
]

/** Stored as the short slug; shown with the surface name so the creator-facing
 *  wording and the stored value never drift apart. */
export const CLIP_PLATFORM_LABELS: Record<ClipPlatform, string> = {
  instagram: 'Instagram Reels',
  youtube: 'YouTube Shorts',
  tiktok: 'TikTok',
}

export function clipPlatformLabel(platform: ClipPlatform): string {
  return CLIP_PLATFORM_LABELS[platform] ?? platform
}

export const CLIP_PLATFORM_OPTIONS: readonly { value: ClipPlatform; label: string }[] = [
  { value: 'instagram', label: CLIP_PLATFORM_LABELS.instagram },
  { value: 'youtube', label: CLIP_PLATFORM_LABELS.youtube },
  { value: 'tiktok', label: CLIP_PLATFORM_LABELS.tiktok },
]

/** Short "3 platforms" / "Instagram Reels + TikTok" summary for the table. */
export function clipPlatformSummary(platforms: readonly ClipPlatform[] | null | undefined, max = 2): string {
  const list = (platforms ?? []).map(clipPlatformLabel)
  if (list.length === 0) return 'None selected'
  if (list.length <= max) return list.join(' + ')
  return `${list.slice(0, max).join(' + ')} +${list.length - max}`
}

/**
 * The six platform-money terms. Naming any of these in an update patch requires
 * a PIN token; the server enforces exactly this list and refuses with
 * `pin_required` otherwise, so this copy is the client-side mirror that decides
 * whether the PIN modal opens at all.
 */
export const CLIP_CAMPAIGN_FINANCIAL_FIELDS: readonly ClipCampaignFinancialField[] = [
  'budget_total',
  'payout_per_1k_views',
  'min_reward_threshold',
  'max_reward_per_submission',
  'participant_limit',
  'max_clips_per_creator',
]

/** The human name of each financial field, used in the confirm dialog copy. */
export const CLIP_FINANCIAL_FIELD_LABELS: Record<ClipCampaignFinancialField, string> = {
  budget_total: 'Total budget',
  payout_per_1k_views: 'Payout per 1,000 views',
  min_reward_threshold: 'Minimum reward threshold',
  max_reward_per_submission: 'Maximum reward per submission',
  participant_limit: 'Participant limit',
  max_clips_per_creator: 'Maximum clips per creator',
}

/**
 * True when a patch touches money. Keys absent from the patch never count, even
 * if the form holds the same value - the caller sends only what changed, so
 * "present" means "the admin intended to set this".
 */
export function patchNeedsPin(patch: Partial<AdminClipCampaignInput> | Record<string, unknown>): boolean {
  return CLIP_CAMPAIGN_FINANCIAL_FIELDS.some((field) => Object.hasOwn(patch, field))
}

/** Which financial terms a form submission is actually changing. Compares by
 *  value so re-saving the form untouched does not open the PIN modal. */
export function changedFinancialFields(
  before: AdminClipCampaignInput,
  after: AdminClipCampaignInput,
): ClipCampaignFinancialField[] {
  return CLIP_CAMPAIGN_FINANCIAL_FIELDS.filter((field) => !sameClipValue(before[field], after[field]))
}

/** Budget figures as a 0-100 percentage for the table's bar. Returns 0 for an
 *  unset budget so the bar never renders a divide-by-zero. */
export function clipBudgetShare(committed: number | null | undefined, total: number | null | undefined): number {
  const c = Number(committed ?? 0)
  const t = Number(total ?? 0)
  if (!Number.isFinite(c) || !Number.isFinite(t) || t <= 0) return 0
  return Math.min(100, Math.max(0, (c / t) * 100))
}

/**
 * Amount still available to commit. Never negative - the admin sees 0 rather
 * than an overspent figure, since an overspend can only appear once Phase 7
 * starts paying creators out.
 */
export function clipBudgetRemaining(committed: number | null | undefined, total: number | null | undefined): number {
  const t = Number(total ?? 0)
  const c = Number(committed ?? 0)
  if (!Number.isFinite(t) || !Number.isFinite(c)) return 0
  return Math.max(0, t - c)
}

/** `rate_locked_at` means the rate may no longer be raised once payments start. */
export function clipRateLocked(campaign: Pick<AdminClipCampaign, 'rate_locked_at'>): boolean {
  return Boolean(campaign.rate_locked_at)
}

/** Publishing needs a complete campaign; an incomplete draft can only be saved.
 *  Returns the missing pieces so the button can explain itself instead of
 *  refusing silently. */
export interface PublishReadiness {
  ready: boolean
  missing: string[]
}

/** The minimum a draft needs before it can go live. Mirrors the DB CHECK
 *  constraints on `clip_campaigns` plus the Phase 2 required-field rules. */
export function clipPublishReadiness(
  campaign: Partial<Record<keyof AdminClipCampaignInput, unknown>>,
): PublishReadiness {
  const missing: string[] = []
  const TEXT_LABELS: Record<'title' | 'description' | 'instructions' | 'drive_url', string> = {
    title: 'a title',
    description: 'a description',
    instructions: 'instructions for creators',
    drive_url: 'the Drive brief link',
  }
  const text = (key: 'title' | 'description' | 'instructions' | 'drive_url') => {
    if (String(campaign[key] ?? '').trim() === '') missing.push(TEXT_LABELS[key])
  }
  const positive = (key: 'budget_total' | 'payout_per_1k_views') => {
    const value = Number(campaign[key] ?? 0)
    if (!Number.isFinite(value) || value <= 0) missing.push(CLIP_FINANCIAL_FIELD_LABELS[key])
  }

  text('title')
  text('description')
  text('instructions')
  text('drive_url')
  positive('budget_total')
  positive('payout_per_1k_views')

  const platforms = campaign.platforms
  if (!Array.isArray(platforms) || platforms.length === 0) missing.push('at least one platform')

  return { ready: missing.length === 0, missing }
}

/** One-line schedule summary for the table: a closed range, an open-ended
 *  range, or nothing yet. */
export function clipScheduleLabel(
  campaign: Pick<AdminClipCampaign, 'starts_at' | 'ends_at'>,
  format: (iso: string) => string,
): string {
  const start = campaign.starts_at ? format(campaign.starts_at) : null
  if (!start) return 'No start date'
  return campaign.ends_at ? `${start} → ${format(campaign.ends_at)}` : `${start} → open-ended`
}
