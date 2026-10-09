import { useMemo, useState } from 'react'
import { RotateCcw, UserX, Users } from 'lucide-react'
import { Amount } from '../../../../components/ui/Amount'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { sortRows, toggleSortDirection, type SortDirection } from '../../../../components/admin/sort'
import { FilterBar } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { formatDateTime } from '../../../../lib/format'
import { ClipCodeBadge } from '../../../clips/components/ClipCodeBadge'
import { ClipStatusPill } from '../../../clips/components/ClipStatusPill'
import type { ClipCampaignStatus } from '../../../../lib/types'
import type { AdminClipCampaignParticipant } from '../../lib/types'

/** Phase 1 participation statuses, in the order an admin triages them. */
const PARTICIPATION_STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'stopped', label: 'Stopped' },
  { value: 'removed_by_admin', label: 'Removed' },
  { value: 'completed', label: 'Completed' },
] as const

/** Sort accessors keyed by column, held here rather than read back off the
 *  column definitions: the column array is rebuilt every render, so the memo
 *  below cannot depend on it without re-filtering on every keystroke. */
const PARTICIPANT_SORT_VALUES: Record<string, (row: AdminClipCampaignParticipant) => string | number | null> = {
  creator: (row) => row.creator_username ?? row.creator_name,
  status: (row) => row.status,
  joined_at: (row) => row.joined_at,
  clip_count: (row) => row.clip_count,
}

interface ClipParticipantsTableProps {
  campaignId: string
  campaignStatus: ClipCampaignStatus
  participants: readonly AdminClipCampaignParticipant[]
  /** '' means all statuses. */
  status: string
  search: string
  onStatusChange: (status: string) => void
  onSearchChange: (search: string) => void
  onRotate: (participationId: string) => void
  onRemove: (participationId: string) => void
  /** The single participation with an action in flight, if any. */
  pendingId: string | null
  isLoading?: boolean
}

/**
 * Admin Participants tab (docs §12).
 *
 * Filtering and search run client-side over the participants the detail RPC
 * returns, which is bounded by the campaign's participant limit, so the table
 * stays authoritative without a paging contract the RPC does not have.
 * Search matches the creator's name, username, email or their clip code, since
 * the code is how an admin most often identifies a row.
 *
 * Earned, locked and unlocked are read from `clip_rewards` by the detail RPC
 * (Phase 8), so the money columns always match the ledger: locked is what a
 * stop or the campaign close would still release. Rotating a code or removing
 * a participant is pointless once the campaign is closed, so both actions are
 * disabled then.
 */
export function ClipParticipantsTable({
  campaignId,
  campaignStatus,
  participants,
  status,
  search,
  onStatusChange,
  onSearchChange,
  onRotate,
  onRemove,
  pendingId,
  isLoading = false,
}: ClipParticipantsTableProps) {
  const filtering = Boolean(status) || search.trim().length > 0

  // The detail RPC returns a bounded, unordered participant set, so filtering and
  // sorting are both local. Sort state is local rather than URL-backed because
  // it is presentation-only: it must not push history entries onto every header
  // click, unlike the campaign list whose sort is a real query contract.
  const [sortKey, setSortKey] = useState('joined_at')
  const [sortDir, setSortDir] = useState<SortDirection>('desc')

  const handleSortChange = (key: string) => {
    if (key === sortKey) setSortDir(toggleSortDirection(sortDir))
    else {
      setSortKey(key)
      // Text sorts read best ascending; counts and dates default to the largest
      // first, which is the order an admin triages in.
      setSortDir(key === 'clip_count' || key === 'joined_at' ? 'desc' : 'asc')
    }
  }

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const filtered = participants
      .filter((p) => (status ? p.status === status : true))
      .filter((p) =>
        needle
          ? [p.creator_name, p.creator_username, p.creator_email, p.clip_code]
              .filter((value): value is string => Boolean(value))
              .some((value) => value.toLowerCase().includes(needle))
          : true,
      )
    const accessor = PARTICIPANT_SORT_VALUES[sortKey]
    if (!accessor) return filtered.sort((a, b) => b.joined_at.localeCompare(a.joined_at))
    return sortRows(filtered, accessor, sortDir)
  }, [participants, status, search, sortKey, sortDir])

  const columns: readonly DataTableColumn<AdminClipCampaignParticipant>[] = [
    {
      key: 'creator',
      header: 'Creator',
      sortable: true,
      sortValue: (row) => row.creator_username ?? row.creator_name,
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium leading-5 text-foreground">
            {row.creator_username ? `@${row.creator_username}` : row.creator_name}
          </p>
          <p className="truncate text-xs leading-4 text-muted">{row.creator_email}</p>
        </div>
      ),
    },
    {
      key: 'clip_code',
      header: 'Code',
      render: (row) => <ClipCodeBadge code={row.clip_code} />,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      render: (row) => <ClipStatusPill status={row.status} campaignStatus={campaignStatus} />,
    },
    {
      key: 'joined_at',
      header: 'Joined',
      sortable: true,
      sortValue: (row) => row.joined_at,
      render: (row) => <span className="text-xs text-muted">{formatDateTime(row.joined_at)}</span>,
    },
    {
      key: 'stopped_at',
      header: 'Stopped',
      render: (row) =>
        row.stopped_at ? (
          <div className="min-w-0">
            <p className="text-xs text-muted">{formatDateTime(row.stopped_at)}</p>
            {row.stop_reason ? (
              <p className="truncate text-xs leading-4 text-muted">{row.stop_reason}</p>
            ) : null}
          </div>
        ) : (
          <span className="text-xs text-muted">&mdash;</span>
        ),
    },
    {
      key: 'clip_count',
      header: 'Clips',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.clip_count,
      render: (row) => (
        <span className="tabular-nums text-foreground">{row.clip_count}</span>
      ),
    },
    {
      key: 'earned_amount',
      header: 'Earned',
      align: 'right',
      render: (row) => (
        <Amount value={row.earned_amount} />
      ),
    },
    {
      key: 'locked_amount',
      header: 'Locked',
      align: 'right',
      render: (row) => (
        <Amount value={row.locked_amount} tone={row.locked_amount > 0 ? 'default' : 'muted'} />
      ),
    },
    {
      key: 'unlocked_amount',
      header: 'Unlocked',
      align: 'right',
      render: (row) => (
        <Amount value={row.unlocked_amount} tone="muted" />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => {
        const pending = pendingId === row.id
        // A removed or completed row has no live code to manage: rotation would
        // only confuse the creator about a participation that is already over.
        const settled = row.status === 'removed_by_admin' || row.status === 'completed'
        // A closed campaign is read-only end to end: nothing about it can be
        // changed any more, so neither code rotation nor removal makes sense.
        const closed = campaignStatus === 'closed'
        return (
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => onRotate(row.id)}
              disabled={isLoading || pending || settled || closed}
              aria-label={`Rotate code for ${row.creator_username ?? row.creator_name}`}
              title={
                closed
                  ? 'This campaign is closed — no code can change any more'
                  : settled
                    ? 'This participation is closed'
                    : 'Issue a new 6-digit code'
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {pending ? 'Working…' : 'Rotate'}
            </button>
            <button
              type="button"
              onClick={() => onRemove(row.id)}
              disabled={isLoading || pending || row.status === 'removed_by_admin' || closed}
              aria-label={`Remove ${row.creator_username ?? row.creator_name} from this campaign`}
              title={
                closed
                  ? 'This campaign is closed — nothing can be changed any more'
                  : row.status === 'removed_by_admin'
                    ? 'Already removed'
                    : 'Force-remove this participant'
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 px-2.5 text-xs font-medium text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <UserX className="size-3.5" aria-hidden="true" />
              Remove
            </button>
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={onSearchChange}
          placeholder="Search name, email or code…"
          label="Search participants"
        />
        <FilterBar
          filters={[
            {
              key: 'pstatus',
              label: 'Participation',
              options: PARTICIPATION_STATUS_OPTIONS,
              value: status,
            },
          ]}
          onFilterChange={(_key, value) => onStatusChange(value)}
          className="flex-1"
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={filtering ? 'No participants match these filters' : 'No creators have joined yet'}
          description={
            filtering
              ? 'Try a different search, or clear the participation filter.'
              : 'Creators who join this campaign will appear here with their 6-digit code.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {rows.length === participants.length
              ? `${participants.length} ${participants.length === 1 ? 'participant' : 'participants'}`
              : `${rows.length} of ${participants.length} participants`}
          </p>
          <DataTable
            ariaLabel={`Participants for campaign ${campaignId}`}
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={handleSortChange}
          />
        </>
      )}
    </div>
  )
}
