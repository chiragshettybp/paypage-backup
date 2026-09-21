import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Tabs } from '@heroui/react'
import { CalendarClock, CalendarPlus, Search } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { FormField } from '../../../components/ui/FormField'
import { useMySessions } from '../hooks/useSessionMutations'
import { SessionRow } from './SessionRow'
import type { SessionStatus } from '../../../lib/types'

type StatusFilter = 'all' | SessionStatus

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'inactive', label: 'Inactive' },
  { key: 'archived', label: 'Archived' },
]

export function SessionsListView() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data, isLoading, isError, isFetching, refetch } = useMySessions()

  const statusParam = (searchParams.get('status') as StatusFilter | null) ?? 'all'
  const status: StatusFilter = FILTERS.some((filter) => filter.key === statusParam) ? statusParam : 'all'
  const query = searchParams.get('q') ?? ''

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const sessions = useMemo(() => data ?? [], [data])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return sessions.filter((session) => {
      if (status !== 'all' && session.status !== status) return false
      if (!needle) return true
      return (
        session.title.toLowerCase().includes(needle) ||
        (session.description ?? '').toLowerCase().includes(needle)
      )
    })
  }, [sessions, status, query])

  const hasAny = sessions.length > 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sessions"
        description="Offer 1:1 time and manage the slots people can book."
        actions={
          <Button className="min-h-11" onPress={() => navigate('/dashboard/sessions/new')}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Create session
          </Button>
        }
      />

      {hasAny ? (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="w-full max-w-sm">
            <FormField
              id="session-search"
              label="Search"
              type="search"
              value={query}
              onChange={(value) => updateParam('q', value || null)}
              placeholder="Search by title…"
              aria-label="Search sessions"
            />
          </div>
          <Tabs
            selectedKey={status}
            onSelectionChange={(key) => updateParam('status', key === 'all' ? null : String(key))}
          >
            <Tabs.ListContainer className="overflow-x-auto">
              <Tabs.List aria-label="Filter sessions by status">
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
          title="We couldn’t load your sessions"
          description="Something went wrong while fetching your sessions. Please try again."
          isRetrying={isFetching}
          onRetry={() => refetch()}
        />
      ) : !hasAny ? (
        <EmptyState
          icon={CalendarClock}
          title="You haven’t created a 1:1 Session yet."
          description="Set a duration and price, add your available times, and let people book you."
          action={
            <Button onPress={() => navigate('/dashboard/sessions/new')}>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Create session
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No sessions match your filters"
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
            {filtered.length} {filtered.length === 1 ? 'session' : 'sessions'}
          </p>
          <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {filtered.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
