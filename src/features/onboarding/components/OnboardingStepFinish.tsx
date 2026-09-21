import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@heroui/react'
import { Check, Copy, ExternalLink, PartyPopper } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { publicUrl } from '../../../lib/format'

export function OnboardingStepFinish() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [copied, setCopied] = useState(false)

  const username = profile?.username ?? ''
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const url = username ? `${origin}/@${username}` : ''

  const handleCopy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.danger('Could not copy the link. Please copy it manually.')
    }
  }

  return (
    <div className="space-y-6 text-center">
      <span className="mx-auto inline-flex size-16 items-center justify-center rounded-full bg-success-soft">
        <PartyPopper className="size-7 text-success" aria-hidden="true" />
      </span>

      <div className="space-y-1">
        <h1 className="text-xl font-bold leading-7 tracking-tight text-foreground">Your PayPage is ready 🎉</h1>
        <p className="text-sm text-muted">
          Share this link in your bio and start selling your products and sessions.
        </p>
      </div>

      {url ? (
        <div className="rounded-xl border border-border bg-surface-secondary p-4 shadow-sm">
          <p className="text-xs font-medium uppercase leading-4 tracking-wider text-muted">Your PayPage link</p>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
            <span className="min-w-0 truncate text-sm font-semibold leading-5 text-foreground">{url}</span>
            <Button
              isIconOnly
              size="md"
              variant="ghost"
              className="min-h-11 min-w-11 shrink-0"
              aria-label="Copy PayPage link"
              onPress={handleCopy}
            >
              {copied ? (
                <Check className="size-4 text-success" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button variant="primary" className="min-h-11" onPress={() => navigate('/dashboard')}>
          Go to Dashboard
        </Button>
        {username ? (
          <Button variant="secondary" className="min-h-11" onPress={() => navigate(publicUrl(username))}>
            <ExternalLink className="size-4" aria-hidden="true" />
            View my PayPage
          </Button>
        ) : null}
      </div>
    </div>
  )
}
