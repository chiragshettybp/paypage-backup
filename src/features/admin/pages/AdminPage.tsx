import { useSearchParams } from 'react-router-dom'
import { Placeholder } from '../../../pages/Placeholder'
import { WithdrawalsManagement } from '../withdrawals/components/WithdrawalsManagement'

export function AdminPage() {
  const [searchParams] = useSearchParams()
  const view = searchParams.get('view') ?? 'overview'

  switch (view) {
    case 'withdrawals':
      return <WithdrawalsManagement />
    case 'overview':
    default:
      return (
        <Placeholder
          phase={9}
          title="Admin overview"
          description="Platform-wide creator, order and payout management lands here in a later phase. Withdrawal reviews are live under Money → Withdrawals."
        />
      )
  }
}
