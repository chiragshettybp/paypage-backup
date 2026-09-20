import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Tabs } from '@heroui/react'
import { Package, PackagePlus, Search } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { FormField } from '../../../components/ui/FormField'
import { useMyProducts } from '../hooks/useProductMutations'
import { ProductRow } from './ProductRow'
import type { ProductStatus } from '../../../lib/types'

type StatusFilter = 'all' | ProductStatus

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'published', label: 'Published' },
  { key: 'draft', label: 'Drafts' },
  { key: 'archived', label: 'Archived' },
]

export function ProductsListView() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data, isLoading, isError, refetch } = useMyProducts()

  const statusParam = (searchParams.get('status') as StatusFilter | null) ?? 'all'
  const status: StatusFilter = FILTERS.some((filter) => filter.key === statusParam) ? statusParam : 'all'
  const query = searchParams.get('q') ?? ''

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const products = useMemo(() => data ?? [], [data])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return products.filter((product) => {
      if (status !== 'all' && product.status !== status) return false
      if (!needle) return true
      return (
        product.title.toLowerCase().includes(needle) ||
        (product.description ?? '').toLowerCase().includes(needle)
      )
    })
  }, [products, status, query])

  const hasAny = products.length > 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Create and manage the digital products you sell from your PayPage."
        actions={
          <Button className="min-h-11" onPress={() => navigate('/dashboard/products/new')}>
            <PackagePlus className="size-4" aria-hidden="true" />
            Create product
          </Button>
        }
      />

      {hasAny ? (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="w-full max-w-sm">
            <FormField
              id="product-search"
              label="Search"
              type="search"
              value={query}
              onChange={(value) => updateParam('q', value || null)}
              placeholder="Search by title…"
              aria-label="Search products"
            />
          </div>
          <Tabs
            selectedKey={status}
            onSelectionChange={(key) => updateParam('status', key === 'all' ? null : String(key))}
          >
            <Tabs.ListContainer className="overflow-x-auto">
              <Tabs.List aria-label="Filter products by status">
                {FILTERS.map((filter) => (
                  <Tabs.Tab key={filter.key} id={filter.key}>
                    {filter.label}
                    <Tabs.Indicator />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>
        </div>
      ) : null}

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : isError ? (
        <ErrorState
          title="We couldn’t load your products"
          description="Something went wrong while fetching your products. Please try again."
          onRetry={() => refetch()}
        />
      ) : !hasAny ? (
        <EmptyState
          icon={Package}
          title="You haven’t created a Digital Product yet."
          description="Upload a file, set a price, and share it on your PayPage in minutes."
          action={
            <Button onPress={() => navigate('/dashboard/products/new')}>
              <PackagePlus className="size-4" aria-hidden="true" />
              Create product
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No products match your filters"
          description="Try a different search term or status filter."
          action={
            <Button
              variant="secondary"
              onPress={() => {
                const next = new URLSearchParams(searchParams)
                next.delete('q')
                next.delete('status')
                setSearchParams(next, { replace: true })
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {filtered.length} {filtered.length === 1 ? 'product' : 'products'}
          </p>
          <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {filtered.map((product) => (
              <ProductRow key={product.id} product={product} />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
