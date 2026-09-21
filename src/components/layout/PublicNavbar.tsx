import { useNavigate } from 'react-router-dom'
import { Button, Skeleton } from '@heroui/react'
import { Logo } from '../ui/Logo'
import { ProfileMenu } from './ProfileMenu'
import { useAuth } from '../../hooks/useAuth'

export function PublicNavbar() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()

  return (
    <header className="sticky top-0 z-30 border-b border-separator bg-surface/90 backdrop-blur">
      <div className="container-marketing flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label="Account" className="flex items-center gap-2">
          {loading ? (
            <Skeleton className="skeleton-wash h-11 w-28 rounded-full" />
          ) : session ? (
            <>
              <Button
                variant="ghost"
                size="md"
                className="hidden min-h-11 sm:inline-flex"
                onPress={() => navigate('/dashboard')}
              >
                Dashboard
              </Button>
              <ProfileMenu />
            </>
          ) : (
            <>
              <Button variant="ghost" size="md" className="hidden min-h-11 sm:inline-flex" onPress={() => navigate('/login')}>
                Log in
              </Button>
              <Button variant="primary" size="md" className="min-h-11" onPress={() => navigate('/signup')}>
                Get started
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
