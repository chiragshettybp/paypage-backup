import { useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Drawer } from '@heroui/react'
import { Menu, MoreHorizontal } from 'lucide-react'
import { Logo } from '../ui/Logo'
import { ProfileMenu } from './ProfileMenu'
import { OfflineBanner } from '../ui/OfflineBanner'
import { VerifyEmailNotice } from '../../features/auth/components/VerifyEmailNotice'
import { isNavItemActive, type NavItem, type NavSection } from '../../lib/nav'
import { cn } from '../../lib/utils'

function useIsActive() {
  const location = useLocation()
  return (item: NavItem) => isNavItemActive(item, location.pathname, location.search)
}

function SidebarNav({ sections, onNavigate }: { sections: NavSection[]; onNavigate?: () => void }) {
  const isActive = useIsActive()
  return (
    <nav aria-label="Primary" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
      {sections.map((section, index) => (
        <div key={section.label || `section-${index}`} className="space-y-1">
          {section.label ? (
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-muted">{section.label}</p>
          ) : null}
          {section.items.map((item) => {
            const active = isActive(item)
            const Icon = item.icon
            return (
              <Link
                key={item.key}
                to={item.to}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1',
                  active
                    ? 'bg-accent-soft text-accent-soft-foreground'
                    : 'text-muted hover:bg-surface-secondary hover:text-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

function BottomNav({ items, onMore }: { items: NavItem[]; onMore: () => void }) {
  const isActive = useIsActive()
  return (
    <nav
      aria-label="Primary mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-separator bg-surface/95 backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg items-stretch justify-between px-2 pb-[env(safe-area-inset-bottom)]">
        {items.map((item) => {
          const active = isActive(item)
          const Icon = item.icon
          return (
            <li key={item.key} className="flex-1">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium',
                  active ? 'text-accent' : 'text-muted',
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          )
        })}
        <li className="flex-1">
          <button
            type="button"
            onClick={onMore}
            className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium text-muted"
          >
            <MoreHorizontal className="size-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </li>
      </ul>
    </nav>
  )
}

interface AppShellProps {
  sections: NavSection[]
  mobileItems: NavItem[]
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

  return (
    <div className="min-h-screen bg-background">
      <OfflineBanner />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-separator bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Logo to={brandTo} />
        </div>
        <SidebarNav sections={sections} />
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-separator bg-surface/90 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex size-10 items-center justify-center rounded-xl text-foreground hover:bg-surface-secondary lg:hidden"
          >
            <Menu className="size-5" aria-hidden="true" />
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

        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12">
          <Outlet />
        </main>
      </div>

      <BottomNav items={mobileItems} onMore={() => setMoreOpen(true)} />

      <Drawer isOpen={navOpen} onOpenChange={setNavOpen}>
        <Drawer.Backdrop>
          <Drawer.Content placement="left" className="w-72 max-w-[85vw]">
            <Drawer.Dialog aria-label="Navigation">
              <Drawer.Header>
                <Logo to={brandTo} />
              </Drawer.Header>
              <Drawer.Body className="px-1">
                <SidebarNav sections={sections} onNavigate={() => setNavOpen(false)} />
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <Drawer isOpen={moreOpen} onOpenChange={setMoreOpen}>
        <Drawer.Backdrop>
          <Drawer.Content placement="bottom" className="max-h-[80vh]">
            <Drawer.Handle />
            <Drawer.Dialog aria-label={moreTitle}>
              <Drawer.Header>
                <Drawer.Heading>{moreTitle}</Drawer.Heading>
              </Drawer.Header>
              <Drawer.Body>
                <nav aria-label="More" className="space-y-1">
                  {moreItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <Link
                        key={item.key}
                        to={item.to}
                        onClick={() => setMoreOpen(false)}
                        className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-foreground hover:bg-surface-secondary"
                      >
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                        {item.label}
                      </Link>
                    )
                  })}
                </nav>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  )
}
