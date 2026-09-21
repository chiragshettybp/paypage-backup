import { useSearchParams } from 'react-router-dom'
import { Placeholder } from '../../../pages/Placeholder'
import { OverviewPage } from '../overview/pages/OverviewPage'
import { WithdrawalsManagement } from '../withdrawals/components/WithdrawalsManagement'
import { AdminSettingsPanel } from '../settings/components/AdminSettingsPanel'
import { AdminForbiddenGate } from '../components/AdminForbiddenGate'

interface StubCopy {
  phase: number
  description: string
}

const ADMIN_PLACEHOLDERS: Record<string, StubCopy> = {
  overview: {
    phase: 4,
    description:
      'Platform-wide creator, order and payout health lands here. Withdrawal reviews and PIN security are live under Finance and Configuration.',
  },
  creators: {
    phase: 5,
    description: 'Creator directory, approval, suspension and storefront visibility controls.',
  },
  products: {
    phase: 6,
    description: 'Moderation and platform oversight for digital products listed by creators.',
  },
  sessions: {
    phase: 6,
    description: 'Moderation and platform oversight for creator sessions and their slots.',
  },
  themes: {
    phase: 7,
    description: 'Curated storefront theme library and featured-theme controls.',
  },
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
    case 'withdrawals':
      return (
        <AdminForbiddenGate>
          <WithdrawalsManagement />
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