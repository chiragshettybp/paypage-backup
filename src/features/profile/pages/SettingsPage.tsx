import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { cn } from '../../../lib/utils'
import { AccountSection } from '../components/AccountSection'
import { PayPageSection } from '../components/PayPageSection'
import { PayoutDetailsSection } from '../components/PayoutDetailsSection'
import { ProfileSection } from '../components/ProfileSection'
import { SocialLinksSection } from '../components/SocialLinksSection'

const TABS = [
  { id: 'profile', label: 'Profile' },
  { id: 'paypage', label: 'PayPage' },
  { id: 'social', label: 'Social links' },
  { id: 'payout', label: 'Payout details' },
  { id: 'account', label: 'Account' },
] as const

type TabId = (typeof TABS)[number]['id']

function isTabId(value: string | null): value is TabId {
  return TABS.some((tab) => tab.id === value)
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const SECTION_COMPONENTS: Record<TabId, () => ReactNode> = {
  profile: () => <ProfileSection />,
  paypage: () => <PayPageSection />,
  social: () => <SocialLinksSection />,
  payout: () => <PayoutDetailsSection />,
  account: () => <AccountSection />,
}

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const requested = searchParams.get('tab')
  const activeTab: TabId = isTabId(requested) ? requested : 'profile'

  const trackRef = useRef<HTMLDivElement>(null)
  const pillRefs = useRef<Map<TabId, HTMLButtonElement>>(new Map())
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const updateScrollFlags = () => {
    const track = trackRef.current
    if (!track) return
    const { scrollLeft, scrollWidth, clientWidth } = track
    setCanScrollLeft(scrollLeft > 1)
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 1)
  }

  useEffect(() => {
    updateScrollFlags()
    const track = trackRef.current
    if (!track) return
    track.addEventListener('scroll', updateScrollFlags, { passive: true })
    window.addEventListener('resize', updateScrollFlags)
    return () => {
      track.removeEventListener('scroll', updateScrollFlags)
      window.removeEventListener('resize', updateScrollFlags)
    }
  }, [])

  const scrollTrack = (direction: 1 | -1) => {
    const track = trackRef.current
    if (!track) return
    const pills = Array.from(track.querySelectorAll<HTMLButtonElement>('[data-settings-pill]'))
    if (pills.length === 0) return
    const trackRect = track.getBoundingClientRect()
    const edge = direction === 1 ? trackRect.right : trackRect.left
    const ordered = direction === 1 ? pills : [...pills].reverse()
    const candidate = ordered.find((pill) => {
      const rect = pill.getBoundingClientRect()
      return direction === 1 ? rect.right > edge + 2 : rect.left < edge - 2
    })
    if (!candidate) return
    const activity = prefersReducedMotion() ? 'auto' : 'smooth'
    const rect = candidate.getBoundingClientRect()
    const delta = (direction === 1 ? rect.right - edge : rect.left - edge) + direction * 8
    track.scrollBy({ left: delta, behavior: activity })
  }

  useEffect(() => {
    const pill = pillRefs.current.get(activeTab)
    const track = trackRef.current
    if (!pill || !track) return
    const trackRect = track.getBoundingClientRect()
    const pillRect = pill.getBoundingClientRect()
    if (pillRect.left >= trackRect.left && pillRect.right <= trackRect.right) return
    pill.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    })
  }, [activeTab])

  const handleTabChange = (key: TabId) => {
    const next = new URLSearchParams(searchParams)
    next.set('view', 'settings')
    next.set('tab', key)
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your profile, public PayPage, payout details and account."
      />

      <nav
        aria-label="Settings sections"
        className="flex items-center gap-1 rounded-xl border border-border bg-surface p-1.5 shadow-sm"
      >
        <button
          type="button"
          aria-label="Scroll settings sections backward"
          disabled={!canScrollLeft}
          onClick={() => scrollTrack(-1)}
          className="press-strong transition-standard inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-30 motion-reduce:transform-none"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>

        <div
          ref={trackRef}
          role="tablist"
          aria-label="Settings sections"
          className="no-scrollbar flex w-full min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain py-0.5"
        >
          {TABS.map((tab) => {
            const selected = tab.id === activeTab
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (el) pillRefs.current.set(tab.id, el)
                  else pillRefs.current.delete(tab.id)
                }}
                type="button"
                role="tab"
                id={`settings-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`settings-panel-${tab.id}`}
                data-settings-pill
                onClick={() => handleTabChange(tab.id)}
                className={cn(
                  'press-subtle transition-standard inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-lg px-4 text-sm leading-5 tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transform-none',
                  selected
                    ? 'bg-brand-500 font-semibold text-brand-950 shadow-xs'
                    : 'font-medium text-muted hover:bg-surface-secondary hover:text-foreground',
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          aria-label="Scroll settings sections forward"
          disabled={!canScrollRight}
          onClick={() => scrollTrack(1)}
          className="press-strong transition-standard inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-30 motion-reduce:transform-none"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </nav>

      {TABS.map((tab) => {
        const selected = tab.id === activeTab
        return (
          <div
            key={tab.id}
            id={`settings-panel-${tab.id}`}
            role="tabpanel"
            aria-labelledby={`settings-tab-${tab.id}`}
            aria-hidden={!selected}
            className={cn('min-w-0', selected ? 'fade-up' : 'hidden')}
          >
            {SECTION_COMPONENTS[tab.id]()}
          </div>
        )
      })}
    </div>
  )
}