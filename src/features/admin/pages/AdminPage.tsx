import { useSearchParams } from 'react-router-dom'
import { Placeholder } from '../../../pages/Placeholder'
import { OverviewPage } from '../overview/pages/OverviewPage'
import { CreatorsPage } from '../creators/pages/CreatorsPage'
import { ProductsPage } from '../catalogue/pages/ProductsPage'
import { SessionsPage } from '../catalogue/pages/SessionsPage'
import { WithdrawalsManagement } from '../withdrawals/components/WithdrawalsManagement'
import { AdminSettingsPanel } from '../settings/components/AdminSettingsPanel'
import { AdminForbiddenGate } from '../components/AdminForbiddenGate'
import { ThemeLibraryPage } from '../themes/pages/ThemeLibraryPage'
import { OrdersPage } from '../commerce/pages/OrdersPage'
import { BookingsPage } from '../commerce/pages/BookingsPage'
import { PaymentsPage } from '../commerce/pages/PaymentsPage'
import { TransactionsPage } from '../finance/pages/TransactionsPage'
import { BalancesPage } from '../finance/pages/BalancesPage'
import { ReconciliationPage } from '../reconciliation/pages/ReconciliationPage'
import { RevenuePage } from '../revenue/pages/RevenuePage'
import { ProfitPage } from '../profit/pages/ProfitPage'
import { AuditLogPage } from '../audit/pages/AuditLogPage'
import { AutoDMRequestsPage } from '../autodm/pages/AutoDMRequestsPage'
import { BenchmarkPage } from '../benchmark/pages/BenchmarkPage'
import { RealtimeSmokePage } from '../smoke/pages/RealtimeSmokePage'
import { ClipsCampaignsPage } from '../clips/pages/ClipsCampaignsPage'
import { SupportInboxPage } from '../support/pages/SupportInboxPage'
import { SupportConfigPage } from '../support/pages/SupportConfigPage'

interface StubCopy {
  description: string
}

const FALLBACK_PLACEHOLDER: StubCopy = {
  description: 'This admin section is not available.',
}

const ADMIN_PLACEHOLDERS: Record<string, StubCopy> = {}

export function AdminPage() {
  const [searchParams] = useSearchParams()
  const view = searchParams.get('view') ?? 'overview'

  switch (view) {
    case 'overview':
      return (
        <AdminForbiddenGate>
          <OverviewPage />
        </AdminForbiddenGate>
      )
    case 'creators':
      return (
        <AdminForbiddenGate>
          <CreatorsPage />
        </AdminForbiddenGate>
      )
    case 'products':
      return (
        <AdminForbiddenGate>
          <ProductsPage />
        </AdminForbiddenGate>
      )
    case 'sessions':
      return (
        <AdminForbiddenGate>
          <SessionsPage />
        </AdminForbiddenGate>
      )
    case 'withdrawals':
      return (
        <AdminForbiddenGate>
          <WithdrawalsManagement />
        </AdminForbiddenGate>
      )
    case 'themes':
      return (
        <AdminForbiddenGate>
          <ThemeLibraryPage />
        </AdminForbiddenGate>
      )
    case 'orders':
      return (
        <AdminForbiddenGate>
          <OrdersPage />
        </AdminForbiddenGate>
      )
    case 'bookings':
      return (
        <AdminForbiddenGate>
          <BookingsPage />
        </AdminForbiddenGate>
      )
    case 'payments':
      return (
        <AdminForbiddenGate>
          <PaymentsPage />
        </AdminForbiddenGate>
      )
    case 'transactions':
      return (
        <AdminForbiddenGate>
          <TransactionsPage />
        </AdminForbiddenGate>
      )
    case 'balances':
      return (
        <AdminForbiddenGate>
          <BalancesPage />
        </AdminForbiddenGate>
      )
    case 'reconciliation':
      return (
        <AdminForbiddenGate>
          <ReconciliationPage />
        </AdminForbiddenGate>
      )
    case 'revenue':
      return (
        <AdminForbiddenGate>
          <RevenuePage />
        </AdminForbiddenGate>
      )
    case 'profit':
      return (
        <AdminForbiddenGate>
          <ProfitPage />
        </AdminForbiddenGate>
      )
    case 'settings':
      return (
        <AdminForbiddenGate>
          <AdminSettingsPanel />
        </AdminForbiddenGate>
      )
    case 'audit':
      return (
        <AdminForbiddenGate>
          <AuditLogPage />
        </AdminForbiddenGate>
      )
    // Same component as /admin/autodm — both entry points render one queue so
    // filters and links behave identically.
    case 'autodm':
      return (
        <AdminForbiddenGate>
          <AutoDMRequestsPage />
        </AdminForbiddenGate>
      )
    case 'clips':
      return (
        <AdminForbiddenGate>
          <ClipsCampaignsPage />
        </AdminForbiddenGate>
      )
    case 'support':
      return (
        <AdminForbiddenGate>
          <SupportInboxPage />
        </AdminForbiddenGate>
      )
    case 'support-config':
      return (
        <AdminForbiddenGate>
          <SupportConfigPage />
        </AdminForbiddenGate>
      )
    default:
      // Dev-only Phase 16 harnesses: unreachable unless the build is a dev
      // build (import.meta.env.DEV is compiled away in production).
      if (import.meta.env.DEV) {
        if (view === 'benchmark') {
          return (
            <AdminForbiddenGate>
              <BenchmarkPage />
            </AdminForbiddenGate>
          )
        }
        if (view === 'smoke') {
          return (
            <AdminForbiddenGate>
              <RealtimeSmokePage />
            </AdminForbiddenGate>
          )
        }
      }

      {
        const copy = ADMIN_PLACEHOLDERS[view] ?? FALLBACK_PLACEHOLDER
        return (
          <AdminForbiddenGate>
            <Placeholder title={viewTitle(view)} description={copy.description} />
          </AdminForbiddenGate>
        )
      }
  }
}

function viewTitle(view: string): string {
  const titles: Record<string, string> = {
    overview: 'Admin overview',
    creators: 'Creators',
    products: 'Products',
    sessions: 'Sessions',
    themes: 'Theme library',
    orders: 'Orders',
    bookings: 'Bookings',
    payments: 'Payments',
    transactions: 'Transactions & Ledger',
    balances: 'Balances',
    reconciliation: 'Reconciliation',
    revenue: 'Revenue',
    profit: 'Profit & take',
    audit: 'Audit log',
    autodm: 'AutoDM access',
    clips: 'Clipping campaigns',
    support: 'Support inbox',
    'support-config': 'Support configuration',
    benchmark: 'Performance harness',
    smoke: 'Realtime smoke tool',
  }
  return titles[view] ?? 'Admin'
}
