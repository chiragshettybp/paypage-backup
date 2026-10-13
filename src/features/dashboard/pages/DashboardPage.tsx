import { useSearchParams } from 'react-router-dom'
import { SettingsPage } from '../../profile/pages/SettingsPage'
import { StorefrontBuilderView } from '../../storefront/builder/StorefrontBuilderView'
import { PageCustomizerHomePage } from '../../pages/pages/PageCustomizerHomePage'
import { ProductsListView } from '../../products/components/ProductsListView'
import { SessionsListView } from '../../sessions/components/SessionsListView'
import { OrdersView } from '../../orders/components/OrdersView'
import { BookingsView } from '../../bookings/components/BookingsView'
import { EarningsView } from '../../earnings/components/EarningsView'
import { WithdrawalsView } from '../../withdrawals/components/WithdrawalsView'
import { DashboardOverview } from '../components/DashboardOverview'
import { ClipsCampaignsPage } from '../../clips/pages/ClipsCampaignsPage'

export function DashboardPage() {
  const [searchParams] = useSearchParams()
  const view = searchParams.get('view') ?? 'overview'

  switch (view) {
    case 'settings':
      return <SettingsPage />
    case 'products':
      return <ProductsListView />
    case 'sessions':
      return <SessionsListView />
    case 'storefront':
      return <StorefrontBuilderView />
    case 'pages':
      return <PageCustomizerHomePage />
    case 'orders':
      return <OrdersView />
    case 'bookings':
      return <BookingsView />
    case 'earnings':
      return <EarningsView />
    case 'withdrawals':
      return <WithdrawalsView />
    case 'clips':
      return <ClipsCampaignsPage />
    case 'overview':
    default:
      return <DashboardOverview />
  }
}
