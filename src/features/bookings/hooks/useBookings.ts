import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { completeBooking, fetchCreatorBookings, type BookingScope, type OrderRole } from '../../../lib/api'
import type { EnrichedBooking, Paged } from '../../../lib/types'

interface UseBookingsArgs {
  role: OrderRole
  scope: BookingScope
  status: string | null
  page: number
}

export function useBookings({
  role,
  scope,
  status,
  page,
}: UseBookingsArgs): UseQueryResult<Paged<EnrichedBooking>, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery({
    queryKey: queryKeys.bookings(userId, role, scope, status ?? 'all', page),
    queryFn: () => fetchCreatorBookings(userId as string, { role, scope, status, page }),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
  })
}

export function useCompleteBooking() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (bookingId: string) => completeBooking(bookingId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['bookings'] })
      client.invalidateQueries({ queryKey: ['overview'] })
    },
  })
}
