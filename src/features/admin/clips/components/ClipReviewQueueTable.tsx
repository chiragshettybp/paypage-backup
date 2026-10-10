import { ClipboardList } from 'lucide-react'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { FilterBar } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { safeHref } from '../../../../lib/safeUrl'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { Amount } from '../../../../components/ui/Amount'
import { ClipCodeBadge } from '../../../clips/components/ClipCodeBadge'
import { CLIP_REWARD_PREVIEW_PENDING } from '../../../clips/lib/rewardPreview'
import { clipPlatformLabel } from '../lib/campaignMeta'
import {
  CLIP_CHECKLIST_OUTCOME_META,
  CLIP_CHECKLIST_OUTCOME_OPTIONS,
  CLIP_QUEUE_CLAIM_OPTIONS,
  CLIP_QUEUE_PLATFORM_OPTIONS,
  CLIP_QUEUE_STATUS_OPTIONS,
  clipQueueStatLabel,
} from '../lib/checklistMeta'
import { clipStatusMeta } from '../../../clips/lib/clipMeta'
import { formatDateTime, formatInr } from '../../../../lib/format'
import { campaignBudgetLeftLabel } from '../lib/campaignBudget'
import { clipSubmissionPageHref } from '../lib/clipsUrlState'
import type { AdminClipRow, AdminClipQueueStats } from '../../lib/types'

interface ClipReviewQueueTableProps {
  rows: readonly AdminClipRow[]
  stats: AdminClipQueueStats | null
  /** True when any filter is narrowing the queue, for the empty-state copy. */
  filtering: boolean
  /** The admin's own user id, which is what makes a row "mine". */
  currentAdminId: string | null
  search: string
  status: string
  platform: string
  outcome: string
  claimed: string
  onSearchChange: (value: string) => void
  onStatusChange: (value: string) => void
  onPlatformChange: (value: string) => void
  onOutcomeChange: (value: string) => void
  onClaimedChange: (value: string) => void
  onOpen: (clipId: string) => void
  /**
   * Where a whole row links to. Defaults to the submission detail route; the
   * campaign detail page passes the same explicitly, so a click on the row (or
   * the Review button inside it) always lands on the full review workspace.
   */
  rowHref?: (row: AdminClipRow) => string
  isLoading?: boolean
  isFetching?: boolean
}

/**
 * The Phase 5 review queue table, with the Phase 6 view columns.
 *
 * One row per clip awaiting or carrying a decision. Views and reward are real
 * columns now, but both are still allowed to be null and are rendered as
 * placeholders when they are: "Not counted yet" is the honest state for a figure
 * no admin has recorded, and a 0.00 in the reward column would read as earned
 * money that Phase 7 has not created. A recorded 0 is shown as 0, because that
 * one was actually observed.
 *
 * The claim column is the working signal: "Unclaimed" invites work, "Yours" is
 * yours to finish, and another reviewer's name is visible so nobody duplicates
 * effort. The server owns that state - `reviewer_id` - and this only reads it.
 */
export function ClipReviewQueueTable({
  rows,
  stats,
  filtering,
  currentAdminId,
  search,
  status,
  platform,
  outcome,
  claimed,
  onSearchChange,
  onStatusChange,
  onPlatformChange,
  onOutcomeChange,
  onClaimedChange,
  onOpen,
  rowHref = (row: AdminClipRow) => clipSubmissionPageHref(row.id),
  isLoading = false,
  isFetching = false,
}: ClipReviewQueueTableProps) {
  const columns: readonly DataTableColumn<AdminClipRow>[] = [
    {
      key: 'campaign',
      header: 'Campaign',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium leading-5 text-foreground">{row.campaign_title}</p>
          <p className="truncate text-xs leading-4 text-muted">
            {row.creator_username ? `@${row.creator_username}` : (row.creator_name ?? 'Unknown creator')}
          </p>
        </div>
      ),
    },
    {
      key: 'clip',
      header: 'Clip',
      render: (row) => (
        <div className="min-w-0">
          <a
            href={safeHref(row.canonical_url)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="block truncate text-sm leading-5 text-foreground underline decoration-border underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Open the post
          </a>
          <div className="mt-0.5 flex items-center gap-1.5">
            <ClipCodeBadge code={row.clip_code_snapshot} />
            <span className="text-xs text-muted">{clipPlatformLabel(row.platform)}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const meta = clipStatusMeta(row.status)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'checklist_outcome',
      header: 'Checklist',
      render: (row) => {
        // The server-derived column, not the raw jsonb: `null` means a reviewer
        // has not started, which is distinct from an all-'na' partial.
        if (!row.checklist_outcome) return <span className="text-xs text-muted">Not started</span>
        const meta = CLIP_CHECKLIST_OUTCOME_META[row.checklist_outcome]
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'valid_views',
      header: 'Views',
      render: (row) =>
        // null = nobody has counted it yet. A recorded 0 falls through to the
        // number, because that one was an observation rather than a gap.
        row.valid_views == null ? (
          <span className="text-xs text-muted">Not counted yet</span>
        ) : (
          <span className="text-sm leading-5 tabular-nums text-foreground">
            {row.valid_views.toLocaleString()}
          </span>
        ),
    },
    {
      key: 'reward_amount',
      header: 'Reward',
      render: (row) =>
        // Still Phase 7's to write. `CLIP_REWARD_PREVIEW_PENDING` rather than a
        // blank, so the cell says what state it is in instead of looking like a
        // zero-rupee award.
        row.reward_amount == null ? (
          <span className="text-xs text-muted">{CLIP_REWARD_PREVIEW_PENDING}</span>
        ) : (
          <span className="tabular-nums">
            <Amount value={row.reward_amount} />
          </span>
        ),
    },
    {
      key: 'claim',
      header: 'Claim',
      render: (row) => {
        if (!row.reviewer_id) return <span className="text-xs text-muted">Unclaimed</span>
        const mine = Boolean(currentAdminId) && row.reviewer_id === currentAdminId
        if (mine) return <StatusPill tone="blue" label="Yours" />
        return (
          <span className="text-xs leading-4 text-muted">
            {row.reviewer_username ? `@${row.reviewer_username}` : (row.reviewer_name ?? 'Another admin')}
          </span>
        )
      },
    },
    {
      key: 'submitted_at',
      header: 'Submitted',
      render: (row) => <span className="text-xs text-muted">{formatDateTime(row.submitted_at)}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          onClick={() => onOpen(row.id)}
          disabled={isLoading || isFetching}
          aria-label={`Review clip from ${row.campaign_title}`}
          className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Review
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      {stats ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Review queue totals">
          {(['pending', 'in_review', 'approved', 'rejected'] as const).map((key) => (
            <div key={key} className="rounded-xl border border-border bg-surface px-3 py-2">
              <dt className="text-xs leading-4 text-muted">{clipQueueStatLabel(key)}</dt>
              <dd className="mt-0.5 text-lg font-semibold leading-6 tabular-nums text-foreground">
                {stats[key]}
              </dd>
            </div>
          ))}
          {/* Phase 7: committed budget inside this queue's campaign scope, so an
              approver can see how much of the budget their decision will draw
              from without leaving the queue. */}
          <div className="rounded-xl border border-border bg-surface px-3 py-2">
            <dt className="text-xs leading-4 text-muted">Locked this campaign</dt>
            <dd className="mt-0.5 text-lg font-semibold leading-6 tabular-nums text-foreground">
              {formatInr(stats.budget_committed)}
            </dd>
            <dd className="text-xs leading-4 text-muted">
              {campaignBudgetLeftLabel(stats.budget_committed, stats.budget_total)}
            </dd>
          </div>
        </dl>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={onSearchChange}
          placeholder="Search creator, campaign or URL…"
          label="Search the review queue"
        />
        <FilterBar
          filters={[
            { key: 'cstatus', label: 'Status', options: CLIP_QUEUE_STATUS_OPTIONS, value: status },
            { key: 'cplatform', label: 'Platform', options: CLIP_QUEUE_PLATFORM_OPTIONS, value: platform },
            { key: 'coutcome', label: 'Checklist', options: CLIP_CHECKLIST_OUTCOME_OPTIONS, value: outcome },
            { key: 'cclaimed', label: 'Claim', options: CLIP_QUEUE_CLAIM_OPTIONS, value: claimed },
          ]}
          onFilterChange={(key, value) => {
            if (key === 'cstatus') onStatusChange(value)
            else if (key === 'cplatform') onPlatformChange(value)
            else if (key === 'coutcome') onOutcomeChange(value)
            else if (key === 'cclaimed') onClaimedChange(value)
          }}
          className="flex-1"
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={filtering ? 'No clips match these filters' : 'Nothing waiting for review'}
          description={
            filtering
              ? 'Try clearing a filter, or check the claim filter if you expected your own clips here.'
              : 'Clips submitted by creators will appear here for review.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {rows.length} {rows.length === 1 ? 'clip' : 'clips'} on this page
            {isFetching ? ' — updating…' : ''}
          </p>
          <DataTable
            ariaLabel="Clips awaiting review"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={rowHref}
            className={isFetching ? 'opacity-70 transition-opacity' : undefined}
          />
        </>
      )}
    </div>
  )
}