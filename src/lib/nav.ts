import {
  ArrowLeftRight,
  Banknote,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  LayoutDashboard,
  LayoutTemplate,
  LifeBuoy,
  MessageCircle,
  Package,
  Palette,
  Percent,
  Scale,
  ScrollText,
  Settings,
  ShoppingBag,
  TrendingUp,
  Users,
  Video,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

/* AutoDM is a separate product hosted outside PayPage, reached only after an
   admin approves a creator's access request. The destination itself lives in
   features/autodm/lib/constants.ts and is rendered only by the approved panel
   of /autodm — this nav item is the internal gateway, not the external app. */

interface NavItemBase {
  key: string
  label: string
  icon: LucideIcon
  view?: string
}

/** Internal item. Always has a `to`, so the router owns the destination. */
export interface NavLinkItem extends NavItemBase {
  to: string
  external?: undefined
  action?: undefined
}

/** Action item. Fires an app-level action (e.g. opening the support panel)
 *  instead of navigating — used for tabs that are controls, not routes. */
export interface NavActionItem extends NavItemBase {
  action: 'support'
  to?: undefined
  external?: undefined
}

/** External item. Renders a real anchor that opens a new tab; never routed. */
export interface NavExternalItem extends NavItemBase {
  external: string
  to?: undefined
}

export type NavItem = NavLinkItem | NavExternalItem

export interface NavSection {
  label: string
  items: NavItem[]
}

export const creatorNavSections: NavSection[] = [
  {
    label: '',
    items: [{ key: 'overview', label: 'Overview', to: '/dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Sell',
    items: [
      { key: 'products', label: 'Products', to: '/dashboard?view=products', icon: Package, view: 'products' },
      { key: 'sessions', label: 'Sessions', to: '/dashboard?view=sessions', icon: CalendarClock, view: 'sessions' },
{ key: 'storefront', label: 'Link In Bio', to: '/dashboard?view=storefront', icon: Palette, view: 'storefront' },
      { key: 'pages', label: 'Page Studio', to: '/dashboard?view=pages', icon: LayoutTemplate, view: 'pages' },
    ],
  },
  {
    label: 'Engage',
    items: [{ key: 'autodm', label: 'AutoDM', to: '/autodm', icon: MessageCircle }],
  },
  {
    label: 'Activity',
    items: [
      { key: 'orders', label: 'Orders', to: '/dashboard?view=orders', icon: ShoppingBag, view: 'orders' },
      { key: 'bookings', label: 'Bookings', to: '/dashboard?view=bookings', icon: CalendarCheck, view: 'bookings' },
    ],
  },
  {
    label: 'Money',
    items: [
      { key: 'earnings', label: 'Earnings', to: '/dashboard?view=earnings', icon: Wallet, view: 'earnings' },
      { key: 'withdrawals', label: 'Withdrawals', to: '/dashboard?view=withdrawals', icon: Banknote, view: 'withdrawals' },
      { key: 'clips', label: 'Clips', to: '/dashboard?view=clips', icon: Video, view: 'clips' },
    ],
  },
  {
    label: 'Settings',
    items: [{ key: 'settings', label: 'Settings', to: '/dashboard?view=settings', icon: Settings, view: 'settings' }],
  },
]

export const adminNavSections: NavSection[] = [
  {
    label: '',
    items: [{ key: 'overview', label: 'Overview', to: '/admin', icon: LayoutDashboard }],
  },
  {
    label: 'Platform',
    items: [
      { key: 'creators', label: 'Creators', to: '/admin?view=creators', icon: Users, view: 'creators' },
      { key: 'products', label: 'Products', to: '/admin?view=products', icon: Package, view: 'products' },
      { key: 'sessions', label: 'Sessions', to: '/admin?view=sessions', icon: CalendarClock, view: 'sessions' },
      { key: 'themes', label: 'Theme Library', to: '/admin?view=themes', icon: Palette, view: 'themes' },
      { key: 'clips', label: 'Clipping', to: '/admin?view=clips', icon: Video, view: 'clips' },
      { key: 'autodm', label: 'AutoDM access', to: '/admin?view=autodm', icon: MessageCircle, view: 'autodm' },
      { key: 'support', label: 'Support', to: '/admin?view=support', icon: LifeBuoy, view: 'support' },
    ],
  },
  {
    label: 'Commerce',
    items: [
      { key: 'orders', label: 'Orders', to: '/admin?view=orders', icon: ShoppingBag, view: 'orders' },
      { key: 'bookings', label: 'Bookings', to: '/admin?view=bookings', icon: CalendarCheck, view: 'bookings' },
      { key: 'payments', label: 'Payments', to: '/admin?view=payments', icon: CreditCard, view: 'payments' },
      { key: 'transactions', label: 'Transactions & Ledger', to: '/admin?view=transactions', icon: ArrowLeftRight, view: 'transactions' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { key: 'balances', label: 'Balances', to: '/admin?view=balances', icon: Wallet, view: 'balances' },
      { key: 'withdrawals', label: 'Withdrawals', to: '/admin?view=withdrawals', icon: Banknote, view: 'withdrawals' },
      { key: 'reconciliation', label: 'Reconciliation', to: '/admin?view=reconciliation', icon: Scale, view: 'reconciliation' },
      { key: 'revenue', label: 'Revenue', to: '/admin?view=revenue', icon: TrendingUp, view: 'revenue' },
      { key: 'profit', label: 'Profit', to: '/admin?view=profit', icon: Percent, view: 'profit' },
    ],
  },
  {
    label: 'Configuration',
    items: [{ key: 'settings', label: 'Settings', to: '/admin?view=settings', icon: Settings, view: 'settings' }],
  },
  {
    label: 'Security',
    items: [{ key: 'audit', label: 'Audit Log', to: '/admin?view=audit', icon: ScrollText, view: 'audit' }],
  },
]

export const creatorMobileNav: (NavLinkItem | NavActionItem)[] = [
  { key: 'home', label: 'Home', to: '/dashboard', icon: LayoutDashboard },
  { key: 'products', label: 'Products', to: '/dashboard?view=products', icon: Package, view: 'products' },
  { key: 'sessions', label: 'Sessions', to: '/dashboard?view=sessions', icon: CalendarClock, view: 'sessions' },
  { key: 'earnings', label: 'Money', to: '/dashboard?view=earnings', icon: Wallet, view: 'earnings' },
  { key: 'support', label: 'Support', icon: LifeBuoy, action: 'support' },
]

export const creatorMoreNav: NavItem[] = [
  { key: 'storefront', label: 'Link In Bio', to: '/dashboard?view=storefront', icon: Palette, view: 'storefront' },
  { key: 'pages', label: 'Page Studio', to: '/dashboard?view=pages', icon: LayoutTemplate, view: 'pages' },
  { key: 'autodm', label: 'AutoDM', to: '/autodm', icon: MessageCircle },
  { key: 'orders', label: 'Orders', to: '/dashboard?view=orders', icon: ShoppingBag, view: 'orders' },
  { key: 'bookings', label: 'Bookings', to: '/dashboard?view=bookings', icon: CalendarCheck, view: 'bookings' },
  { key: 'withdrawals', label: 'Withdrawals', to: '/dashboard?view=withdrawals', icon: Banknote, view: 'withdrawals' },
  { key: 'clips', label: 'Clips', to: '/dashboard?view=clips', icon: Video, view: 'clips' },
  { key: 'settings', label: 'Settings', to: '/dashboard?view=settings', icon: Settings, view: 'settings' },
]

export const adminMobileNav: NavLinkItem[] = [
  { key: 'overview', label: 'Overview', to: '/admin', icon: LayoutDashboard },
  { key: 'creators', label: 'Creators', to: '/admin?view=creators', icon: Users, view: 'creators' },
  { key: 'orders', label: 'Orders', to: '/admin?view=orders', icon: ShoppingBag, view: 'orders' },
  { key: 'withdrawals', label: 'Withdrawals', to: '/admin?view=withdrawals', icon: Banknote, view: 'withdrawals' },
]

export const adminMoreNav: NavLinkItem[] = [
  { key: 'clips', label: 'Clipping', to: '/admin?view=clips', icon: Video, view: 'clips' },
  { key: 'autodm', label: 'AutoDM access', to: '/admin?view=autodm', icon: MessageCircle, view: 'autodm' },
  { key: 'support', label: 'Support', to: '/admin?view=support', icon: LifeBuoy, view: 'support' },
  { key: 'products', label: 'Products', to: '/admin?view=products', icon: Package, view: 'products' },
  { key: 'sessions', label: 'Sessions', to: '/admin?view=sessions', icon: CalendarClock, view: 'sessions' },
  { key: 'themes', label: 'Theme Library', to: '/admin?view=themes', icon: Palette, view: 'themes' },
  { key: 'bookings', label: 'Bookings', to: '/admin?view=bookings', icon: CalendarCheck, view: 'bookings' },
  { key: 'payments', label: 'Payments', to: '/admin?view=payments', icon: CreditCard, view: 'payments' },
  { key: 'transactions', label: 'Transactions & Ledger', to: '/admin?view=transactions', icon: ArrowLeftRight, view: 'transactions' },
  { key: 'balances', label: 'Balances', to: '/admin?view=balances', icon: Wallet, view: 'balances' },
  { key: 'reconciliation', label: 'Reconciliation', to: '/admin?view=reconciliation', icon: Scale, view: 'reconciliation' },
  { key: 'revenue', label: 'Revenue', to: '/admin?view=revenue', icon: TrendingUp, view: 'revenue' },
  { key: 'profit', label: 'Profit', to: '/admin?view=profit', icon: Percent, view: 'profit' },
  { key: 'settings', label: 'Settings', to: '/admin?view=settings', icon: Settings, view: 'settings' },
  { key: 'audit', label: 'Audit Log', to: '/admin?view=audit', icon: ScrollText, view: 'audit' },
]

export function isExternalNavItem(item: NavItem): item is NavExternalItem {
  return typeof item.external === 'string'
}

export function isNavItemActive(item: NavItem, pathname: string, search: string): boolean {
  if (!item.to) return false
  const basePath = item.to.split('?')[0]
  const isDashboard = basePath === '/dashboard' || basePath === '/admin'

  if (isDashboard && item.view) {
    if (pathname === `${basePath}/${item.view}` || pathname.startsWith(`${basePath}/${item.view}/`)) {
      return true
    }
  }

  if (pathname !== basePath) return false
  const params = new URLSearchParams(search)
  const currentView = params.get('view') ?? (isDashboard ? 'overview' : null)
  const targetView = item.view ?? 'overview'
  return currentView === targetView
}

