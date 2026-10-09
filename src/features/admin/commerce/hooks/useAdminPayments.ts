import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminCapturePayment,
  adminFailPayment,
  adminRefundPayment,
  fetchAdminPayment,
  fetchAdminPayments,
} from '../../lib/api'
import { adminQueryKeys, invalidatePayments } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  AdminPaymentDetail,
  AdminPaymentRow,
  Paged,
  PaymentWriteResult,
} from '../../lib/types'

export interface PaymentsFetch {
  search: string
  status: string
  type: string
  from: string | null
  to: string | null
  page: number
}

export function useAdminPayments(
  search: string,
  status: string,
  type: string,
  from: string | null,
  to: string | null,
  page: number,
): UseQueryResult<Paged<AdminPaymentRow>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.payments(search, status, type, from, to, page),
    queryFn: () => fetchAdminPayments({ search, status, type, from, to, page }),
    placeholderData: keepPreviousData,
  })
}

/** Payment detail is a money screen: poll every 15 s (accuracy for an
 *  in-flight webhook) with an explicit manual Refresh available. */
export function useAdminPayment(id: string): UseQueryResult<AdminPaymentDetail, Error> {
  return useQuery({
    queryKey: adminQueryKeys.payment(id),
    queryFn: () => fetchAdminPayment(id),
    enabled: Boolean(id),
    refetchInterval: 15_000,
  })
}

interface CaptureInput {
  payment_id: string
}
interface FailInput {
  payment_id: string
  reason?: string | null
}
interface RefundInput {
  payment_id: string
  reason: string
}

function toastPaymentResult(result: PaymentWriteResult) {
  if (result.unchanged || result.already_captured) {
    toast.warning('No change — this was already applied.')
    return
  }
  if (result.status === 'captured') {
    if (result.slot_unavailable) {
      toast.warning('Payment captured, but the slot was already taken — flagging for refund.')
    } else {
      toast.success('Payment captured and the net credit has been recorded.')
    }
  } else if (result.status === 'failed') {
    toast.warning('Payment marked as failed.')
  } else if (result.status === 'refunded') {
    toast.success('Payment refunded — the net credit was reversed and the order/booking updated.')
  }
}

export function useAdminCapturePayment() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: CaptureInput & { pin_token: string | null }) =>
      adminCapturePayment({ payment_id: input.payment_id, pin_token: input.pin_token }),
    onSuccess: (result: PaymentWriteResult, input: CaptureInput & { pin_token: string | null }) => {
      toastPaymentResult(result)
      invalidatePayments(client, input.payment_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: CaptureInput) => {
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

export function useAdminFailPayment() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: FailInput & { pin_token: string | null }) =>
      adminFailPayment({
        payment_id: input.payment_id,
        reason: input.reason ?? null,
        pin_token: input.pin_token,
      }),
    onSuccess: (result: PaymentWriteResult, input: FailInput & { pin_token: string | null }) => {
      toastPaymentResult(result)
      invalidatePayments(client, input.payment_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: FailInput) => {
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

export function useAdminRefundPayment() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: RefundInput & { pin_token: string | null }) =>
      adminRefundPayment({ payment_id: input.payment_id, reason: input.reason, pin_token: input.pin_token }),
    onSuccess: (result: PaymentWriteResult, input: RefundInput & { pin_token: string | null }) => {
      toastPaymentResult(result)
      invalidatePayments(client, input.payment_id, {
        type: (result.reference_type ?? null) === 'booking' ? 'booking' : 'order',
        id: result.reference_id ?? '',
      })
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: RefundInput) => {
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