import { useSearchParams } from 'react-router-dom'
import { Button, Tabs } from '@heroui/react'
import { CalendarClock, Search } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { Pagination } from '../../finance/components/Pagination'
import { PAGE_SIZE, type BookingScope, type OrderRole } from '../../../lib/api'
import { useBookings } from '../hooks/useBookings'
import { BookingCard } from './BookingCard'

type BookingTab = 'sales' | 'purchases'

const SCOPES: { key: BookingScope; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
  { key: 'all', label: 'All' },
]

const STATUS_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'completed', label: 'Completed' },
  { key: 'pending', label: 'Awaiting payment' },
  { key: 'cancelled', label: 'Cancelled' },
]

export function BookingsView() {
  const [searchParams, setSearchParams] = useSearchParams()

  const tab: BookingTab = searchParams.get('tab') === 'purchases' ? 'purchases' : 'sales'
  const role: OrderRole = tab === 'purchases' ? 'buyer' : 'seller'

  const scopeParam = searchParams.get('scope')
  const scope: BookingScope = SCOPES.some((item) => item.key === scopeParam)
    ? (scopeParam as BookingScope)
    : 'upcoming'

  const statusParam = searchParams.get('status')
  const status = STATUS_FILTERS.some((filter) => filter.key === statusParam) ? statusParam : null
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)

  const { data, isLoading, isError, isFetching, refetch } = useBookings({ role, scope, status, page })
  const bookings = data?.rows ?? []
  const total = data?.total ?? 0

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const hasFilter = scope !== 'upcoming' || status !== null

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bookings"
        description="Your 1:1 session bookings — upcoming, past, and everything in between."
      />

      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <Tabs
          selectedKey={tab}
          onSelectionChange={(key) => updateParams({ tab: String(key), page: null })}
        >
          <Tabs.ListContainer className="overflow-x-auto">
            <Tabs.List aria-label="Booking role">
              <Tabs.Tab id="sales">
                Sales
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="purchases">
                Purchases
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <Tabs
            selectedKey={scope}
            onSelectionChange={(key) => updateParams({ scope: String(key), page: null })}
          >
            <Tabs.ListContainer className="overflow-x-auto">
              <Tabs.List aria-label="Filter bookings by time">
                {SCOPES.map((item) => (
                  <Tabs.Tab key={item.key} id={item.key}>
                    {item.label}
                    <Tabs.Indicator />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>

          <Tabs
            selectedKey={status ?? 'all'}
            onSelectionChange={(key) =>
              updateParams({ status: key === 'all' ? null : String(key), page: null })
            }
          >
            <Tabs.ListContainer className="overflow-x-auto">
              <Tabs.List aria-label="Filter bookings by status">
                {STATUS_FILTERS.map((filter) => (
                  <Tabs.Tab key={filter.key} id={filter.key}>
                    {filter.label}
                    <Tabs.Indicator />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>
        </div>
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : isError ? (
        <ErrorState
          title="We couldn’t load your bookings"
          description="Something went wrong while fetching your bookings. Please try again."
          isRetrying={isFetching}
          onRetry={() => refetch()}
        />
      ) : bookings.length === 0 ? (
        hasFilter ? (
          <EmptyState
            icon={Search}
            title="No bookings match these filters"
            description="Try a different time range or status to see more bookings."
            action={
              <Button
                variant="secondary"
                onPress={() => updateParams({ scope: 'upcoming', status: null, page: null })}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={CalendarClock}
            title={role === 'seller' ? 'No upcoming bookings' : 'No upcoming sessions'}
            description={
              role === 'seller'
                ? 'When someone books one of your sessions, it will appear here.'
                : 'Sessions you book will appear here with their date and time.'
            }
          />
        )
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {bookings.map((booking) => (
              <BookingCard key={booking.id} booking={booking} role={role} />
            ))}
          </ul>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            itemLabel="bookings"
            onPageChange={(next) => updateParams({ page: next === 0 ? null : String(next) })}
          />
        </div>
      )}
    </div>
  )
}
