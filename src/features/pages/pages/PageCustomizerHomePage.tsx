import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { Package, Palette, Search } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { SlidingTabs } from '../../../components/ui/SlidingTabs'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { FormField } from '../../../components/ui/FormField'
import { useAuth } from '../../../hooks/useAuth'
import { useMyProducts } from '../../products/hooks/useProductMutations'
import { useMySessions } from '../../sessions/hooks/useSessionMutations'
import { usePageCustomizationList } from '../hooks/usePageCustomization'
import { PageCustomizerRow, type PageCustomizerRowData } from '../components/PageCustomizerRow'
import type { PageCustomizationSummary, PageEntityType } from '../../../lib/types'

type TypeFilter = 'all' | PageEntityType
type StateFilter = 'all' | 'published' | 'draft' | 'uncustomized'

const TYPE_FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'product', label: 'Products' },
  { key: 'session', label: 'Sessions' },
]

const STATE_FILTERS: { key: StateFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'published', label: 'Published' },
  { key: 'draft', label: 'Draft' },
  { key: 'uncustomized', label: 'Not customized' },
]

const summaryKey = (entityType: PageEntityType, entityId: string) => `${entityType}:${entityId}`

export function PageCustomizerHomePage() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const productsQuery = useMyProducts()
  const sessionsQuery = useMySessions()
  const customizationQuery = usePageCustomizationList()

  const typeParam = (searchParams.get('type') as TypeFilter | null) ?? 'all'
  const type: TypeFilter = TYPE_FILTERS.some((f) => f.key === typeParam) ? typeParam : 'all'
  const stateParam = (searchParams.get('state') as StateFilter | null) ?? 'all'
  const state: StateFilter = STATE_FILTERS.some((f) => f.key === stateParam) ? stateParam : 'all'
  const query = searchParams.get('q') ?? ''

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const customizationMap = useMemo(() => {
    const map = new Map<string, PageCustomizationSummary>()
    for (const row of customizationQuery.data ?? []) map.set(summaryKey(row.entity_type, row.entity_id), row)
    return map
  }, [customizationQuery.data])

  const entities = useMemo<PageCustomizerRowData[]>(() => {
    const rows: PageCustomizerRowData[] = []
    for (const product of productsQuery.data ?? []) {
      rows.push({
        entityType: 'product',
        entityId: product.id,
        title: product.title,
        isLive: product.status === 'published',
        liveLabel: product.status === 'published' ? 'Live' : product.status === 'archived' ? 'Archived' : 'Draft',
        liveTone: product.status === 'published' ? 'green' : product.status === 'archived' ? 'slate' : 'amber',
      })
    }
    for (const session of sessionsQuery.data ?? []) {
      rows.push({
        entityType: 'session',
        entityId: session.id,
        title: session.title,
        isLive: session.status === 'active',
        liveLabel: session.status === 'active' ? 'Active' : session.status === 'archived' ? 'Archived' : 'Inactive',
        liveTone: session.status === 'active' ? 'green' : session.status === 'archived' ? 'slate' : 'amber',
      })
    }
    return rows.sort((a, b) => a.title.localeCompare(b.title))
  }, [productsQuery.data, sessionsQuery.data])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return entities.filter((row) => {
      if (type !== 'all' && row.entityType !== type) return false
      const summary = customizationMap.get(summaryKey(row.entityType, row.entityId)) ?? null
      if (state === 'published' && summary?.status !== 'published') return false
      if (state === 'draft' && (!summary || summary.status === 'published')) return false
      if (state === 'uncustomized' && summary) return false
      if (!needle) return true
      return row.title.toLowerCase().includes(needle)
    })
  }, [entities, customizationMap, type, state, query])

  const isLoading = productsQuery.isLoading || sessionsQuery.isLoading
  const isError = productsQuery.isError || sessionsQuery.isError || customizationQuery.isError
  const isFetching = productsQuery.isFetching || sessionsQuery.isFetching || customizationQuery.isFetching
  const hasAny = entities.length > 0

  function publicUrlFor(row: PageCustomizerRowData): string | null {
    if (!profile?.username || !row.isLive) return null
    const segment = row.entityType === 'product' ? 'product' : 'session'
    return `/${profile.username}/${segment}/${row.entityId}`
  }

  function retry() {
    void productsQuery.refetch()
    void sessionsQuery.refetch()
    void customizationQuery.refetch()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Page Studio"
        description="Customize the layout and look of a product or session page. Changes stay private until you publish."
      />

      {hasAny ? (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="w-full max-w-sm">
            <FormField
              id="page-studio-search"
              label="Search"
              type="search"
              value={query}
              onChange={(value) => updateParam('q', value || null)}
              placeholder="Search by name"
              aria-label="Search pages"
            />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SlidingTabs
              scrollable
              aria-label="Filter by type"
              selectedKey={type}
              onSelectionChange={(key) => updateParam('type', key === 'all' ? null : key)}
              items={TYPE_FILTERS}
            />
            <SlidingTabs
              scrollable
              aria-label="Filter by state"
              selectedKey={state}
              onSelectionChange={(key) => updateParam('state', key === 'all' ? null : key)}
              items={STATE_FILTERS}
            />
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : isError ? (
        <ErrorState
          title="Couldn't load your pages"
          description="Check your connection and try again."
          isRetrying={isFetching}
          onRetry={retry}
        />
      ) : !hasAny ? (
        <EmptyState
          icon={Package}
          title="Nothing to customize yet"
          description="Create a product or session first, then come back to design its page."
          action={
            <Button className="min-h-11" onPress={() => navigate('/dashboard?view=products')}>
              <Package className="size-4" aria-hidden="true" />
              Go to products
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No pages match your filters"
          description="Try another search, type or state."
          action={
            <Button
              variant="secondary"
              onPress={() => {
                const next = new URLSearchParams(searchParams)
                next.delete('q')
                next.delete('type')
                next.delete('state')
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
            {filtered.length} {filtered.length === 1 ? 'page' : 'pages'}
          </p>
          <ul className="flex flex-col gap-3">
            {filtered.map((row) => (
              <PageCustomizerRow
                key={`${row.entityType}:${row.entityId}`}
                data={row}
                customization={customizationMap.get(summaryKey(row.entityType, row.entityId)) ?? null}
                publicUrl={publicUrlFor(row)}
                onCustomize={() => navigate(`/pages/${row.entityType}/${row.entityId}`)}
              />
            ))}
          </ul>
        </>
      )}

      {!isLoading && !isError && hasAny && !profile?.username ? (
        <p className="flex items-center gap-2 text-xs leading-4 text-muted">
          <Palette className="size-3.5" aria-hidden="true" />
          Set a username in Settings to get a shareable page link.
        </p>
      ) : null}
    </div>
  )
}
