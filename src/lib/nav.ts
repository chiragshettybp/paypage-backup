import {
  Banknote,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  LayoutDashboard,
  Package,
  Palette,
  Settings,
  ShoppingBag,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  key: string
  label: string
  to: string
  icon: LucideIcon
  view?: string
}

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
      { key: 'storefront', label: 'Storefront', to: '/dashboard?view=storefront', icon: Palette, view: 'storefront' },
    ],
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
    ],
  },
  {
    label: 'Activity',
    items: [
      { key: 'orders', label: 'Orders', to: '/admin?view=orders', icon: ShoppingBag, view: 'orders' },
      { key: 'bookings', label: 'Bookings', to: '/admin?view=bookings', icon: CalendarCheck, view: 'bookings' },
    ],
  },
  {
    label: 'Money',
    items: [
      { key: 'payments', label: 'Payments', to: '/admin?view=payments', icon: CreditCard, view: 'payments' },
      { key: 'withdrawals', label: 'Withdrawals', to: '/admin?view=withdrawals', icon: Banknote, view: 'withdrawals' },
    ],
  },
  {
    label: 'Settings',
    items: [{ key: 'settings', label: 'Settings', to: '/admin?view=settings', icon: Settings, view: 'settings' }],
  },
]

export const creatorMobileNav: NavItem[] = [
  { key: 'home', label: 'Home', to: '/dashboard', icon: LayoutDashboard },
  { key: 'products', label: 'Products', to: '/dashboard?view=products', icon: Package, view: 'products' },
  { key: 'sessions', label: 'Sessions', to: '/dashboard?view=sessions', icon: CalendarClock, view: 'sessions' },
  { key: 'earnings', label: 'Money', to: '/dashboard?view=earnings', icon: Wallet, view: 'earnings' },
]

export const creatorMoreNav: NavItem[] = [
  { key: 'storefront', label: 'Storefront', to: '/dashboard?view=storefront', icon: Palette, view: 'storefront' },
  { key: 'orders', label: 'Orders', to: '/dashboard?view=orders', icon: ShoppingBag, view: 'orders' },
  { key: 'bookings', label: 'Bookings', to: '/dashboard?view=bookings', icon: CalendarCheck, view: 'bookings' },
  { key: 'withdrawals', label: 'Withdrawals', to: '/dashboard?view=withdrawals', icon: Banknote, view: 'withdrawals' },
  { key: 'settings', label: 'Settings', to: '/dashboard?view=settings', icon: Settings, view: 'settings' },
]

export const adminMobileNav: NavItem[] = [
  { key: 'overview', label: 'Overview', to: '/admin', icon: LayoutDashboard },
  { key: 'creators', label: 'Creators', to: '/admin?view=creators', icon: Users, view: 'creators' },
  { key: 'orders', label: 'Orders', to: '/admin?view=orders', icon: ShoppingBag, view: 'orders' },
  { key: 'withdrawals', label: 'Withdrawals', to: '/admin?view=withdrawals', icon: Banknote, view: 'withdrawals' },
]

export const adminMoreNav: NavItem[] = [
  { key: 'products', label: 'Products', to: '/admin?view=products', icon: Package, view: 'products' },
  { key: 'sessions', label: 'Sessions', to: '/admin?view=sessions', icon: CalendarClock, view: 'sessions' },
  { key: 'bookings', label: 'Bookings', to: '/admin?view=bookings', icon: CalendarCheck, view: 'bookings' },
  { key: 'payments', label: 'Payments', to: '/admin?view=payments', icon: CreditCard, view: 'payments' },
  { key: 'settings', label: 'Settings', to: '/admin?view=settings', icon: Settings, view: 'settings' },
]

export function isNavItemActive(item: NavItem, pathname: string, search: string): boolean {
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
