import { useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, Calendar, ExternalLink, FileText, Lock, PauseCircle, Users, Video } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { StatusPill } from '../../../components/ui/StatusPill'
import { formatDate, formatDateTime } from '../../../lib/format'
import { safeHref } from '../../../lib/safeUrl'
import { useBrowseClipCampaigns, useClippedSummary } from '../hooks/useBrowseClipCampaigns'
import { useMyClipParticipations, useMyClips } from '../hooks/useMyClips'
import { clipParticipationMoney } from '../lib/clippedSummary'
import {
  CLIP_CODE_OBLIGATION_COPY,
  CLIP_JOIN_REASON_META,
  clipJoinReasonLabel,
  clipPlatformLabel,
  clipPlatformSummary,
} from '../lib/clipMeta'
import { CLIP_URL_HINTS } from '../lib/platformRules'
import type { ClipCampaignBrowseRow, ClipMyCampaignRow } from '../lib/types'
import type { ClipPlatform } from '../../../lib/types'
import { placeholderGradient } from '../lib/placeholderGradient'
import { ClipBudgetBar } from './ClipBudgetBar'
import { ClipCodeBadge } from './ClipCodeBadge'
import { ClipStatusPill } from './ClipStatusPill'
import { ClipStopDialog } from './ClipStopDialog'
import { ClipSubmitForm } from './ClipSubmitForm'
import { ClipSubmissionTable } from './ClipSubmissionTable'

interface ClipCampaignDetailViewProps {
  campaignId: string
  /** Closes the detail screen, returning to the tab the creator came from. */
  onBack: () => void
  /** Hands the browse row to the page-level join confirm dialog. */
  onJoin: (campaign: ClipCampaignBrowseRow) => void
  /** Id of the campaign whose join is in flight, so only that button pends. */
  joiningId: string | null
}

/**
 * The campaign detail screen (docs §9) at /dashboard?view=clips&campaign=<uuid>.
 *
 * Data split matches how the list already reads: the participation row is the
 * primary source (it carries the brief and resources link even while a campaign
 * is paused and therefore absent from the browse projection), and the browse row
 * covers the not-yet-joined case. When neither list carries the id — a bad
 * link, or a campaign that no longer exists — the screen says so instead of
 * rendering an empty shell.
 *
 * Nothing here computes money or eligibility: pricing and budget come from the
 * RPC projections, earned/locked/unlocked come from creator_clipped_summary,
 * and the Join CTA is driven by the browse row's can_join + reason_unavailable,
 * exactly as the card is. The confirm dialog and its mutation live on the page,
 * so a join started from this screen and one started from a card are one flow.
 */
export function ClipCampaignDetailView({
  campaignId,
  onBack,
  onJoin,
  joiningId,
}: ClipCampaignDetailViewProps) {
  const participations = useMyClipParticipations()
  const browse = useBrowseClipCampaigns()

  const participation =
    participations.data?.find(
      (row: ClipMyCampaignRow) => row.campaign_id === campaignId,
    ) ?? null
  const browseRow =
    browse.data?.find((row: ClipCampaignBrowseRow) => row.id === campaignId) ?? null

  if (participations.isLoading || (!participation && browse.isLoading)) {
    return (
      <div className="space-y-4">
        <BackBar onBack={onBack} />
        <ListSkeleton rows={3} />
      </div>
    )
  }

  // The participation list decides whether the creator has already joined, so
  // its failure is not something the browse list can stand in for: rendering a
  // Join button for a campaign they are already in would be wrong.
  if (participations.isError) {
    return (
      <div className="space-y-4">
        <BackBar onBack={onBack} />
        <ErrorState
          title="We couldn't load this campaign"
          description="We couldn't reach your campaigns. Check your connection and try again."
          isRetrying={participations.isFetching}
          onRetry={() => void participations.refetch()}
        />
      </div>
    )
  }

  if (participation) {
    return <JoinedCampaignDetail participation={participation} onBack={onBack} />
  }

  if (browse.isError) {
    return (
      <div className="space-y-4">
        <BackBar onBack={onBack} />
        <ErrorState
          title="We couldn't load this campaign"
          description="We couldn't reach the campaign. Check your connection and try again."
          isRetrying={browse.isFetching}
          onRetry={() => void browse.refetch()}
        />
      </div>
    )
  }

  if (browseRow) {
    return (
      <BrowseCampaignDetail
        campaign={browseRow}
        onBack={onBack}
        onJoin={onJoin}
        isJoining={joiningId === campaignId}
      />
    )
  }

  return (
    <div className="space-y-4">
      <BackBar onBack={onBack} />
      <EmptyState
        icon={Video}
        title="This campaign isn't available"
        description="It may have been closed or removed, or the link is out of date."
      />
    </div>
  )
}

/** Back to the list as it was: same tab, same filters (URL state is untouched). */
function BackBar({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to clips
    </button>
  )
}

/** Banner + title + status pill + platform/schedule line, for both arms. */
function DetailHeader({
  id,
  title,
  bannerUrl,
  platforms,
  startsAt,
  endsAt,
  children,
}: {
  id: string
  title: string
  bannerUrl: string | null
  platforms: ClipPlatform[]
  startsAt: string
  endsAt: string | null
  children?: ReactNode
}) {
  return (
    <header className="space-y-4">
      <div
        className={`relative aspect-video w-full overflow-hidden rounded-xl sm:aspect-[21/9] ${placeholderGradient(id)}`}
      >
        {bannerUrl ? (
          <img src={bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Video className="size-10 text-muted/50" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <h1 id="campaign-detail-title" className="text-2xl font-semibold leading-7 text-foreground">
          {title}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-xs leading-4 text-muted">
          {children}
          <span>{clipPlatformSummary(platforms)}</span>
          <span className="flex items-center gap-1">
            <Calendar className="size-3" aria-hidden="true" />
            Starts {formatDate(startsAt)} ·{' '}
            {endsAt ? `ends ${formatDate(endsAt)}` : 'no end date'}
          </span>
        </div>
      </div>
    </header>
  )
}

function Section({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="space-y-3 border-t border-separator pt-4">
      <h2 id={id} className="text-sm font-semibold leading-5 text-foreground">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** Pricing terms straight from the RPC projection — never a client calculation. */
function PricingBlocks({
  rate,
  minThreshold,
  maxReward,
  budgetTotal,
  budgetCommitted,
}: {
  rate: number
  minThreshold: number
  maxReward: number | null
  budgetTotal: number
  budgetCommitted: number
}) {
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <dt className="text-xs leading-4 text-muted">Pays per 1,000 verified views</dt>
          <dd className="text-sm font-semibold leading-5 text-foreground">
            <Amount value={rate} />
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-xs leading-4 text-muted">Minimum reward threshold</dt>
          <dd className="text-sm leading-5 text-foreground">
            <Amount value={minThreshold} tone="muted" />
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-xs leading-4 text-muted">Maximum per clip</dt>
          <dd className="text-sm leading-5 text-foreground">
            {maxReward != null ? <Amount value={maxReward} /> : <span className="text-muted">No cap</span>}
          </dd>
        </div>
      </dl>
      <ClipBudgetBar committed={budgetCommitted} total={budgetTotal} />
      <p className="text-xs leading-4 text-muted">
        Rewards are previews until an admin verifies the views and approves your clip; the approved
        amount is credited at this campaign&apos;s rate.
      </p>
    </div>
  )
}

/** Brief paragraphs + the Drive link a joined creator needs to make the video. */
function BriefBlocks({ instructions, driveUrl }: { instructions: string; driveUrl: string }) {
  return (
    <div className="space-y-3">
      {instructions ? (
        <p className="whitespace-pre-line text-sm leading-5 text-muted">{instructions}</p>
      ) : (
        <p className="text-sm leading-5 text-muted">No extra brief for this campaign.</p>
      )}
      {driveUrl ? (
        <a
          href={safeHref(driveUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm leading-5 text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <FileText className="size-4 shrink-0" aria-hidden="true" />
          Open the campaign resources
          <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  )
}

function RequirementsList({
  maxClips,
  participantLimit,
  participantCount,
  endsAt,
  platforms,
}: {
  maxClips: number | null
  participantLimit: number | null
  participantCount?: number
  endsAt: string | null
  platforms: ClipPlatform[]
}) {
  return (
    <ul className="space-y-1.5 text-sm leading-5 text-muted">
      <li>
        {maxClips == null
          ? 'No limit on clips per creator.'
          : `Up to ${maxClips} ${maxClips === 1 ? 'clip' : 'clips'} per creator.`}
      </li>
      <li className="flex items-center gap-1.5">
        <Users className="size-3.5 shrink-0" aria-hidden="true" />
        {participantCount != null
          ? `${participantCount}${participantLimit ? ` of ${participantLimit}` : ''} creators have joined.`
          : participantLimit
            ? `Up to ${participantLimit} creators.`
            : 'No participant limit.'}
      </li>
      <li>Accepted platforms: {platforms.map(clipPlatformLabel).join(', ')}.</li>
      <li>
        {endsAt
          ? `Submissions accepted until ${formatDate(endsAt)}.`
          : 'No end date — submissions stay open.'}
      </li>
    </ul>
  )
}

/** Conditions & rules: only copy the codebase already fixes (docs §11/§16). */
function ConditionsBlocks({ platforms }: { platforms: ClipPlatform[] }) {
  return (
    <div className="space-y-3 text-sm leading-5 text-muted">
      <p className="rounded-lg border border-border bg-surface-secondary p-3">
        {CLIP_CODE_OBLIGATION_COPY}
      </p>
      <ul className="space-y-1.5">
        {platforms.map((platform) => (
          <li key={platform}>
            <span className="font-medium text-foreground">{clipPlatformLabel(platform)}:</span>{' '}
            {CLIP_URL_HINTS[platform]}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Joined arm: brief, own money, code, submit form, submissions, stop. */
function JoinedCampaignDetail({
  participation,
  onBack,
}: {
  participation: ClipMyCampaignRow
  onBack: () => void
}) {
  const summary = useClippedSummary()
  const clipsQuery = useMyClips({ campaignId: participation.campaign_id })
  const [stopping, setStopping] = useState(false)

  const money = clipParticipationMoney(summary.data, participation.participation_id)
  const canStop =
    participation.participation_status === 'active' &&
    participation.campaign_status !== 'closed'
  const canSubmit =
    participation.participation_status === 'active' &&
    participation.campaign_status === 'published'

  return (
    <div className="space-y-6">
      <BackBar onBack={onBack} />

      <article
        aria-labelledby="campaign-detail-title"
        className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6"
      >
        <DetailHeader
          id={participation.campaign_id}
          title={participation.title}
          bannerUrl={participation.banner_url}
          platforms={participation.platforms}
          startsAt={participation.starts_at}
          endsAt={participation.ends_at}
        >
          <ClipStatusPill
            status={participation.participation_status}
            campaignStatus={participation.campaign_status}
          />
        </DetailHeader>

        <p className="text-sm leading-5 text-muted">{participation.description}</p>

        <Section id="campaign-detail-pricing" title="Earnings and pricing">
          <PricingBlocks
            rate={participation.payout_per_1k_views}
            minThreshold={participation.min_reward_threshold}
            maxReward={participation.max_reward_per_submission}
            budgetTotal={participation.budget_total}
            budgetCommitted={participation.budget_committed}
          />
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <dt className="text-xs leading-4 text-muted">Earned in this campaign</dt>
              <dd className="text-sm leading-5 text-foreground">
                <Amount value={money.earned} />
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs leading-4 text-muted">Locked until approval</dt>
              <dd className="flex items-center gap-1 text-sm leading-5 text-foreground">
                <Lock className="size-3 text-muted" aria-hidden="true" />
                <Amount value={money.locked} tone="muted" />
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs leading-4 text-muted">Available to withdraw</dt>
              <dd className="text-sm leading-5 text-foreground">
                <Amount value={money.unlocked} tone={money.unlocked > 0 ? 'positive' : 'muted'} />
              </dd>
            </div>
          </dl>
        </Section>

        <Section id="campaign-detail-brief" title="Campaign brief and resources">
          <BriefBlocks
            instructions={participation.instructions}
            driveUrl={participation.drive_url}
          />
        </Section>

        <Section id="campaign-detail-requirements" title="Requirements">
          <RequirementsList
            maxClips={participation.max_clips_per_creator}
            participantLimit={participation.participant_limit}
            endsAt={participation.ends_at}
            platforms={participation.platforms}
          />
        </Section>

        <Section id="campaign-detail-conditions" title="Conditions and rules">
          <ConditionsBlocks platforms={participation.platforms} />
        </Section>

        <Section id="campaign-detail-code" title="Your verification code">
          <div className="flex flex-wrap items-center gap-3">
            <ClipCodeBadge code={participation.clip_code} size="lg" />
            <div className="text-xs leading-4 text-muted">
              <p>Issued {formatDateTime(participation.joined_at)}</p>
              {participation.code_rotated_at ? (
                <p>Code rotated {formatDate(participation.code_rotated_at)}</p>
              ) : null}
              {participation.stopped_at ? (
                <p>Stopped {formatDate(participation.stopped_at)}</p>
              ) : null}
            </div>
          </div>
          <p className="text-sm leading-5 text-muted">{CLIP_CODE_OBLIGATION_COPY}</p>
        </Section>

        {canSubmit ? (
          <Section id="campaign-detail-submit" title="Submit a video">
            <ClipSubmitForm participation={participation} />
          </Section>
        ) : null}

        <Section id="campaign-detail-submissions" title="Your submissions">
          <ClipSubmissionTable
            clips={clipsQuery.data ?? []}
            isLoading={clipsQuery.isLoading}
            isError={clipsQuery.isError}
            onRetry={() => void clipsQuery.refetch()}
            detailHref
          />
        </Section>

        {canStop ? (
          <div className="border-t border-separator pt-4">
            <button
              type="button"
              onClick={() => setStopping(true)}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-secondary px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:w-auto"
            >
              <PauseCircle className="size-4" aria-hidden="true" />
              Stop campaign
            </button>
          </div>
        ) : null}
      </article>

      <ClipStopDialog
        row={stopping ? participation : null}
        onClose={() => setStopping(false)}
      />
    </div>
  )
}

/** Not-joined arm: browse-row content plus the server-driven Join CTA. */
function BrowseCampaignDetail({
  campaign,
  onBack,
  onJoin,
  isJoining,
}: {
  campaign: ClipCampaignBrowseRow
  onBack: () => void
  onJoin: (campaign: ClipCampaignBrowseRow) => void
  isJoining: boolean
}) {
  const reason = campaign.reason_unavailable
  const committed = Math.max(
    0,
    campaign.budget_total - campaign.budget_remaining,
  )

  return (
    <div className="space-y-6">
      <BackBar onBack={onBack} />

      <article
        aria-labelledby="campaign-detail-title"
        className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6"
      >
        <DetailHeader
          id={campaign.id}
          title={campaign.title}
          bannerUrl={campaign.banner_url}
          platforms={campaign.platforms}
          startsAt={campaign.starts_at}
          endsAt={campaign.ends_at}
        >
          <StatusPill
            tone={reason ? CLIP_JOIN_REASON_META[reason].tone : 'green'}
            label={reason ? clipJoinReasonLabel(reason, campaign.starts_at) : 'Open for joining'}
          />
        </DetailHeader>

        <p className="text-sm leading-5 text-muted">{campaign.description}</p>

        <Section id="campaign-detail-pricing" title="Earnings and pricing">
          <PricingBlocks
            rate={campaign.payout_per_1k_views}
            minThreshold={campaign.min_reward_threshold}
            maxReward={campaign.max_reward_per_submission}
            budgetTotal={campaign.budget_total}
            budgetCommitted={committed}
          />
        </Section>

        <Section id="campaign-detail-brief" title="Campaign brief and resources">
          <BriefBlocks instructions={campaign.instructions} driveUrl={campaign.drive_url} />
        </Section>

        <Section id="campaign-detail-requirements" title="Requirements">
          <RequirementsList
            maxClips={campaign.max_clips_per_creator}
            participantLimit={campaign.participant_limit}
            participantCount={campaign.participant_count}
            endsAt={campaign.ends_at}
            platforms={campaign.platforms}
          />
        </Section>

        <Section id="campaign-detail-conditions" title="Conditions and rules">
          <ConditionsBlocks platforms={campaign.platforms} />
        </Section>

        <div className="space-y-2 border-t border-separator pt-4">
          <button
            type="button"
            onClick={() => onJoin(campaign)}
            disabled={!campaign.can_join || isJoining}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isJoining
              ? 'Joining…'
              : campaign.can_join
                ? 'Join campaign and get my code'
                : 'Join unavailable'}
          </button>
          {!campaign.can_join && reason ? (
            <p className="text-center text-xs leading-4 text-muted">
              {clipJoinReasonLabel(reason, campaign.starts_at)}
            </p>
          ) : null}
        </div>
      </article>
    </div>
  )
}

