import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminCancelBooking,
  adminCompleteBooking,
  adminConfirmBooking,
  fetchAdminBooking,
  fetchAdminBookings,
  fetchAdminOrder,
  fetchAdminOrderCohorts,
  fetchAdminOrders,
} from '../../lib/api'
import { adminQueryKeys, invalidateCommerce } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  AdminBookingDetail,
  AdminBookingRow,
  AdminOrderCohort,
  AdminOrderDetail,
  AdminOrderRow,
  BookingWriteResult,
  Paged,
} from '../../lib/types'

export function useAdminOrders(
  search: string,
  status: string,
  paymentStatus: string | null,
  from: string | null,
  to: string | null,
  creator: string | null,
  page: number,
): UseQueryResult<Paged<AdminOrderRow>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.orders(search, status, paymentStatus, from, to, creator, page),
    queryFn: () => fetchAdminOrders({ search, status, paymentStatus, from, to, creator, page }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminOrder(id: string): UseQueryResult<AdminOrderDetail, Error> {
  return useQuery({
    queryKey: adminQueryKeys.order(id),
    queryFn: () => fetchAdminOrder(id),
    enabled: Boolean(id),
  })
}

export function useAdminOrderCohorts(
  search: string,
  from: string | null,
  to: string | null,
  creator: string | null,
): UseQueryResult<Paged<AdminOrderCohort>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.orderCohorts(search, from, to, creator),
    queryFn: () => fetchAdminOrderCohorts({ search, from, to, creator }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminBookings(
  search: string,
  status: string,
  scope: string,
  from: string | null,
  to: string | null,
  creator: string | null,
  slotFlag: string,
  page: number,
): UseQueryResult<Paged<AdminBookingRow>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.bookings(search, status, scope, from, to, creator, slotFlag, page),
    queryFn: () => fetchAdminBookings({ search, status, scope, from, to, creator, slotFlag, page }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminBooking(id: string): UseQueryResult<AdminBookingDetail, Error> {
  return useQuery({
    queryKey: adminQueryKeys.booking(id),
    queryFn: () => fetchAdminBooking(id),
    enabled: Boolean(id),
  })
}

interface ConfirmInput {
  booking_id: string
}
interface CancelInput {
  booking_id: string
  reason: string
}
interface CompleteInput {
  booking_id: string
  notes?: string | null
}

function toastLifecycleResult(result: BookingWriteResult) {
  if (result.unchanged) {
    toast.warning('No change — this was already applied.')
  } else if (result.status === 'confirmed') {
    toast.success('Booking confirmed and the slot is now locked.')
  } else if (result.status === 'cancelled') {
    if (result.refund_required) {
      toast.warning('Booking cancelled — a payment is captured and needs a refund.')
    } else {
      toast.success('Booking cancelled and the slot has been freed.')
    }
  } else if (result.status === 'completed') {
    toast.success('Booking marked as completed.')
  }
}

export function useAdminConfirmBooking() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: ConfirmInput & { pin_token: string | null }) =>
      adminConfirmBooking({ booking_id: input.booking_id, pin_token: input.pin_token }),
    onSuccess: (result: BookingWriteResult, input: ConfirmInput & { pin_token: string | null }) => {
      toastLifecycleResult(result)
      invalidateCommerce(client, input.booking_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: ConfirmInput) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          return // dismissed — silent cancel
        }
        mutation.mutate({ pin_token: null, ...input })
      })()
    },
    isPending: mutation.isPending,
  }
}

export function useAdminCancelBooking() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: CancelInput & { pin_token: string | null }) =>
      adminCancelBooking({ booking_id: input.booking_id, reason: input.reason, pin_token: input.pin_token }),
    onSuccess: (result: BookingWriteResult, input: CancelInput & { pin_token: string | null }) => {
      toastLifecycleResult(result)
      invalidateCommerce(client, input.booking_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: CancelInput) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          return // dismissed — silent cancel
        }
        mutation.mutate({ pin_token: null, ...input })
      })()
    },
    isPending: mutation.isPending,
  }
}

export function useAdminCompleteBooking() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: CompleteInput & { pin_token: string | null }) =>
      adminCompleteBooking({ booking_id: input.booking_id, pin_token: input.pin_token, notes: input.notes ?? null }),
    onSuccess: (result: BookingWriteResult, input: CompleteInput & { pin_token: string | null }) => {
      toastLifecycleResult(result)
      invalidateCommerce(client, input.booking_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: CompleteInput) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          return // dismissed — silent cancel
        }
        mutation.mutate({ pin_token: null, ...input })
      })()
    },
    isPending: mutation.isPending,
  }
}