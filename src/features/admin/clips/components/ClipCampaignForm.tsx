import { useMemo, useState } from 'react'
import { Button, Spinner } from '@heroui/react'
import { FormField } from '../../../../components/ui/FormField'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { Amount } from '../../../../components/ui/Amount'
import { CLIP_LIMITS } from '../../../../lib/constants'
import type { ClipPlatform } from '../../../../lib/types'
import { CLIP_PLATFORM_OPTIONS, clipRateLocked } from '../lib/campaignMeta'
import {
  clipCampaignToFormValues,
  emptyClipCampaignFormValues,
  toClipCampaignInput,
  toClipCampaignPatch,
  validateClipCampaign,
  type ClipCampaignFormValues,
  type ClipFieldErrors,
} from '../lib/campaignValidation'
import { ClipBannerUploader } from './ClipBannerUploader'
import type { AdminClipCampaign, AdminClipCampaignInput } from '../../lib/types'

interface ClipCampaignFormProps {
  /** null = create mode. */
  campaign: AdminClipCampaign | null
  onSubmit: (payload: Partial<AdminClipCampaignInput>) => Promise<void>
  /** Omitted on surfaces where leaving the form is a route, not a dismissal. */
  onCancel?: () => void
  isPending?: boolean
}

const SECTION_CLASS = 'space-y-4'
const HEADING_CLASS = 'text-sm font-semibold leading-5 text-foreground'
const HELP_CLASS = 'text-xs leading-4 text-muted'

/**
 * Create / edit form for a campaign. Both modes share one shape; create sends
 * every field, edit sends only what changed - which is what decides whether the
 * Admin PIN is requested.
 */
export function ClipCampaignForm({ campaign, onSubmit, onCancel, isPending = false }: ClipCampaignFormProps) {
  const [values, setValues] = useState<ClipCampaignFormValues>(() =>
    campaign ? clipCampaignToFormValues(campaign) : emptyClipCampaignFormValues(),
  )
  const [errors, setErrors] = useState<ClipFieldErrors>({})

  const isCreate = campaign === null
  const rateFrozen = campaign ? clipRateLocked(campaign) : false

  const moneyHint = useMemo(() => {
    if (isCreate) return 'A draft commits nothing. These figures only matter once you publish.'
    if (rateFrozen) return 'The rate is frozen because this campaign has already paid out.'
    return 'Changing any of these needs the Admin PIN.'
  }, [isCreate, rateFrozen])

  function set(key: keyof ClipCampaignFormValues, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }))
    // Clear a field's error as soon as the admin edits it; the message is
    // re-derived on the next submit.
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  function togglePlatform(platform: ClipPlatform) {
    setValues((prev) => {
      const has = prev.platforms.includes(platform)
      if (!has && prev.platforms.length >= CLIP_LIMITS.platformMax) return prev
      const next = has
        ? prev.platforms.filter((item) => item !== platform)
        : [...prev.platforms, platform].sort(
            (a, b) => CLIP_LIMITS.platforms.indexOf(a) - CLIP_LIMITS.platforms.indexOf(b),
          )
      return { ...prev, platforms: next }
    })
    setErrors((prev) => {
      if (!prev.platforms) return prev
      const next = { ...prev }
      delete next.platforms
      return next
    })
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const result = validateClipCampaign(values)
    if (!result.valid) {
      setErrors(result.errors)
      const field = document.getElementById(`clip-${result.firstInvalid}`)
      field?.focus()
      return
    }

    setErrors({})
    if (isCreate || !campaign) {
      await onSubmit(toClipCampaignInput(values))
      return
    }

    const patch = toClipCampaignPatch(toClipCampaignInput(clipCampaignToFormValues(campaign)), values)
    // Nothing changed: still hand the patch up so the mutation can report
    // "nothing changed" through the same path the server uses.
    await onSubmit(patch)
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-6" noValidate>
      <ClipBannerUploader
        value={values.banner_url === '' ? null : values.banner_url}
        onChange={(url) => set('banner_url', url ?? '')}
        isDisabled={isPending}
        error={errors.banner_url}
      />

      <div className={SECTION_CLASS}>
        <h3 className={HEADING_CLASS}>Campaign details</h3>
        <FormField
          id="clip-title"
          label="Title"
          required
          value={values.title}
          onChange={(value) => set('title', value)}
          error={errors.title}
          maxLength={CLIP_LIMITS.title}
          description={`${values.title.length}/${CLIP_LIMITS.title}`}
          isDisabled={isPending}
        />
        <TextareaField
          id="clip-description"
          label="Description"
          required
          rows={3}
          value={values.description}
          onChange={(value) => set('description', value)}
          error={errors.description}
          maxLength={CLIP_LIMITS.description}
          description={`${values.description.length}/${CLIP_LIMITS.description}`}
          isDisabled={isPending}
        />
        <TextareaField
          id="clip-instructions"
          label="Creator instructions"
          required
          rows={4}
          value={values.instructions}
          onChange={(value) => set('instructions', value)}
          error={errors.instructions}
          maxLength={CLIP_LIMITS.instructions}
          description={`${values.instructions.length}/${CLIP_LIMITS.instructions}`}
          isDisabled={isPending}
        />
      </div>

      <div className={SECTION_CLASS}>
        <h3 className={HEADING_CLASS}>Where creators find the brief</h3>
        <FormField
          id="clip-drive_url"
          label="Drive link"
          required
          type="url"
          inputMode="url"
          value={values.drive_url}
          onChange={(value) => set('drive_url', value)}
          error={errors.drive_url}
          placeholder="https://drive.google.com/…"
          description="Share the brief as a Google Drive link. PayPage never stores the file itself."
          isDisabled={isPending}
        />
        <fieldset disabled={isPending}>
          <legend className="text-sm font-medium leading-5 text-foreground">
            Platforms
            <span className="text-danger" aria-hidden="true">
              {' '}
              *
            </span>
          </legend>
          <p className={HELP_CLASS}>Pick 1-{CLIP_LIMITS.platformMax}.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {CLIP_PLATFORM_OPTIONS.map((option) => {
              const checked = values.platforms.includes(option.value)
              return (
                <label
                  key={option.value}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground has-[:checked]:border-accent has-[:checked]:bg-accent/10"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePlatform(option.value)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  {option.label}
                </label>
              )
            })}
          </div>
          {errors.platforms ? (
            <p role="alert" className="mt-1.5 text-xs font-medium leading-4 text-danger">
              {errors.platforms}
            </p>
          ) : null}
        </fieldset>
      </div>

      <div className={SECTION_CLASS}>
        <h3 className={HEADING_CLASS}>Money</h3>
        <p className={HELP_CLASS}>{moneyHint}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="clip-budget_total"
            label="Total budget"
            required
            type="number"
            inputMode="decimal"
            value={values.budget_total}
            onChange={(value) => set('budget_total', value)}
            error={errors.budget_total}
            isDisabled={isPending}
            endAdornment={<Amount value={Number(values.budget_total) || 0} tone="muted" className="text-xs" />}
          />
          <FormField
            id="clip-payout_per_1k_views"
            label="Payout per 1,000 views"
            required
            type="number"
            inputMode="decimal"
            value={values.payout_per_1k_views}
            onChange={(value) => set('payout_per_1k_views', value)}
            error={errors.payout_per_1k_views}
            isDisabled={isPending || rateFrozen}
            description={rateFrozen ? 'Frozen once a reward has been paid.' : `Up to ${CLIP_LIMITS.payoutPer1kViewsMax}.`}
          />
          <FormField
            id="clip-min_reward_threshold"
            label="Minimum reward threshold"
            required
            type="number"
            inputMode="decimal"
            value={values.min_reward_threshold}
            onChange={(value) => set('min_reward_threshold', value)}
            error={errors.min_reward_threshold}
            isDisabled={isPending}
            endAdornment={<Amount value={Number(values.min_reward_threshold) || 0} tone="muted" className="text-xs" />}
          />
          <FormField
            id="clip-max_reward_per_submission"
            label="Max reward per submission"
            type="number"
            inputMode="decimal"
            value={values.max_reward_per_submission}
            onChange={(value) => set('max_reward_per_submission', value)}
            error={errors.max_reward_per_submission}
            isDisabled={isPending}
            placeholder="No cap"
            description="Leave blank for no cap."
          />
          <FormField
            id="clip-participant_limit"
            label="Participant limit"
            type="number"
            inputMode="numeric"
            value={values.participant_limit}
            onChange={(value) => set('participant_limit', value)}
            error={errors.participant_limit}
            isDisabled={isPending}
            placeholder="Unlimited"
            description="Leave blank for no limit."
          />
          <FormField
            id="clip-max_clips_per_creator"
            label="Max clips per creator"
            type="number"
            inputMode="numeric"
            value={values.max_clips_per_creator}
            onChange={(value) => set('max_clips_per_creator', value)}
            error={errors.max_clips_per_creator}
            isDisabled={isPending}
            placeholder="Unlimited"
            description="Leave blank for no limit."
          />
        </div>
      </div>

      <div className={SECTION_CLASS}>
        <h3 className={HEADING_CLASS}>Schedule</h3>
        <p className={HELP_CLASS}>
          Dates use your device calendar. The end date is optional - leave it blank to run until you stop the campaign.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="clip-starts_at"
            label="Start date"
            required
            type="date"
            value={values.starts_at}
            onChange={(value) => set('starts_at', value)}
            error={errors.starts_at}
            isDisabled={isPending}
          />
          <FormField
            id="clip-ends_at"
            label="End date"
            type="date"
            value={values.ends_at}
            onChange={(value) => set('ends_at', value)}
            error={errors.ends_at}
            isDisabled={isPending}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-separator pt-4">
        {onCancel ? (
          <Button variant="secondary" onPress={onCancel} isDisabled={isPending}>
            Cancel
          </Button>
        ) : null}
        <Button variant="primary" type="submit" isDisabled={isPending}>
          {isPending ? (
            <>
              <Spinner className="size-4 animate-spin" aria-hidden="true" />
              <span className="sr-only">Saving…</span>
            </>
          ) : isCreate ? (
            'Create draft'
          ) : (
            'Save changes'
          )}
        </Button>
      </div>
    </form>
  )
}
