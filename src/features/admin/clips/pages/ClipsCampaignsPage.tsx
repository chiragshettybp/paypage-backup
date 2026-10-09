import { Link, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { FilterBar } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import {
  clipPlatformSummary,
  clipScheduleLabel,
  clipStatusMeta,
  CLIP_STATUS_OPTIONS,
} from '../lib/campaignMeta'
import {
  clipCampaignPageHref,
  parseClipsUrl,
  serializeClipsUrl,
  setClipPage,
  setClipSearch,
  setClipSort,
  setClipStatus,
} from '../lib/clipsUrlState'
import { useAdminClipCampaigns } from '../hooks/useAdminClipCampaigns'
import type { AdminClipCampaign } from '../../lib/types'

const STATUS_OPTIONS = CLIP_STATUS_OPTIONS

/**
 * Clipping campaigns list. Reachable at `/admin?view=clips`.
 *
 * This page is intentionally list-only: there are no tabs, no drawers and no
 * review queue here. Every feature and every action lives on a detail page:
 * - creating happens at `/admin/clips/campaigns/new`
 * - viewing, editing, lifecycle (publish / pause / close / delete), budget,
 *   participants (rotate / remove) and the campaign-scoped clip queue all live
 *   at `/admin/clips/campaigns/:id`
 * - reviewing a single submission lives at `/admin/clips/submissions/:id`
 *
 * Rows link to the campaign detail page; opening one is a route change, so
 * filters here never fight a drawer's URL state.
 */
export function ClipsCampaignsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const state = parseClipsUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'

  const list = useAdminClipCampaigns(search, status, state.page, state.sortKey, state.sortDir)
  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all'

  function update(next: typeof state) {
    setSearchParams(serializeClipsUrl(next), { replace: true })
  }

  const columns: readonly DataTableColumn<AdminClipCampaign>[] = [
    {
      key: 'title',
      header: 'Campaign',
      sortable: true,
      sortValue: (row) => row.title,
      render: (row) => (
        <div className="min-w-0">
          <Link
            to={clipCampaignPageHref(row.id)}
            className="truncate text-sm font-semibold leading-5 text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {row.title}
          </Link>
          <p className="truncate text-xs leading-4 text-muted">{clipPlatformSummary(row.platforms)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      render: (row) => {
        const meta = clipStatusMeta(row.status)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'budget_total',
      header: 'Budget',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.budget_total,
      render: (row) => (
        <span className="tabular-nums text-foreground">
          <Amount value={row.budget_total} />
        </span>
      ),
    },
    {
      key: 'payout_per_1k_views',
      header: 'Per 1K views',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.payout_per_1k_views,
      render: (row) => (
        <span className="tabular-nums text-foreground">
          <Amount value={row.payout_per_1k_views} />
        </span>
      ),
    },
    {
      key: 'starts_at',
      header: 'Runs',
      sortable: true,
      sortValue: (row) => row.starts_at,
      render: (row) => (
        <span className="text-xs leading-4 text-muted">{clipScheduleLabel(row, formatDate)}</span>
      ),
    },
    {
      key: 'participant_count',
      header: 'Creators',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.participant_count ?? 0,
      render: (row) => (
        <span className="tabular-nums text-foreground">{row.participant_count ?? 0}</span>
      ),
    },
  ]

  const sortKey = state.sortKey
  const sortDir = state.sortDir

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Clipping campaigns"
          description="Create and manage clipping campaigns. Open a campaign to publish, edit, manage creators and review its clips."
        />
        <PageMetaBar
          sources={[{ label: 'Live list from admin_clip_list_campaigns', kind: 'authoritative' }]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => update(setClipSearch(state, value))}
          placeholder="Search by title…"
          label="Search campaigns"
        />
        <FilterBar
          filters={[
            { key: 'status', label: 'Status', options: STATUS_OPTIONS, value: status === 'all' ? '' : status },
          ]}
          onFilterChange={(key, value) => {
            if (key === 'status') update(setClipStatus(state, value))
          }}
          className="flex-1"
        />
        <Link
          to="/admin/clips/campaigns/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Plus className="size-4" aria-hidden="true" />
          New campaign
        </Link>
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn't load clipping campaigns"
          description="Something went wrong while fetching the campaign list. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Plus}
          title={filtering ? 'No campaigns match your filters' : 'No clipping campaigns yet'}
          description={
            filtering
              ? 'Try a different search, or clear the status filter.'
              : 'Create your first campaign to start collecting creator clips.'
          }
          action={
            !filtering ? (
              <Link
                to="/admin/clips/campaigns/new"
                className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <Plus className="size-4 mr-2" aria-hidden="true" />
                Create campaign
              </Link>
            ) : (
              <Link
                to="/admin?view=clips"
                className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Clear filters
              </Link>
            )
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'campaign' : 'campaigns'}
          </p>
          <DataTable
            ariaLabel="Clipping campaigns"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => clipCampaignPageHref(row.id)}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={(key) => update(setClipSort(state, key))}
          />
          <Pagination
            page={state.page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(page) => update(setClipPage(state, page))}
            itemLabel="campaigns"
          />
        </>
      )}
    </div>
  )
}
