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
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Logo />
        <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
          {loading ? (
            <Skeleton className="h-9 w-28 rounded-full" />
          ) : session ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="hidden sm:inline-flex"
                onPress={() => navigate('/dashboard')}
              >
                Dashboard
              </Button>
              <ProfileMenu />
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onPress={() => navigate('/login')}>
                Log in
              </Button>
              <Button variant="primary" size="sm" onPress={() => navigate('/signup')}>
                Get started
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
