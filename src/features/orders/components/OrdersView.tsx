import { useSearchParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { Receipt, Search, ShoppingBag } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { SlidingTabs } from '../../../components/ui/SlidingTabs'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { Pagination } from '../../finance/components/Pagination'
import { PAGE_SIZE, type OrderRole } from '../../../lib/api'
import { useOrders } from '../hooks/useOrders'
import { OrderCard } from './OrderCard'

type OrderTab = 'sales' | 'purchases'

const STATUS_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'pending', label: 'Awaiting payment' },
  { key: 'refunded', label: 'Refunded' },
  { key: 'failed', label: 'Failed' },
]

export function OrdersView() {
  const [searchParams, setSearchParams] = useSearchParams()

  const tab: OrderTab = searchParams.get('tab') === 'purchases' ? 'purchases' : 'sales'
  const role: OrderRole = tab === 'purchases' ? 'buyer' : 'seller'
  const statusParam = searchParams.get('status')
  const status = STATUS_FILTERS.some((filter) => filter.key === statusParam) ? statusParam : null
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)

  const { data, isLoading, isError, isFetching, refetch } = useOrders({ role, status, page })
  const orders = data?.rows ?? []
  const total = data?.total ?? 0

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        description="Every digital product sale you’ve made — and every product you’ve bought."
      />

      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <SlidingTabs
          scrollable
          aria-label="Order role"
          selectedKey={tab}
          onSelectionChange={(key) => updateParams({ tab: key, page: null })}
          items={[
            { key: 'sales', label: 'Sales' },
            { key: 'purchases', label: 'Purchases' },
          ]}
        />

        <SlidingTabs
          scrollable
          aria-label="Filter orders by status"
          selectedKey={status ?? 'all'}
          onSelectionChange={(key) =>
            updateParams({ status: key === 'all' ? null : key, page: null })
          }
          items={STATUS_FILTERS}
        />
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : isError ? (
        <ErrorState
          title="We couldn’t load your orders"
          description="Something went wrong while fetching your orders. Please try again."
          isRetrying={isFetching}
          onRetry={() => refetch()}
        />
      ) : orders.length === 0 ? (
        status ? (
          <EmptyState
            icon={Search}
            title="No orders match this filter"
            description="Try a different status to see more orders."
            action={
              <Button
                variant="secondary"
                onPress={() => updateParams({ status: null, page: null })}
              >
                Clear filters
              </Button>
            }
          />
        ) : role === 'seller' ? (
          <EmptyState
            icon={Receipt}
            title="No sales yet"
            description="When someone buys one of your digital products, the order will appear here."
          />
        ) : (
          <EmptyState
            icon={ShoppingBag}
            title="You haven’t bought anything yet"
            description="Digital products you purchase will appear here, ready to download any time."
          />
        )
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} role={role} />
            ))}
          </ul>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            itemLabel="orders"
            onPageChange={(next) => updateParams({ page: next === 0 ? null : String(next) })}
          />
        </div>
      )}
    </div>
  )
}
