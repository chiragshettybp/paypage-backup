import { useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Drawer } from '@heroui/react'
import { ArrowUpRight, Menu, MoreHorizontal, X } from 'lucide-react'
import { Logo } from '../ui/Logo'
import { ProfileMenu } from './ProfileMenu'
import { SupportUnreadDot } from '../support/SupportUnreadBadge'
import { VerifyEmailNotice } from '../../features/auth/components/VerifyEmailNotice'
import { isExternalNavItem, isNavItemActive, type NavActionItem, type NavItem, type NavLinkItem, type NavSection } from '../../lib/nav'
import { cn } from '../../lib/utils'
import { useSeo } from '../../lib/seo'

function useIsActive() {
  const location = useLocation()
  return (item: NavItem) => isNavItemActive(item, location.pathname, location.search)
}

/* External items (e.g. AutoDM) leave the app, so they render a real anchor
   instead of a router Link: new tab, no opener, no referrer. The trailing
   arrow mirrors the "View PayPage" affordance and the screen-reader hint
   removes the surprise of a new tab. */
function ExternalNavGlyph({ className }: { className?: string }) {
  return (
    <>
      <ArrowUpRight className={className} strokeWidth={2} aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </>
  )
}

function SidebarNav({
  sections,
  onNavigate,
  compact = false,
}: {
  sections: NavSection[]
  onNavigate?: () => void
  compact?: boolean
}) {
  const isActive = useIsActive()
  return (
    <nav
      aria-label="Primary"
      className={cn('flex-1 space-y-5 overflow-y-auto', compact ? 'space-y-4 px-0 py-1' : 'px-3 py-4')}
    >
      {(sections ?? []).map((section, index) => (
        <div key={section.label || `section-${index}`} className="space-y-0.5">
          {section.label ? (
            <p className="px-3 pb-1 text-xs font-semibold uppercase leading-4 tracking-wider text-muted">
              {section.label}
            </p>
          ) : null}
          {section.items.map((item) => {
            const Icon = item.icon
            if (isExternalNavItem(item)) {
              return (
                <a
                  key={item.key}
                  href={item.external}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onNavigate}
                  className={cn(
                    'flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm leading-5 transition-[background-color,color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[var(--press-subtle)] motion-reduce:transform-none',
                    'font-medium text-muted hover:bg-surface-secondary hover:text-foreground',
                  )}
                >
                  <Icon className="size-4.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                  <ExternalNavGlyph className="ml-auto size-3.5 shrink-0 opacity-70" />
                </a>
              )
            }
            const active = isActive(item)
            return (
              <Link
                key={item.key}
                to={item.to}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm leading-5 transition-[background-color,color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[var(--press-subtle)] motion-reduce:transform-none',
                  active
                    ? 'bg-accent-soft font-semibold text-accent-soft-foreground'
                    : 'font-medium text-muted hover:bg-surface-secondary hover:text-foreground',
                )}
              >
                <Icon className="size-4.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

function BottomNav({
  items,
  onMore,
  moreActive,
}: {
  items: (NavLinkItem | NavActionItem)[]
  onMore: () => void
  moreActive: boolean
}) {
  const isActive = useIsActive()
  return (
    <nav
      aria-label="Primary mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-separator bg-surface/95 backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg items-stretch justify-between px-3 pb-[env(safe-area-inset-bottom)] pt-1.5">
        {(items ?? []).map((item) => {
          const Icon = item.icon
          const tabClass =
            'flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-xs leading-4 transition-[color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[var(--press-strong)] motion-reduce:transform-none font-medium text-muted'
          const pillClass =
            'flex h-6 min-w-12 items-center justify-center rounded-full px-4 transition-colors duration-[var(--motion-fast)] bg-transparent'
          if (item.action === 'support') {
            return (
              <li key={item.key} className="flex-1">
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-support'))}
                  aria-label="Open support"
                  className={cn(tabClass, 'relative')}
                >
                  <span className={cn(pillClass, 'relative')}>
                    <Icon className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
                    <SupportUnreadDot className="absolute right-3 top-0.5" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              </li>
            )
          }
          const active = isActive(item)
          return (
            <li key={item.key} className="flex-1">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-xs leading-4 transition-[color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[var(--press-strong)] motion-reduce:transform-none',
                  active ? 'font-semibold text-foreground' : 'font-medium text-muted',
                )}
              >
                <span
                  className={cn(
                    'flex h-6 min-w-12 items-center justify-center rounded-full px-4 transition-colors duration-[var(--motion-fast)]',
                    active ? 'bg-accent-soft text-accent-soft-foreground' : 'bg-transparent',
                  )}
                >
                  <Icon className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          )
        })}
        <li className="flex-1">
          <button
            type="button"
            onClick={onMore}
            aria-expanded={moreActive}
            aria-haspopup="dialog"
            className={cn(
              'flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-xs leading-4 transition-[color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[var(--press-strong)] motion-reduce:transform-none',
              moreActive ? 'font-semibold text-foreground' : 'font-medium text-muted',
            )}
          >
            <span
              className={cn(
                'flex h-6 min-w-12 items-center justify-center rounded-full px-4 transition-colors duration-[var(--motion-fast)]',
                moreActive ? 'bg-accent-soft text-accent-soft-foreground' : 'bg-transparent',
              )}
            >
              <MoreHorizontal className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span>More</span>
          </button>
        </li>
      </ul>
    </nav>
  )
}

function MoreSheetNav({ items, onNavigate }: { items: NavItem[]; onNavigate: () => void }) {
  const isActive = useIsActive()
  return (
    <nav aria-label="More" className="space-y-0.5">
      {(items ?? []).map((item) => {
        const Icon = item.icon
        if (isExternalNavItem(item)) {
          return (
            <a
              key={item.key}
              href={item.external}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onNavigate}
              className={cn(
                'group flex min-h-12 items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm leading-5 transition-[background-color,color,translate,scale] duration-[var(--motion-fast)] ease-[var(--motion-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:translate-x-0.5 active:scale-[var(--press-subtle)] motion-reduce:transition-none',
                'font-medium text-foreground hover:bg-surface-secondary',
              )}
            >
              <Icon className="size-4.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
              {item.label}
              <ExternalNavGlyph className="ml-auto size-3.5 shrink-0 text-muted opacity-70" />
            </a>
          )
        }
        const active = isActive(item)
        return (
          <Link
            key={item.key}
            to={item.to}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'group flex min-h-12 items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm leading-5 transition-[background-color,color,translate,scale] duration-[var(--motion-fast)] ease-[var(--motion-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:translate-x-0.5 active:scale-[var(--press-subtle)] motion-reduce:transition-none',
              active
                ? 'bg-accent-soft font-semibold text-accent-soft-foreground'
                : 'font-medium text-foreground hover:bg-surface-secondary',
            )}
          >
            <Icon
              className={cn(
                'size-4.5 shrink-0 transition-transform duration-[var(--motion-fast)] ease-[var(--motion-ease)] group-active:scale-110 motion-reduce:transition-none',
                active ? undefined : 'text-muted',
              )}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}

interface AppShellProps {
  sections: NavSection[]
  mobileItems: (NavLinkItem | NavActionItem)[]
  moreItems: NavItem[]
  brandTo: string
  headerActions?: ReactNode
  moreTitle?: string
}

export function AppShell({
  sections,
  mobileItems,
  moreItems,
  brandTo,
  headerActions,
  moreTitle = 'More',
}: AppShellProps) {
  const [navOpen, setNavOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  // Authenticated dashboard/admin shell — never indexed.
  useSeo({ noindex: true })

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-separator bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Logo to={brandTo} />
        </div>
        <SidebarNav sections={sections} />
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-separator bg-surface/90 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex size-11 items-center justify-center rounded-xl text-foreground transition-colors duration-[var(--motion-fast)] hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:hidden"
          >
            <Menu className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <div className="lg:hidden">
            <Logo to={brandTo} showWordmark={false} />
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-2">
            {headerActions}
            <ProfileMenu />
          </div>
        </header>

        <VerifyEmailNotice />

        <main id="main-content" tabIndex={-1} className="shell-main">
          <Outlet />
        </main>
      </div>

      <BottomNav items={mobileItems} onMore={() => setMoreOpen(true)} moreActive={moreOpen} />

      <Drawer isOpen={navOpen} onOpenChange={setNavOpen}>
        <Drawer.Backdrop>
          <Drawer.Content placement="left">
            <Drawer.Dialog aria-label="Navigation" className="drawer__dialog--app-nav">
              <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-separator pl-5 pr-2">
                <Logo to={brandTo} size="sm" />
                <Drawer.CloseTrigger
                  aria-label="Close navigation menu"
                  className="inline-flex size-10 items-center justify-center rounded-lg text-muted transition-colors duration-[var(--motion-fast)] hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[var(--press-strong)]"
                >
                  <X className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2">
                <SidebarNav compact sections={sections} onNavigate={() => setNavOpen(false)} />
              </div>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <Drawer isOpen={moreOpen} onOpenChange={setMoreOpen}>
        <Drawer.Backdrop className="more-sheet-backdrop">
          <Drawer.Content placement="bottom">
            <Drawer.Dialog aria-label={moreTitle}>
              <Drawer.Handle />
              <Drawer.Header>
                <div className="flex items-center justify-between gap-3">
                  <Drawer.Heading>{moreTitle}</Drawer.Heading>
                  <Drawer.CloseTrigger
                    aria-label={`Close ${moreTitle}`}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-[background-color,color,scale] duration-[var(--motion-fast)] ease-[var(--motion-ease)] hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.92] motion-reduce:transition-none"
                  >
                    <X className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
                  </Drawer.CloseTrigger>
                </div>
              </Drawer.Header>
              <Drawer.Body>
                <MoreSheetNav items={moreItems} onNavigate={() => setMoreOpen(false)} />
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  )
}
