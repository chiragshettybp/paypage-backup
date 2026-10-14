import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { ArrowUpRight } from 'lucide-react'
import { AppShell } from './AppShell'
import { SupportUnreadBadge } from '../support/SupportUnreadBadge'
import { creatorMobileNav, creatorMoreNav, creatorNavSections } from '../../lib/nav'
import { useAuth } from '../../hooks/useAuth'
import { useCreatorRealtime } from '../../features/finance/hooks/useCreatorRealtime'
import { useStorefrontContentRealtime } from '../../features/storefront/hooks/useStorefrontRealtime'
import { useAutoDMRealtime } from '../../features/autodm/hooks/useAutoDMRealtime'
import { RealtimeNotice } from '../../features/finance/components/RealtimeNotice'

export function CreatorLayout() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  useCreatorRealtime()
  useStorefrontContentRealtime()
  useAutoDMRealtime()
  const viewHref = profile?.username ? `/@${profile.username}` : '/'

  return (
    <>
      <AppShell
        sections={creatorNavSections}
        mobileItems={creatorMobileNav}
        moreItems={creatorMoreNav}
        brandTo="/dashboard"
        headerActions={
          <>
            <Button
              variant='ghost'
              size='md'
              aria-label='Open support'
              className='hidden min-h-11 sm:inline-flex'
              onPress={() => window.dispatchEvent(new CustomEvent('open-support'))}
            >
              Support
              <SupportUnreadBadge />
            </Button>
            <Button
              variant='secondary'
              size='md'
              className='hidden min-h-11 sm:inline-flex'
              onPress={() => navigate(viewHref)}
            >
              View PayPage
              <ArrowUpRight className='size-4' aria-hidden='true' />
            </Button>
          </>
        }
      />
      <RealtimeNotice />
    </>
  )
}




