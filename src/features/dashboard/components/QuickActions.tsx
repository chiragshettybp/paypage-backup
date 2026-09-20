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
      <Button size="md" className="min-h-10" onPress={() => navigate('/dashboard/products/new')}>
        <PackagePlus className="size-4" aria-hidden="true" />
        New product
      </Button>
      <Button size="md" variant="secondary" className="min-h-10" onPress={() => navigate('/dashboard/sessions/new')}>
        <CalendarPlus className="size-4" aria-hidden="true" />
        New session
      </Button>
      <Button
        size="md"
        variant="tertiary"
        className="min-h-10"
        isDisabled={!viewHref}
        onPress={() => viewHref && navigate(viewHref)}
      >
        View PayPage
        <ArrowUpRight className="size-4" aria-hidden="true" />
      </Button>
      <Button size="md" variant="tertiary" className="min-h-10" onPress={() => navigate('/dashboard?view=withdrawals')}>
        <Banknote className="size-4" aria-hidden="true" />
        Withdraw
      </Button>
    </div>
  )
}
