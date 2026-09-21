import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { CalendarClock, Clock } from 'lucide-react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { formatInrWhole } from '../../../lib/format'
import { SlotPicker } from '../components/SlotPicker'
import { StorefrontSkeleton } from '../components/StorefrontSkeleton'
import { StorefrontTheme } from '../components/StorefrontTheme'
import { StorefrontUnavailable } from '../components/StorefrontUnavailable'
import { BackToStorefront, StorefrontMiniHeader } from '../components/StorefrontMiniHeader'
import { StorefrontMerchBadges } from '../components/StorefrontMerchBadges'
import { usePublicSession, usePublicSlots } from '../hooks/usePublicItem'
import { useStorefrontHeader } from '../hooks/useStorefront'
import { usePublicStorefrontRealtime } from '../hooks/useStorefrontRealtime'
import { parseUsernameParam, resolveStorefrontConfig } from '../lib/storefront'
import { storefrontThemeVars } from '../lib/themeVars'
import { isUUID } from '../../../lib/validators'
import { useAuth } from '../../../hooks/useAuth'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'

export function SessionDetailPage() {
  const { username: rawUsername, sessionId: rawSessionId } = useParams()
  const username = parseUsernameParam(rawUsername)
  const sessionId = rawSessionId && isUUID(rawSessionId) ? rawSessionId : null
  const navigate = useNavigate()
  const { user } = useAuth()
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)

  const header = useStorefrontHeader(username)
  const creatorId = header.data?.profile.id ?? null
  usePublicStorefrontRealtime(username, creatorId)
  const sessionQuery = usePublicSession(creatorId, sessionId)
  const session = sessionQuery.data
  const slotsQuery = usePublicSlots(session?.id ?? null)

  useEffect(() => {
    setSelectedSlotId(null)
  }, [session?.id])

  useDocumentTitle(session ? `${session.title} · @${username}` : '@PayPage')

  const slots = slotsQuery.data ?? []
  const isLoading =
    !username ||
    !sessionId ||
    header.isLoading ||
    (Boolean(creatorId) && sessionQuery.isLoading) ||
    (Boolean(session) && slotsQuery.isLoading)
  const isError = header.isError || sessionQuery.isError || slotsQuery.isError

  if (!username || !sessionId) return <StorefrontUnavailable username={username} />

  if (isLoading) return <StorefrontSkeleton />

  if (isError) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn’t load this session"
          description="Something went wrong on our end. Please try again."
          isRetrying={header.isFetching || sessionQuery.isFetching || slotsQuery.isFetching}
          onRetry={() => {
            void header.refetch()
            void sessionQuery.refetch()
            void slotsQuery.refetch()
          }}
        />
      </div>
    )
  }

  const profile = header.data?.profile
  if (!profile || !profile.storefront_visible) {
    return <StorefrontUnavailable username={username} />
  }

  const config = resolveStorefrontConfig(header.data?.config ?? null)

  if (!session) {
    return (
      <StorefrontTheme accentColor={config.accentColor}>
        <div className="page-narrow page-pad-airy">
          <div className="mb-6">
            <BackToStorefront username={username} />
          </div>
          <EmptyState
            icon={CalendarClock}
            title="This session isn’t available"
            description="It may have been deactivated or removed by the creator."
          />
        </div>
      </StorefrontTheme>
    )
  }

  const isOwn = Boolean(user && user.id === creatorId)
  const canContinue = Boolean(selectedSlotId) && !isOwn

  return (
    <StorefrontTheme accentColor={config.accentColor}>
      <div
        style={{ ...storefrontThemeVars(config.theme), background: 'var(--storefront-page-bg)' }}
        className="min-h-screen"
      >
        <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
          <BackToStorefront username={username} />
          <div className="mt-4">
            <StorefrontMiniHeader profile={profile} username={username} accent={config.theme.accent} />
          </div>

          <div className="mt-6 space-y-6">
          <div className="space-y-3">
            <StorefrontMerchBadges featured={session.is_featured} bestseller={session.is_bestseller} />
            <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
              {session.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm leading-5 text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4" aria-hidden="true" />
                {session.duration_minutes} minutes
              </span>
              <span className="text-base font-semibold tabular-nums text-foreground">
                {formatInrWhole(session.price)}
              </span>
            </div>
          </div>

          {session.description?.trim() ? (
            <div className="whitespace-pre-line text-sm leading-6 text-muted">
              {session.description}
            </div>
          ) : null}

          <div className="rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5">
            {slotsQuery.isLoading ? (
              <p className="text-sm leading-5 text-muted" role="status" aria-live="polite">Loading available times…</p>
            ) : slots.length > 0 ? (
              <SlotPicker slots={slots} selectedId={selectedSlotId} onSelect={setSelectedSlotId} />
            ) : (
              <EmptyState
                icon={CalendarClock}
                title="No times available right now"
                description="This creator hasn’t opened any upcoming slots yet. Please check back soon."
                className="border-0 bg-transparent py-8 shadow-none"
              />
            )}
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5">
            <Button
              fullWidth
              size="lg"
              variant="primary"
              className="min-h-12"
              isDisabled={!canContinue}
              aria-describedby="session-continue-hint"
              onPress={() => navigate(`/checkout/session/${session.id}?slot=${selectedSlotId}`)}
            >
              Continue
            </Button>
            {isOwn ? (
              <p id="session-continue-hint" className="mt-2 text-center text-xs leading-4 text-muted" aria-live="polite">
                This is your own session, so you can’t book it. Buyers see this button.
              </p>
            ) : (
              <p id="session-continue-hint" className="mt-2 text-center text-xs leading-4 text-muted" aria-live="polite">
                {selectedSlotId
                  ? 'Secure checkout · Your slot is held once payment is confirmed'
                  : 'Select a time to continue'}
              </p>
            )}
          </div>
        </div>
        </div>
      </div>
    </StorefrontTheme>
  )
}
