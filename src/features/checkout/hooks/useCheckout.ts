import {
  useMutation,
  useQuery,
  useQueryClient,
  type Query,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import {
  completeFreePurchase,
  createCheckoutIntent,
  fetchCheckoutItem,
  fetchDelivery,
  verifyPayment,
  type CompleteFreePurchaseInput,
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

/**
 * A purchase has completed, so every surface that counts money or shows the
 * buyer's history is now stale. Shared by the paid (Razorpay) and free paths so
 * a ₹0 purchase updates earnings, balances, orders and the storefront exactly
 * like a paid one.
 */
function invalidatePurchaseSurfaces(
  client: ReturnType<typeof useQueryClient>,
  paymentId: string | null,
) {
  client.invalidateQueries({ queryKey: ['orders'] })
  client.invalidateQueries({ queryKey: ['bookings'] })
  client.invalidateQueries({ queryKey: ['overview'] })
  client.invalidateQueries({ queryKey: ['earnings'] })
  client.invalidateQueries({ queryKey: ['balance'] })
  client.invalidateQueries({ queryKey: ['storefront'] })
  client.invalidateQueries({ queryKey: ['storefront-header'] })
  client.invalidateQueries({ queryKey: ['products'] })
  client.invalidateQueries({ queryKey: ['sessions'] })
  if (paymentId) {
    client.invalidateQueries({ queryKey: queryKeys.payment(paymentId) })
  }
}

export function useCompleteFreePurchase(): UseMutationResult<
  CheckoutIntent | null,
  Error,
  CompleteFreePurchaseInput
> {
  const client = useQueryClient()
  return useMutation({
    mutationFn: completeFreePurchase,
    onSuccess: (intent: CheckoutIntent | null) => {
      invalidatePurchaseSurfaces(client, intent?.payment_id ?? null)
    },
  })
}

export function useVerifyPayment(): UseMutationResult<VerifiedPayment, Error, VerifyPaymentInput> {
  const client = useQueryClient()
  return useMutation({
    mutationFn: verifyPayment,
    onSuccess: (payment: VerifiedPayment) => {
      invalidatePurchaseSurfaces(client, payment.payment_id)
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
