import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { UserX } from 'lucide-react'

interface StorefrontUnavailableProps {
  username?: string | null
}

export function StorefrontUnavailable({ username }: StorefrontUnavailableProps) {
  const navigate = useNavigate()

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
      <span className="inline-flex size-14 items-center justify-center rounded-xl border border-border bg-surface-secondary text-muted shadow-sm">
        <UserX className="size-6" aria-hidden="true" />
      </span>
      <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground">
        This PayPage isn’t available
      </h1>
      <p className="max-w-sm text-sm leading-5 text-muted">
        {username ? (
          <>
            <span className="font-medium text-foreground">@{username}</span> may have changed their
            link, or the page is temporarily hidden.
          </>
        ) : (
          'This link may have changed, or the page is temporarily hidden.'
        )}
      </p>
      <Button variant="primary" className="min-h-11" onPress={() => navigate('/')}>
        Go to PayPage
      </Button>
    </div>
  )
}
