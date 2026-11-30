import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { CalendarClock, Clock } from 'lucide-react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { SlotPicker } from '../components/SlotPicker'
import { StorefrontSkeleton } from '../components/StorefrontSkeleton'
import { StorefrontTheme } from '../components/StorefrontTheme'
import { PageDetailShell } from '../components/PageDetailShell'
import { StorefrontUnavailable } from '../components/StorefrontUnavailable'
import { BackToStorefront, StorefrontMiniHeader } from '../components/StorefrontMiniHeader'
import { StorefrontMerchBadges } from '../components/StorefrontMerchBadges'
import { PricingLabel } from '../../../components/ui/PricingLabel'
import { usePublicSession, usePublicSlots } from '../hooks/usePublicItem'
import { useStorefrontHeader } from '../hooks/useStorefront'
import { usePublicStorefrontRealtime } from '../hooks/useStorefrontRealtime'
import { usePublishedPageCustomization, useRelatedPublicItems } from '../../pages/hooks/usePublicPage'
import { PageRenderer } from '../../pages/render/PageRenderer'
import { AnimatedBackground } from '../../pages/components/AnimatedBackground'
import { DEFAULT_PAGE_ANIMATION } from '../../pages/lib/animationPresets'
import { StickyPurchaseBar } from '../../pages/components/StickyPurchaseBar'
import { buildPageThemeVars } from '../../pages/lib/tokens'
import { pageDesignTokensFromStorefrontTheme, storefrontThemeVars, withStorefrontColors } from '../lib/themeVars'
import { parseUsernameParam, resolveStorefrontConfig } from '../lib/storefront'
import { formatTime } from '../../../lib/format'
import { isUUID } from '../../../lib/validators'
import { useAuth } from '../../../hooks/useAuth'
import { clipDescription, useSeo } from '../../../lib/seo'
import type { SessionSlot } from '../../../lib/types'

/** The `session-slot-picker` anchor used by the sticky bar to reach the picker. */
const SLOT_PICKER_ID = 'session-slot-picker'

/** "Tue, 14 Oct" — the same day label `groupSlotsByDate` uses for a group. */
function slotDayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

/**
 * The booking control shared by the customised and default layouts: the real
 * slot picker (visible at every size) plus the desktop checkout button. Mobile
 * uses the sticky bar instead — exactly like the product page, where the sticky
 * bar is the mobile CTA and the in-page button is desktop-only.
 */
function SessionBookingControls({
  slots,
  selectedId,
  onSelect,
  isLoading,
  isOwn,
  onContinue,
}: {
  slots: SessionSlot[]
  selectedId: string | null
  onSelect: (id: string) => void
  isLoading: boolean
  isOwn: boolean
  onContinue: () => void
}) {
  const canContinue = Boolean(selectedId) && !isOwn
  return (
    <div className="w-full space-y-4" style={{ textAlign: 'left' }} data-testid="session-booking">
      <div
        id={SLOT_PICKER_ID}
        className="scroll-mt-24 rounded-[var(--page-radius)] border p-4 cq-sm:p-5"
        style={{ borderColor: 'var(--page-border-color)', background: 'var(--page-surface)' }}
      >
        {isLoading ? (
          <p className="text-sm leading-5" role="status" aria-live="polite" style={{ color: 'var(--page-muted)' }}>
            Finding available times…
          </p>
        ) : slots.length > 0 ? (
          <SlotPicker slots={slots} selectedId={selectedId} onSelect={onSelect} />
        ) : (
          <EmptyState
            icon={CalendarClock}
            title="No slots available"
            description="No open slots yet. Check back soon."
            className="border-0 bg-transparent py-8 shadow-none"
          />
        )}
      </div>
      <div className="hidden cq-lg:block">
        <Button
          fullWidth
          size="lg"
          variant="primary"
          className="min-h-12"
          isDisabled={!canContinue}
          aria-describedby="session-continue-hint"
          onPress={onContinue}
        >
          Continue to checkout
        </Button>
        <p
          id="session-continue-hint"
          className="mt-2 text-center text-xs leading-4"
          style={{ color: 'var(--page-muted)' }}
          aria-live="polite"
        >
          {isOwn ? 'Preview only — buyers can book this slot.' : selectedId ? 'Secure checkout' : 'Select a time to continue'}
        </p>
      </div>
    </div>
  )
}

/**
 * The public session page. It mirrors the redesigned digital product page —
 * animated gradient-bar hero, creator header row, full-bleed rounded content
 * card and a sticky bottom bar — but its bottom action books a slot through the
 * existing time selector and checkout flow instead of a product purchase.
 */
export function SessionDetailPage() {
  const { username: rawUsername, sessionId: rawSessionId } = useParams()
  const username = parseUsernameParam(rawUsername)
  const sessionId = rawSessionId && isUUID(rawSessionId) ? rawSessionId : null
  const navigate = useNavigate()
  const { user } = useAuth()
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)
  // Real height of the sticky bar so the page reserves exactly that much space.
  const [barHeight, setBarHeight] = useState(160)

  const header = useStorefrontHeader(username)
  const creatorId = header.data?.profile.id ?? null
  usePublicStorefrontRealtime(username, creatorId)
  const sessionQuery = usePublicSession(creatorId, sessionId)
  const session = sessionQuery.data
  const slotsQuery = usePublicSlots(session?.id ?? null)
  const pageQuery = usePublishedPageCustomization('session', sessionId)
  const published = pageQuery.data?.published_config ?? null
  const wantsRelated = Boolean(published?.sections.some((s) => s.visible && s.type === 'related'))
  const relatedQuery = useRelatedPublicItems(creatorId, 'session', sessionId ?? '', wantsRelated)

  useEffect(() => {
    setSelectedSlotId(null)
  }, [session?.id])

  // A slot can disappear while the page is open (booked elsewhere). If the
  // selected id is no longer in the live list, drop it rather than let the bar
  // keep advertising an unbookable time. The server re-checks on checkout.
  const slots = useMemo(() => slotsQuery.data ?? [], [slotsQuery.data])
  useEffect(() => {
    if (selectedSlotId && !slots.some((slot) => slot.id === selectedSlotId)) {
      setSelectedSlotId(null)
    }
  }, [slots, selectedSlotId])

  useSeo(
    session
      ? {
          title: `${session.title} · @${username}`,
          description: clipDescription(
            session.description ||
              `Book ${session.title} with @${username} on PayPage — ${session.duration_minutes} minutes, 1:1.`,
          ),
          path: `/@${username}/session/${sessionId}`,
        }
      : { noindex: true },
  )

  const selectedSlot = selectedSlotId ? slots.find((slot) => slot.id === selectedSlotId) ?? null : null
  const slotLabel = selectedSlot ? `${slotDayLabel(selectedSlot.start_time)} · ${formatTime(selectedSlot.start_time)}` : null

  // Guide (and keyboard users) to the existing selector without replacing it.
  const scrollToPicker = useCallback(() => {
    const node = document.getElementById(SLOT_PICKER_ID)
    if (!node) return
    const reduce =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
    node.querySelector<HTMLInputElement>('input[type="radio"]')?.focus({ preventScroll: true })
  }, [])

  const isLoading =
    !username ||
    !sessionId ||
    header.isLoading ||
    pageQuery.isLoading ||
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
          description="Check your connection and try again."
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
            description="The creator removed it or made it inactive."
          />
        </div>
      </StorefrontTheme>
    )
  }

  const isOwn = Boolean(user && user.id === creatorId)
  const bookingHint = isOwn
    ? 'Preview only — buyers can book this slot.'
    : selectedSlotId
      ? 'Secure checkout'
      : null
  const checkout = () => navigate(`/checkout/session/${session.id}?slot=${selectedSlotId}`)

  // The sticky bar's third line: the chosen slot plus a way to change it, or a
  // quiet prompt when nothing is chosen yet. Shared by both layouts.
  const slotDetail = (
    <span className="flex items-center gap-2 text-xs leading-5">
      <span className="truncate font-medium text-[color:var(--page-text)]">
        {slotLabel ?? 'No time selected'}
      </span>
      {slotLabel ? (
        <button
          type="button"
          onClick={scrollToPicker}
          className="shrink-0 font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--page-primary)]"
          style={{ color: 'var(--page-primary)' }}
        >
          Change
        </button>
      ) : null}
    </span>
  )

  if (published) {
    // Page studio keeps layout/typography; colours come from the storefront
    // theme so the detail page matches the creator's branded page.
    const themedConfig = { ...published, design: withStorefrontColors(published.design, config.theme) }
    const pageVars = buildPageThemeVars(themedConfig.design)
    // The booking controls ride in the config's cta section so they sit where
    // the creator placed them. That section is `required`, but its visibility
    // can still be toggled off — and the time selector must never disappear — so
    // when it is hidden we render the same controls as a page-level block.
    const ctaVisible = published.sections.some((s) => s.visible && s.type === 'cta')
    const booking = (
      <SessionBookingControls
        slots={slots}
        selectedId={selectedSlotId}
        onSelect={setSelectedSlotId}
        isLoading={slotsQuery.isLoading}
        isOwn={isOwn}
        onContinue={checkout}
      />
    )
    return (
      <PageDetailShell
        username={username}
        profile={profile}
        theme={config.theme}
        accentColor={config.accentColor}
        animation={themedConfig.animation}
        config={themedConfig}
        barHeight={barHeight}
        shellTestId="session-page-shell"
        surfaceTestId="session-content-surface"
        stickyBar={
          <StickyPurchaseBar
            priceFields={session}
            amountLabel="Total"
            detail={slotDetail}
            ctaLabel={selectedSlotId ? 'Continue to checkout' : 'Select a time'}
            note={bookingHint}
            isDisabled={isOwn}
            isPending={false}
            onPurchase={selectedSlotId ? checkout : scrollToPicker}
            themeVars={pageVars}
            onHeightChange={setBarHeight}
          />
        }
      >
        <PageRenderer
          entityType="session"
          entity={session}
          config={themedConfig}
          author={{ name: profile.name, username: profile.username, avatarUrl: profile.avatar_url, bio: profile.bio }}
          mode="public"
          related={relatedQuery.data ?? []}
          hrefForRelated={(item) =>
            `/${username}/${item.entityType === 'product' ? 'product' : 'session'}/${item.id}`
          }
          cta={ctaVisible ? booking : undefined}
        />
        {!ctaVisible ? (
          <div className="mx-auto w-full max-w-5xl px-4 pb-8 cq-sm:px-6 cq-sm:pb-12">{booking}</div>
        ) : null}
      </PageDetailShell>
    )
  }

  const defaultPageVars = buildPageThemeVars(pageDesignTokensFromStorefrontTheme(config.theme))

  return (
    <StorefrontTheme accentColor={config.accentColor}>
      <div
        style={{
          ...storefrontThemeVars(config.theme),
          ...defaultPageVars,
          background: 'var(--storefront-page-bg)',
          paddingBottom: `${barHeight + 8}px`,
        }}
        className="relative isolate min-h-screen"
        data-testid="session-page-shell"
      >
        <div className="relative min-h-[110px] sm:min-h-[120px]">
          <AnimatedBackground
            preset={DEFAULT_PAGE_ANIMATION.preset}
            enabled={DEFAULT_PAGE_ANIMATION.enabled}
            intensity={DEFAULT_PAGE_ANIMATION.intensity}
          />
          <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-[45px] pt-6 sm:px-6 sm:pb-[53px] sm:pt-8">
            <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-3">
              <BackToStorefront username={username} />
              <StorefrontMiniHeader profile={profile} username={username} accent={config.theme.accent} />
            </div>
          </div>
        </div>

        <div className="relative z-20 -mt-10 sm:-mt-12">
          <div className="rounded-t-[1.75rem] bg-surface shadow-[0_-8px_30px_-12px_rgba(0,0,0,0.35)] sm:rounded-t-[2rem]">
            <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
              <div className="space-y-6">
                <div className="space-y-3">
                  <StorefrontMerchBadges featured={session.is_featured} bestseller={session.is_bestseller} variant="image" />
                  <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
                    {session.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm leading-5 text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="size-4" aria-hidden="true" />
                      {session.duration_minutes} minutes
                    </span>
                    <PricingLabel fields={session} showSuggestion />
                  </div>
                </div>

                {session.description?.trim() ? (
                  <div className="whitespace-pre-line text-sm leading-6 text-muted">{session.description}</div>
                ) : null}

                <SessionBookingControls
                  slots={slots}
                  selectedId={selectedSlotId}
                  onSelect={setSelectedSlotId}
                  isLoading={slotsQuery.isLoading}
                  isOwn={isOwn}
                  onContinue={checkout}
                />
              </div>
            </div>
          </div>
        </div>

        <StickyPurchaseBar
          priceFields={session}
          amountLabel="Total"
          detail={slotDetail}
          ctaLabel={selectedSlotId ? 'Continue to checkout' : 'Select a time'}
          note={bookingHint}
          isDisabled={isOwn}
          isPending={false}
          onPurchase={selectedSlotId ? checkout : scrollToPicker}
          themeVars={defaultPageVars}
          onHeightChange={setBarHeight}
        />
      </div>
    </StorefrontTheme>
  )
}
