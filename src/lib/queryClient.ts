import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        const status = (error as { status?: number; code?: string } | null)?.status
        const code = (error as { code?: string } | null)?.code
        if (status === 401 || status === 403 || status === 404) return false
        if (code === 'PGRST116') return false
        return failureCount < 2
      },
    },
    mutations: {
      retry: 0,
    },
  },
})

export const queryKeys = {
  profile: (userId: string | null) => ['profile', userId] as const,
  settings: ['settings'] as const,
  overview: (userId: string | null) => ['overview', userId] as const,
  products: (userId: string | null) => ['products', userId] as const,
  product: (id: string, userId: string | null) => ['product', id, userId] as const,
  sessions: (userId: string | null) => ['sessions', userId] as const,
  session: (id: string, userId: string | null) => ['session', id, userId] as const,
  slots: (sessionId: string | null) => ['slots', sessionId] as const,
  orders: (userId: string | null, role: string = 'seller', status: string = 'all', page = 0) =>
    ['orders', userId, role, status, page] as const,
  bookings: (
    userId: string | null,
    role: string = 'seller',
    scope: string = 'all',
    status: string = 'all',
    page = 0,
  ) => ['bookings', userId, role, scope, status, page] as const,
  balance: (userId: string | null) => ['balance', userId] as const,
  transactions: (userId: string | null) => ['transactions', userId] as const,
  withdrawals: (userId: string | null) => ['withdrawals', userId] as const,
  adminWithdrawals: (status: string, page: number) => ['admin-withdrawals', status, page] as const,
  adminWithdrawalStats: ['admin-withdrawal-stats'] as const,
  adminOverview: (from: string, to: string) => ['admin-overview', from, to] as const,
  adminPinStatus: ['admin-pin-status'] as const,
  storefront: (username: string) => ['storefront', username] as const,
  storefrontHeader: (username: string) => ['storefront-header', username] as const,
  myStorefront: (userId: string | null) => ['my-storefront', userId] as const,
  testimonials: (creatorId: string | null) => ['testimonials', creatorId] as const,
  faq: (creatorId: string | null) => ['faq', creatorId] as const,
  publicFaq: (username: string) => ['public-faq', username] as const,
  storefrontStats: (creatorId: string) => ['storefront-stats', creatorId] as const,
  publicProduct: (id: string) => ['public-product', id] as const,
  publicSession: (id: string) => ['public-session', id] as const,
  payment: (id: string) => ['payment', id] as const,
  delivery: (paymentId: string) => ['delivery', paymentId] as const,
  checkoutItem: (type: string, id: string, slotId: string | null) =>
    ['checkout-item', type, id, slotId ?? 'none'] as const,
}
