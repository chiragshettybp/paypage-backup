import { useSearchParams } from 'react-router-dom'
import { Package } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { FilterBar, type FilterSelectSpec } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { PricingLabel } from '../../../../components/ui/PricingLabel'
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { useAdminProducts } from '../hooks/useAdminCatalogue'
import {
  merchandisingMeta,
  productStatusMeta,
} from '../lib/catalogueMeta'
import {
  parseProductsListUrl,
  serializeProductsListUrl,
  setProductsPage,
  setProductsPriceRange,
  setProductsSearch,
  setProductsStatus,
} from '../lib/productsUrlState'
import type { AdminProduct } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
]

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const state = parseProductsListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'
  const priceMin = state.priceMin
  const priceMax = state.priceMax
  const page = state.page

  const list = useAdminProducts(search, status, priceMin, priceMax, page)

  function apply(next: ReturnType<typeof parseProductsListUrl>) {
    setSearchParams(serializeProductsListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all' || priceMin !== null || priceMax !== null

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status === 'all' ? '' : status,
    },
  ]

  const columns: readonly DataTableColumn<AdminProduct>[] = [
    {
      key: 'product',
      header: 'Product',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-separator bg-surface-secondary text-muted">
            {row.thumbnail_url ? (
              <img src={row.thumbnail_url} alt="" className="size-full object-cover" />
            ) : (
              <Package className="size-4" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
              {row.title}
            </p>
            <p className="truncate text-xs leading-4 text-muted">
              {row.creator_name || (row.creator_username ? `@${row.creator_username}` : 'Unknown creator')}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const meta = productStatusMeta(row.status)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'merchandising',
      header: 'Merchandising',
      render: (row) => {
        const meta = merchandisingMeta(row.is_featured, row.is_bestseller)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      render: (row) => <PricingLabel fields={row} size="sm" showSuggestion />,
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      render: (row) => <span className="tabular-nums text-foreground">{row.orders_count}</span>,
    },
    {
      key: 'paid-gross',
      header: 'Paid gross',
      align: 'right',
      render: (row) => (
        <div className="text-right">
          <Amount value={row.paid_gross} />
          <p className="text-[10px] leading-3 text-muted">{row.paid_units} paid</p>
        </div>
      ),
    },
    {
      key: 'updated',
      header: 'Updated',
      render: (row) => <span className="text-xs leading-4 text-muted">{formatDate(row.updated_at)}</span>,
    },
  ]

  const priceInputClass =
    'h-11 w-28 rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60'

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Products"
          description="Every digital product listed on PayPage. Archiving a product hides it from storefronts and checkout immediately; revenue and delivery history are preserved."
        />
        <PageMetaBar
          sources={[
            { label: 'Orders / paid gross = order-led', kind: 'derived' },
            { label: 'Archive removes from storefront reads', kind: 'authoritative' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setProductsSearch(state, value))}
          placeholder="Search title or creator…"
          label="Search products"
        />
        <FilterBar
          filters={filters}
          onFilterChange={(_key, value) => apply(setProductsStatus(state, value))}
        />
        <div className="flex items-end gap-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-price-min" className="text-sm font-medium leading-5 text-foreground">
              Min price
            </label>
            <input
              id="filter-price-min"
              type="number"
              min={0}
              value={priceMin ?? ''}
              placeholder="Any"
              className={priceInputClass}
              onChange={(event) =>
                apply(setProductsPriceRange(state, event.target.value === '' ? null : Number(event.target.value), priceMax))
              }
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-price-max" className="text-sm font-medium leading-5 text-foreground">
              Max price
            </label>
            <input
              id="filter-price-max"
              type="number"
              min={0}
              value={priceMax ?? ''}
              placeholder="Any"
              className={priceInputClass}
              onChange={(event) =>
                apply(setProductsPriceRange(state, priceMin, event.target.value === '' ? null : Number(event.target.value)))
              }
            />
          </div>
        </div>
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load products"
          description="Something went wrong while fetching the product catalogue. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Package}
          title={filtering ? 'No products match your filters' : 'No products yet'}
          description={
            filtering
              ? 'Try a different search, status or price band.'
              : 'Products appear here as soon as creators publish them.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'product' : 'products'}
          </p>
          <DataTable
            ariaLabel="Product catalogue"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/products/${row.id}`}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setProductsPage(state, next))}
            itemLabel="products"
          />
        </>
      )}
    </div>
  )
}