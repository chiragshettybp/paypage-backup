import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { safeHref } from '../../../../lib/safeUrl'
import { ArrowLeft, Inbox, VideoOff } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { Card } from '../../../../components/ui/Card'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { ClipCodeBadge } from '../../../clips/components/ClipCodeBadge'
import { useAuth } from '../../../../hooks/useAuth'
import { formatDate, formatDateTime } from '../../../../lib/format'
import { Amount } from '../../../../components/ui/Amount'
import { clipPlatformLabel, clipPlatformSummary, clipScheduleLabel } from '../lib/campaignMeta'
import { clipStatusMeta } from '../../../clips/lib/clipMeta'
import { UUID_RE, clipCampaignPageHref } from '../lib/clipsUrlState'
import { useAdminClip } from '../hooks/useAdminClipQueue'
import { useAdminClipCampaign } from '../hooks/useAdminClipCampaigns'
import { SlidingTabs } from '../../../../components/ui/SlidingTabs'
import { ClipReviewBody } from '../components/ClipReviewBody'

type SubmissionTab = 'review' | 'trail'

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-foreground">{value}</dd>
    </div>
  )
}

/**
 * The full-page admin submission: the main operational page for clipping.
 *
 * The workspace itself is `ClipReviewBody` - one component owns every claim,
 * decision, view correction and history row in the product - so this page adds
 * the shell: where the clip sits (campaign, creator, codes), the campaign
 * brief the decision is judged against (description, rate, dates, platforms,
 * resource link, instructions), and a back link to the campaign it belongs to.
 */
export function ClipSubmissionDetailPage() {
  const params = useParams<{ id: string }>()
  const rawId = (params.id ?? '').trim().toLowerCase()
  const validId = UUID_RE.test(rawId)

  const detail = useAdminClip(validId ? rawId : null)
  const clip = detail.data?.clip ?? null
  const reviews = detail.data?.reviews ?? []
  // The campaign brief the submission is judged against. A separate read on
  // purpose: get_clip projects only what the workspace needs, and the full
  // campaign (description, dates, resource, instructions) lives here without
  // widening the review payload.
  const brief = useAdminClipCampaign(clip?.campaign_id ?? '')
  const briefCampaign = brief.data?.campaign ?? null

  const { user } = useAuth()
  const [tab, setTab] = useState<SubmissionTab>('review')

  if (!validId) {
    return (
      <div className="space-y-6">
        <BackLink to="/admin?view=clips" label="Back to clipping campaigns" />
        <EmptyState
          icon={Inbox}
          title="That submission link isn't valid"
          description="The address doesn't contain a clip id. Head back to the campaign and open one from there."
        />
      </div>
    )
  }

  if (detail.isLoading) {
    return (
      <div className="space-y-6">
        <BackLink to="/admin?view=clips" label="Back to clipping campaigns" />
        <ListSkeleton rows={5} />
      </div>
    )
  }

  if (detail.isError) {
    return (
      <div className="space-y-6">
        <BackLink to="/admin?view=clips" label="Back to clipping campaigns" />
        <ErrorState
          title="We couldn't load this clip"
          description={detail.error?.message ?? 'Something went wrong while fetching the clip.'}
          isRetrying={detail.isFetching}
          onRetry={() => void detail.refetch()}
        />
      </div>
    )
  }

  // A clip that is gone, or belongs to another admin's scope, arrives as null:
  // an empty state rather than an error, because there is nothing to fix.
  if (!clip) {
    return (
      <div className="space-y-6">
        <BackLink to="/admin?view=clips" label="Back to clipping campaigns" />
        <EmptyState
          icon={VideoOff}
          title="This clip is no longer available"
          description="It may have been removed since the campaign was loaded."
          action={
            <Link
              to="/admin?view=clips"
              className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Back to clipping campaigns
            </Link>
          }
        />
      </div>
    )
  }

  const statusMeta = clipStatusMeta(clip.status)
  const codeRotated = clip.code_rotated_at != null && clip.current_clip_code !== clip.clip_code_snapshot

  return (
    <div className="space-y-6">
      <BackLink to={clipCampaignPageHref(clip.campaign_id)} label={`Back to ${clip.campaign_title}`} />

      <div className="space-y-2">
        <PageHeader
          title={clip.campaign_title}
          description={
            clip.creator_username
              ? `Submission from @${clip.creator_username} on ${clipPlatformLabel(clip.platform)}`
              : `Submission on ${clipPlatformLabel(clip.platform)}`
          }
          actions={<StatusPill tone={statusMeta.tone} label={statusMeta.label} size="md" />}
        />
        <PageMetaBar
          sources={[{ label: 'Live clip data', kind: 'authoritative' }]}
          updatedAt={clip.updated_at}
        />
      </div>

      <Card padding="lg">
        <dl className="grid gap-x-6 gap-y-3 text-sm leading-5 sm:grid-cols-2 lg:grid-cols-3">
          <InfoRow
            label="Campaign"
            value={
              <Link
                to={clipCampaignPageHref(clip.campaign_id)}
                className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {clip.campaign_title}
              </Link>
            }
          />
          <InfoRow
            label="Creator"
            value={
              <Link
                to={`/admin/creators/${clip.creator_id}`}
                className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {clip.creator_username ? `@${clip.creator_username}` : (clip.creator_name ?? 'Unknown')}
              </Link>
            }
          />
          <InfoRow label="Submitted" value={formatDateTime(clip.submitted_at)} />
          <InfoRow label="Code at submission" value={<ClipCodeBadge code={clip.clip_code_snapshot} />} />
          <InfoRow
            label="Creator's current code"
            value={
              <span className="inline-flex items-center gap-2">
                <ClipCodeBadge code={clip.current_clip_code} />
                {codeRotated ? <span className="text-xs font-normal text-amber">rotated</span> : null}
              </span>
            }
          />
          <InfoRow
            label="Reviewer"
            value={
              clip.reviewer_id
                ? clip.reviewer_username
                  ? `@${clip.reviewer_username}`
                  : (clip.reviewer_name ?? 'Another admin')
                : 'Unclaimed'
            }
          />
        </dl>
      </Card>

      {brief.isLoading || briefCampaign ? (
        <Card padding="lg">
          <div className="space-y-3">
            <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">
              Campaign brief
            </h2>
            {briefCampaign ? (
              <>
                <p className="text-sm leading-5 text-muted">{briefCampaign.description}</p>
                <dl className="grid gap-x-6 gap-y-3 text-sm leading-5 sm:grid-cols-2 lg:grid-cols-3">
                  <InfoRow
                    label="Reward rate"
                    value={
                      <span>
                        <Amount value={briefCampaign.payout_per_1k_views} />{' '}
                        <span className="text-xs font-normal text-muted">per 1K views</span>
                      </span>
                    }
                  />
                  <InfoRow
                    label="Schedule"
                    value={clipScheduleLabel(briefCampaign, formatDate)}
                  />
                  <InfoRow label="Platforms" value={clipPlatformSummary(briefCampaign.platforms)} />
                  <InfoRow
                    label="Resource"
                    value={
                      <a
                        href={safeHref(briefCampaign.drive_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        Open Drive folder
                      </a>
                    }
                  />
                </dl>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold leading-5 text-foreground">
                    Creator instructions
                  </h3>
                  <p className="whitespace-pre-wrap text-sm leading-5 text-foreground">
                    {briefCampaign.instructions}
                  </p>
                </div>
              </>
            ) : (
              <div className="space-y-2" aria-busy="true" aria-label="Loading campaign brief">
                <div className="h-4 w-full animate-pulse rounded bg-surface-secondary" />
                <div className="h-4 w-2/3 animate-pulse rounded bg-surface-secondary" />
              </div>
            )}
          </div>
        </Card>
      ) : null}

      <Card padding="lg">
        <SlidingTabs
          items={[
            { key: 'review', label: 'Review' },
            { key: 'trail', label: `History (${reviews.length})` },
          ]}
          selectedKey={tab}
          onSelectionChange={(key) => setTab(key as SubmissionTab)}
          aria-label="Submission views"
        />
        <div className="space-y-6 pt-6" role="tabpanel" aria-label={tab === 'review' ? 'Review' : 'History'}>
          <ClipReviewBody
            clip={clip}
            reviews={reviews}
            tab={tab}
            currentAdminId={user?.id ?? null}
          />
        </div>
      </Card>
    </div>
  )
}

function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {label}
    </Link>
  )
}
