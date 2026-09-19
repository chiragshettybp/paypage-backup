import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { ArrowUpRight, Banknote, CalendarPlus, PackagePlus } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'

export function QuickActions() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const viewHref = profile?.username ? `/@${profile.username}` : undefined

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onPress={() => navigate('/dashboard/products/new')}>
        <PackagePlus className="size-4" aria-hidden="true" />
        New product
      </Button>
      <Button size="sm" variant="secondary" onPress={() => navigate('/dashboard/sessions/new')}>
        <CalendarPlus className="size-4" aria-hidden="true" />
        New session
      </Button>
      <Button
        size="sm"
        variant="tertiary"
        isDisabled={!viewHref}
        onPress={() => viewHref && navigate(viewHref)}
      >
        View PayPage
        <ArrowUpRight className="size-4" aria-hidden="true" />
      </Button>
      <Button size="sm" variant="tertiary" onPress={() => navigate('/dashboard?view=withdrawals')}>
        <Banknote className="size-4" aria-hidden="true" />
        Withdraw
      </Button>
    </div>
  )
}
