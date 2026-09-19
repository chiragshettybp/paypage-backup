import {
  useMutation,
  useQuery,
  useQueryClient,
  type Query,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import {
  createCheckoutIntent,
  fetchCheckoutItem,
  fetchDelivery,
  verifyPayment,
  type CreateCheckoutIntentInput,
  type VerifyPaymentInput,
} from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type {
  CheckoutIntent,
  CheckoutItemSummary,
  DeliveryInfo,
  VerifiedPayment,
} from '../../../lib/types'

export function useCheckoutItem(
  type: 'product' | 'session',
  id: string | null,
  slotId: string | null,
): UseQueryResult<CheckoutItemSummary | null, Error> {
  return useQuery<CheckoutItemSummary | null>({
    queryKey: queryKeys.checkoutItem(type, id ?? '', slotId),
    queryFn: () => fetchCheckoutItem(type, id as string, slotId),
    enabled: Boolean(id),
  })
}

export function useCreateCheckoutIntent(): UseMutationResult<
  CheckoutIntent | null,
  Error,
  CreateCheckoutIntentInput
> {
  return useMutation({ mutationFn: createCheckoutIntent })
}

export function useVerifyPayment(): UseMutationResult<VerifiedPayment, Error, VerifyPaymentInput> {
  const client = useQueryClient()
  return useMutation({
    mutationFn: verifyPayment,
    onSuccess: (payment: VerifiedPayment) => {
      client.invalidateQueries({ queryKey: ['orders'] })
      client.invalidateQueries({ queryKey: ['bookings'] })
      client.invalidateQueries({ queryKey: ['overview'] })
      client.invalidateQueries({ queryKey: ['earnings'] })
      client.invalidateQueries({ queryKey: ['balance'] })
      client.invalidateQueries({ queryKey: ['storefront'] })
      client.invalidateQueries({ queryKey: ['storefront-header'] })
      if (payment.payment_id) {
        client.invalidateQueries({ queryKey: queryKeys.payment(payment.payment_id) })
      }
    },
  })
}

export function usePaymentStatus(
  paymentId: string | null,
  poll: boolean,
): UseQueryResult<VerifiedPayment, Error> {
  return useQuery<VerifiedPayment>({
    queryKey: queryKeys.payment(paymentId ?? ''),
    queryFn: () => verifyPayment({ payment_id: paymentId as string }),
    enabled: Boolean(paymentId),
    retry: 1,
    refetchInterval: poll
      ? (query: Query<VerifiedPayment, Error>) => {
          const status = query.state.data?.status
          if (!status || status === 'created' || status === 'pending' || status === 'authorized') {
            return 2500
          }
          return false
        }
      : false,
  })
}

export function useDelivery(
  paymentId: string | null,
  enabled: boolean,
): UseQueryResult<DeliveryInfo, Error> {
  return useQuery<DeliveryInfo>({
    queryKey: queryKeys.delivery(paymentId ?? ''),
    queryFn: () => fetchDelivery(paymentId as string),
    enabled: Boolean(paymentId) && enabled,
    retry: 1,
    staleTime: 0,
    gcTime: 60_000,
  })
}
