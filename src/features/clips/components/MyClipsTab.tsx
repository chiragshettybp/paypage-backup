import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Megaphone, Video } from 'lucide-react'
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
} from '@heroui/react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { useMyClipParticipations, useMyClips } from '../hooks/useMyClips'
import { CLIP_STATUS_META } from '../lib/clipMeta'
import type { ClipStatus } from '../../../lib/types'
import type { ClipMyCampaignRow } from '../lib/types'
import { ClipSubmissionTable } from './ClipSubmissionTable'
import { ClipSubmitForm } from './ClipSubmitForm'

/**
 * Tab 3 - clip submission and tracking (docs §9).
 *
 * Three states, and the difference between them is the point of the component:
 *
 *  - No participation: the creator has not joined anything, so there is nothing
 *    to submit against. This is the Phase 3 empty state, still honest.
 *  - An active participation: the submit form, then their history.
 *  - Participation stopped: the form is NOT rendered at all. A disabled form
 *    invites "what am I doing wrong", and the server would refuse anyway.
 *
 * Filters sit above the history and are the only state this component owns. The
 * campaign filter is derived from the participations, so it cannot offer a
 * campaign the creator is not in.
 */
export function MyClipsTab() {
  const participationsQuery = useMyClipParticipations()
  const [campaignFilter, setCampaignFilter] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string | null>(null)

  const participations = useMemo<ClipMyCampaignRow[]>(() => (participationsQuery.data ?? []) as ClipMyCampaignRow[], [participationsQuery.data])

  // A filter pointing at a campaign the creator has since left would show a
  // confident "no videos submitted" for a campaign they are not in, so it is
  // dropped rather than trusted.
  const campaignId =
    campaignFilter && participations.some((p: ClipMyCampaignRow) => p.campaign_id === campaignFilter) ? campaignFilter : null

  const clipsQuery = useMyClips({ campaignId, status: statusFilter })

  // With no filter the form targets the creator's first submittable
  // participation, so an unfiltered tab is immediately actionable rather than
  // showing a history list and hiding the form behind a dropdown.
  const submitTarget = useMemo(
    () =>
      participations.find(
        (p: ClipMyCampaignRow) =>
          p.participation_status === 'active' &&
          p.campaign_status === 'published' &&
          p.campaign_id === campaignId,
      ) ??
      (campaignId
        ? null
        : participations.find((p: ClipMyCampaignRow) => p.participation_status === 'active' && p.campaign_status === 'published')),
    [participations, campaignId],
  )

  if (participationsQuery.isLoading) {
    return <EmptyState icon={Video} title="Loading your campaigns" description="One moment." />
  }

  if (participationsQuery.isError) {
    return (
      <EmptyState
        icon={Video}
        title="We couldn't load your campaigns"
        description="Refresh the page to try again."
        action={
          <Button variant="outline" onPress={() => void participationsQuery.refetch()}>
            Try again
          </Button>
        }
      />
    )
  }

  if (participations.length === 0) {
    return (
      <EmptyState
        icon={Video}
        title="No campaigns joined yet"
        description="Join a campaign to get a six-digit code, publish a video with that code in the caption, then submit the link here."
        action={
          <Link
            to="/dashboard?view=clips&tab=browse"
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Megaphone className="mr-2 size-4" aria-hidden="true" />
            Browse campaigns
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      {submitTarget ? <ClipSubmitForm participation={submitTarget} /> : null}

      <section aria-labelledby="my-clips-history-heading" className="space-y-3">
        <h2 id="my-clips-history-heading" className="text-sm font-semibold leading-5 text-foreground">
          Your videos
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FilterSelect
            id="clip-filter-campaign"
            label="Campaign"
            placeholder="All campaigns"
            value={campaignId ?? 'all'}
            onChange={(key) => setCampaignFilter(key === 'all' ? null : key)}
            options={[
              { id: 'all', label: 'All campaigns' },
              ...participations.map((p: ClipMyCampaignRow) => ({ id: p.campaign_id, label: p.title })),
            ]}
          />

          <FilterSelect
            id="clip-filter-status"
            label="Status"
            placeholder="All statuses"
            value={statusFilter ?? 'all'}
            onChange={(key) => setStatusFilter(key === 'all' ? null : key)}
            options={[
              { id: 'all', label: 'All statuses' },
              ...(Object.keys(CLIP_STATUS_META) as ClipStatus[]).map((key) => ({
                id: key,
                label: CLIP_STATUS_META[key].label,
              })),
            ]}
          />
        </div>

        <ClipSubmissionTable
          clips={clipsQuery.data ?? []}
          isLoading={clipsQuery.isLoading}
          isError={clipsQuery.isError}
          onRetry={() => void clipsQuery.refetch()}
          detailHref
        />
      </section>
    </div>
  )
}

/**
 * A labelled HeroUI Select used by both filters. Extracted because the two are
 * identical apart from their options, and two hand-rolled copies of a labelled
 * select inevitably drift on the a11y attributes.
 */
function FilterSelect({
  id,
  label,
  placeholder,
  value,
  onChange,
  options,
}: {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (key: string) => void
  options: { id: string; label: string }[]
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-sm font-medium leading-5 text-foreground">
        {label}
      </Label>
      {/* The placeholder lives on the root, not on SelectValue: react-aria
          renders it from select state, and it is not a SelectValue prop. */}
      <Select
        aria-label={label}
        placeholder={placeholder}
        selectedKey={value}
        onSelectionChange={(key) => onChange(String(key))}
      >
        <SelectTrigger id={id}>
          <SelectValue />
          <SelectIndicator />
        </SelectTrigger>
        <SelectPopover>
          <ListBox>
            {options.map((option) => (
              <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                {option.label}
              </ListBoxItem>
            ))}
          </ListBox>
        </SelectPopover>
      </Select>
    </div>
  )
}
