import { useId, useMemo, useState } from 'react'
import {
  Button,
  Label,
  ListBox,
  ListBoxItem,
  Select,
  SelectIndicator,
  SelectPopover,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@heroui/react'
import { ChevronRight, Send } from 'lucide-react'
import { FormField } from '../../../components/ui/FormField'
import { useSubmitClip } from '../hooks/useMyClips'
import { CLIP_CODE_OBLIGATION_COPY, clipPlatformLabel } from '../lib/clipMeta'
import { clipSubmitErrorCode } from '../lib/errors'
import {
  checkClipUrl,
  CLIP_URL_HINTS,
  CLIP_URL_MAX_LENGTH,
  CLIP_URL_REJECTION_COPY,
  isValidClipUrl,
} from '../lib/platformRules'
import type { ClipMyCampaignRow } from '../lib/types'
import type { ClipPlatform } from '../../../lib/types'

/**
 * Submit form (docs §9). Submits a published video against a PARTICIPATION, never
 * against a campaign id the client picks - the server derives campaign and
 * creator from the participation row, so this component cannot target a campaign
 * the creator did not join even if it were tampered with.
 *
 * The platform select lists only the chosen campaign's target platforms, and the
 * others are ABSENT rather than disabled: a greyed-out Instagram Reels option
 * next to a TikTok-only campaign reads as "we will accept it, just not right
 * now", which is exactly the confusion docs §9 asks us to avoid.
 */
export function ClipSubmitForm({ participation }: { participation: ClipMyCampaignRow }) {
  const [platform, setPlatform] = useState<string>('')
  const [url, setUrl] = useState('')
  const [touched, setTouched] = useState(false)
  const submit = useSubmitClip()

  const platformOptions = useMemo(
    () => participation.platforms.map((p) => ({ id: p as ClipPlatform, label: clipPlatformLabel(p) })),
    [participation.platforms],
  )

  // Switching campaigns must not leave a platform selected that the new campaign
  // does not accept, so the effective list is intersected with what is allowed.
  const allowed = platformOptions.filter((o) => participation.platforms.includes(o.id))
  const selected = allowed.find((o) => o.id === platform) ?? null

  const urlCheck = checkClipUrl(selected?.id, url)
  const urlError = touched && url.trim() !== '' && !urlCheck.ok ? CLIP_URL_REJECTION_COPY[urlCheck.reason] : null
  const platformMissing = touched && !selected

  const cap = participation.max_clips_per_creator
  const canSubmit =
    Boolean(selected) &&
    isValidClipUrl(selected?.id, url) &&
    participation.participation_status === 'active' &&
    participation.campaign_status === 'published' &&
    !submit.isPending

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (!selected || !urlCheck.ok) return

    // Guard against a double-click reaching the RPC twice. The server would
    // answer the second call with duplicate_clip, which is correct but reads to a
    // creator like a failure, so the second press is simply ignored.
    if (submit.isPending) return

    try {
      await submit.mutateAsync({ participationId: participation.participation_id, platform: selected.id, url })
      setUrl('')
      setTouched(false)
    } catch {
      // The hook already toasted the server's sentence. The link stays in the
      // field so the creator can correct one character rather than retype it.
    }
  }

  const errorCode = submit.isError ? clipSubmitErrorCode(submit.error) : null
  const urlServerError = errorCode === 'invalid_url' ? submit.error?.message ?? null : null
  const platformServerError = errorCode === 'invalid_platform' || errorCode === 'platform_not_in_campaign'
    ? submit.error?.message ?? null
    : null

  const selectId = useId()
  const urlId = useId()

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={`${selectId}-heading`}
      className="rounded-2xl border border-border bg-surface p-4 sm:p-5"
    >
      <h3 id={`${selectId}-heading`} className="text-base font-semibold leading-6 text-foreground">
        Submit a video for {participation.title}
      </h3>
      <p className="mt-1 text-sm leading-5 text-muted">
        Your code <span className="font-semibold text-foreground">{participation.clip_code}</span> must be visible in
        the caption or description before you submit.
      </p>

      <div className="mt-4 space-y-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={selectId} className="text-sm font-medium leading-5 text-foreground">
            Platform
          </Label>
          <Select
            aria-label="Platform"
            placeholder="Choose a platform"
            selectedKey={selected?.id ?? null}
            onSelectionChange={(key) => {
              setPlatform(String(key ?? ''))
              setTouched(true)
            }}
            isDisabled={submit.isPending}
          >
            <SelectTrigger id={selectId}>
              <SelectValue />
              <SelectIndicator />
            </SelectTrigger>
            <SelectPopover>
              <ListBox>
                {allowed.map((option) => (
                  <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                    {option.label}
                  </ListBoxItem>
                ))}
              </ListBox>
            </SelectPopover>
          </Select>
          {platformMissing ? (
            <p role="alert" className="text-xs font-medium leading-4 text-danger">
              Choose a platform to continue.
            </p>
          ) : null}
          {platformServerError ? (
            <p role="alert" className="text-xs font-medium leading-4 text-danger">
              {platformServerError}
            </p>
          ) : null}
        </div>

        <FormField
          id={urlId}
          label="Video link"
          type="url"
          inputMode="url"
          required
          value={url}
          onChange={setUrl}
          onBlur={() => setTouched(true)}
          maxLength={CLIP_URL_MAX_LENGTH}
          isDisabled={submit.isPending}
          placeholder={selected ? CLIP_URL_HINTS[selected.id] : 'Paste the link to your published video'}
          description={
            selected ? CLIP_URL_HINTS[selected.id] : 'Choose a platform first and we will show the exact link format.'
          }
          error={urlServerError ?? urlError}
        />

        <p className="text-xs leading-4 text-muted">{CLIP_CODE_OBLIGATION_COPY}</p>

        {/* isDisabled (not isPending) is what HeroUI's Button exposes, and
            canSubmit already goes false while in flight - which is the
            double-submit lock. The Spinner is the progress signal. */}
        <Button
          type="submit"
          isDisabled={!canSubmit}
          className="min-h-11 w-full sm:w-auto"
        >
          {submit.isPending ? (
            <>
              <Spinner size="sm" aria-hidden="true" />
              Submitting…
            </>
          ) : (
            <>
              <Send className="size-4" aria-hidden="true" />
              Submit for review
              <ChevronRight className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>

        {cap != null ? (
          <p className="text-xs leading-4 text-muted">
            This campaign allows {cap} clip{cap === 1 ? '' : 's'} per creator.
          </p>
        ) : null}
      </div>
    </form>
  )
}
