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

interface StubCopy {
  phase: number
  description: string
}

const ADMIN_PLACEHOLDERS: Record<string, StubCopy> = {
  orders: {
    phase: 8,
    description: 'Full purchase ledger with refunds, commission and fee inspection.',
  },
  bookings: {
    phase: 8,
    description: 'Full booking ledger with cancellations, refunds and fee inspection.',
  },
  payments: {
    phase: 9,
    description: 'Live payment streams from Razorpay and their paired ledger entries.',
  },
  transactions: {
    phase: 10,
    description: 'Immutable double-entry ledger: entries, sources and creator balances.',
  },
  balances: {
    phase: 10,
    description: 'Creator platform balances and hold status.',
  },
  reconciliation: {
    phase: 12,
    description: 'Razorpay + ledger + balance reconciliation runs and drift reports.',
  },
  revenue: {
    phase: 14,
    description: 'Gross revenue breakdown across products, sessions, creators and storefronts.',
  },
  profit: {
    phase: 14,
    description: 'Net profit and platform take after commissions, fees and refunds.',
  },
  audit: {
    phase: 15,
    description: 'Read-only audit log of admin actions and platform events.',
  },
}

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
    case 'settings':
      return (
        <AdminForbiddenGate>
          <AdminSettingsPanel />
        </AdminForbiddenGate>
      )
    default: {
      const copy = ADMIN_PLACEHOLDERS[view] ?? ADMIN_PLACEHOLDERS.overview
      return (
        <AdminForbiddenGate>
          <Placeholder phase={copy.phase} title={viewTitle(view)} description={copy.description} />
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
  }
  return titles[view] ?? 'Admin'
}