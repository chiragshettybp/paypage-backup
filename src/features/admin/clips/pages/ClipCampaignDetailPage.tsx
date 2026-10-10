import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ClipboardList, Inbox } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { Card } from '../../../../components/ui/Card'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { Pagination } from '../../../finance/components/Pagination'
import { useAuth } from '../../../../hooks/useAuth'
import { PAGE_SIZE } from '../../../../lib/api'
import { formatDate } from '../../../../lib/format'
import { clipPlatformSummary, clipScheduleLabel, clipStatusMeta } from '../lib/campaignMeta'
import { UUID_RE, clipSubmissionPageHref } from '../lib/clipsUrlState'
import {
  useAdminClipCampaign,
  useAdminClipCampaignReport,
  useRemoveClipParticipant,
  useRotateClipCode,
  useUpdateClipCampaign,
} from '../hooks/useAdminClipCampaigns'
import { useAdminClipQueue } from '../hooks/useAdminClipQueue'
import { ClipCampaignLifecycleActions } from '../components/ClipCampaignLifecycleActions'
import { ClipCampaignBudget } from '../components/ClipCampaignBudget'
import { ClipCampaignReportTab } from '../components/ClipCampaignReportTab'
import { ClipCampaignForm } from '../components/ClipCampaignForm'
import { ClipParticipantsTable } from '../components/ClipParticipantsTable'
import { ClipParticipantDialogs } from '../components/ClipParticipantDialogs'
import { ClipReviewQueueTable } from '../components/ClipReviewQueueTable'
import type { AdminClipCampaignInput } from '../../lib/types'

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=clips"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to clipping campaigns
    </Link>
  )
}

function Section({
  id,
  title,
  hint,
  aside,
  children,
}: {
  id: string
  title: string
  hint?: string
  /** Secondary header content (counts, badges) — keeps the heading text clean. */
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card padding="lg">
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={id} className="text-base font-semibold leading-6 tracking-tight text-foreground">
              {title}
            </h2>
            {aside}
          </div>
          {hint ? <p className="text-sm leading-5 text-muted">{hint}</p> : null}
        </div>
        {children}
      </div>
    </Card>
  )
}

/**
 * The full-page admin campaign: the single place where a campaign is managed.
 *
 * Lifecycle actions (publish / pause / close / delete), budget, the edit form,
 * the participants table and its two dialogs, and the campaign-scoped review
 * queue all live here. Queue rows open the submission detail route. There are
 * no drawers or sub-section tabs elsewhere: the list page links here and this
 * page owns every write.
 */
export function ClipCampaignDetailPage() {
  const params = useParams<{ id: string }>()
  const rawId = (params.id ?? '').trim().toLowerCase()
  // A malformed id is a not-found, not a query: the RPC takes a uuid and a
  // garbage one would only come back as a database error.
  const validId = UUID_RE.test(rawId)

  const detail = useAdminClipCampaign(validId ? rawId : '')
  const campaign = detail.data?.campaign ?? null
  const budget = detail.data?.budget
  const participants = detail.data?.participants ?? []
  // The financial report is its own request so a slow aggregation never
  // blocks the operational sections above it.
  const report = useAdminClipCampaignReport(validId ? rawId : '')

  const { user } = useAuth()
  const navigate = useNavigate()
  const update = useUpdateClipCampaign()
  const rotate = useRotateClipCode()
  const remove = useRemoveClipParticipant()

  const [rotateId, setRotateId] = useState<string | null>(null)
  const [removeId, setRemoveId] = useState<string | null>(null)
  const [removeReason, setRemoveReason] = useState('')
  const [lifecycleBusy, setLifecycleBusy] = useState(false)
  const [participantStatus, setParticipantStatus] = useState('')
  const [participantSearch, setParticipantSearch] = useState('')

  // The campaign-scoped queue carries its own filters in local state: the list
  // page is list-only and owns no queue, so these filters stay here and never
  // leak into a shared URL.
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [platform, setPlatform] = useState('')
  const [outcome, setOutcome] = useState('')
  const [claimed, setClaimed] = useState('')
  const [page, setPage] = useState(0)

  const queue = useAdminClipQueue(
    {
      campaignId: campaign?.id ?? null,
      status,
      platform,
      checklistOutcome: outcome,
      claimed,
      search,
      page,
    },
    { enabled: Boolean(campaign) },
  )
  const queueRows = queue.data?.rows ?? []
  const queueTotal = queue.data?.total ?? 0
  const queueFiltering =
    Boolean(search) || status !== '' || platform !== '' || outcome !== '' || claimed !== ''

  const busy = update.isPending || rotate.isPending || remove.isPending || lifecycleBusy

  async function handleFormSubmit(patch: Partial<AdminClipCampaignInput>) {
    if (!campaign) return
    await update.run(campaign.id, patch)
  }

  if (!validId) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <EmptyState
          icon={Inbox}
          title="That campaign link isn't valid"
          description="The address doesn't contain a campaign id. Head back to the list and open one from there."
        />
      </div>
    )
  }

  if (detail.isLoading) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ListSkeleton rows={5} />
      </div>
    )
  }

  if (detail.isError) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn't load this campaign"
          description={detail.error?.message ?? 'Something went wrong while fetching the campaign.'}
          isRetrying={detail.isFetching}
          onRetry={() => void detail.refetch()}
        />
      </div>
    )
  }

  // A campaign that was deleted, or belongs to another admin's scope, arrives
  // as null: nothing to fix, so this is an empty state rather than an error.
  if (!campaign) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <EmptyState
          icon={ClipboardList}
          title="That campaign no longer exists"
          description="It may have been deleted since you opened it. Head back to the list to see what is there now."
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

  const statusMeta = clipStatusMeta(campaign.status)

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <div className="space-y-2">
        <PageHeader
          title={campaign.title}
          description={`${clipPlatformSummary(campaign.platforms)} · ${clipScheduleLabel(campaign, formatDate)}`}
          actions={<StatusPill tone={statusMeta.tone} label={statusMeta.label} size="md" />}
        />
        <PageMetaBar
          sources={[{ label: 'Live campaign data', kind: 'authoritative' }]}
          updatedAt={campaign.updated_at}
        />
      </div>

      <Card padding="lg">
        <div className="space-y-4">
          <p className="text-xs tabular-nums text-muted">
            {campaign.participant_count ?? participants.length} creators ·{' '}
            {campaign.clip_count ?? 0} clips
          </p>

          <ClipCampaignLifecycleActions
            campaign={campaign}
            closePreview={detail.data?.close_preview ?? null}
            isBusy={update.isPending}
            onBusyChange={setLifecycleBusy}
            onDeleted={() => navigate('/admin?view=clips')}
          />
        </div>
      </Card>

      <Section
        id="campaign-budget-heading"
        title="Budget"
        hint="Committed spend is the server's figure for approvals already credited against this campaign."
        aside={
          budget?.rate_locked_at ? (
            <span className="inline-flex items-center gap-1 rounded bg-amber/10 px-2 py-0.5 text-xs font-medium text-amber">
              Rate frozen
            </span>
          ) : undefined
        }
      >
        <ClipCampaignBudget campaign={campaign} budget={budget} />
      </Section>

      <Section
        id="campaign-details-heading"
        title="Campaign details"
        hint="Saving keeps the campaign's current status; publishing and closing are the buttons above."
      >
        <ClipCampaignForm
          campaign={campaign}
          onSubmit={handleFormSubmit}
          isPending={update.isPending}
        />
      </Section>

      <Section
        id="campaign-participants-heading"
        title="Participants"
        hint="Creators who joined, with the code each of them is posting."
        aside={
          <span className="text-xs tabular-nums text-muted" role="status">
            {participants.length} {participants.length === 1 ? 'participant' : 'participants'}
          </span>
        }
      >
        <ClipParticipantsTable
          campaignId={campaign.id}
          campaignStatus={campaign.status}
          participants={participants}
          status={participantStatus}
          search={participantSearch}
          onStatusChange={setParticipantStatus}
          onSearchChange={setParticipantSearch}
          onRotate={setRotateId}
          onRemove={(id) => {
            setRemoveReason('')
            setRemoveId(id)
          }}
          pendingId={rotate.pendingId ?? remove.pendingId}
          isLoading={detail.isFetching}
        />
      </Section>

      <Section
        id="campaign-report-heading"
        title="Report"
        hint="One server-computed snapshot of what this campaign cost and who got paid. Money is read from rewards, never from display views."
      >
        {report.isLoading ? (
          <ListSkeleton rows={4} />
        ) : report.isError || !report.data ? (
          <ErrorState
            title="We couldn't load this report"
            description={report.error?.message ?? 'Something went wrong while fetching the report.'}
            isRetrying={report.isFetching}
            onRetry={() => void report.refetch()}
            className="py-8"
          />
        ) : (
          <ClipCampaignReportTab report={report.data} campaignId={campaign.id} />
        )}
      </Section>

      <Section
        id="campaign-queue-heading"
        title="Clips in this campaign"
        hint="Every submission against this campaign's codes. Opening one goes to its submission page."
      >
        {queue.isLoading ? (
          <ListSkeleton rows={4} />
        ) : queue.isError ? (
          <ErrorState
            title="We couldn't load these clips"
            description={queue.error?.message ?? 'Something went wrong while fetching the queue.'}
            isRetrying={queue.isFetching}
            onRetry={() => void queue.refetch()}
            className="py-8"
          />
        ) : (
          <div className="space-y-4">
            <ClipReviewQueueTable
              rows={queueRows}
              stats={queue.data?.stats ?? null}
              filtering={queueFiltering}
              currentAdminId={user?.id ?? null}
              search={search}
              status={status}
              platform={platform}
              outcome={outcome}
              claimed={claimed}
              onSearchChange={(value) => {
                setSearch(value)
                setPage(0)
              }}
              onStatusChange={(value) => {
                setStatus(value)
                setPage(0)
              }}
              onPlatformChange={(value) => {
                setPlatform(value)
                setPage(0)
              }}
              onOutcomeChange={(value) => {
                setOutcome(value)
                setPage(0)
              }}
              onClaimedChange={(value) => {
                setClaimed(value)
                setPage(0)
              }}
              onOpen={(clipId) => navigate(clipSubmissionPageHref(clipId))}
              rowHref={(row) => clipSubmissionPageHref(row.id)}
              isLoading={queue.isLoading}
              isFetching={queue.isFetching}
            />
            {queueRows.length > 0 ? (
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={queueTotal}
                onPageChange={setPage}
                itemLabel="clips"
              />
            ) : null}
          </div>
        )}
      </Section>

      <ClipParticipantDialogs
        campaignId={campaign.id}
        rotateId={rotateId}
        removeId={removeId}
        removeReason={removeReason}
        onRotateDismiss={() => setRotateId(null)}
        onRemoveDismiss={() => {
          setRemoveId(null)
          setRemoveReason('')
        }}
        onRemoveReasonChange={setRemoveReason}
        rotate={rotate}
        remove={remove}
      />

      {/* A write in flight (PIN prompt or RPC) must not be mistaken for an
          idle page while it settles. */}
      <span className="sr-only" aria-live="polite">
        {busy ? 'Saving…' : ''}
      </span>
    </div>
  )
}
