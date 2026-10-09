import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminModerateProduct,
  adminModerateSession,
  fetchAdminProduct,
  fetchAdminProducts,
  fetchAdminSession,
  fetchAdminSessions,
} from '../../lib/api'
import { adminQueryKeys, invalidateCatalogue } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  AdminProduct,
  AdminProductDetail,
  AdminSession,
  AdminSessionDetail,
  CatalogueWriteResult,
  Paged,
} from '../../lib/types'

export function useAdminProducts(
  search: string,
  status: string,
  priceMin: number | null,
  priceMax: number | null,
  page: number,
): UseQueryResult<Paged<AdminProduct>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.products(search, status, priceMin, priceMax, page),
    queryFn: () => fetchAdminProducts({ search, status, priceMin, priceMax, page }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminProduct(id: string): UseQueryResult<AdminProductDetail, Error> {
  return useQuery({
    queryKey: adminQueryKeys.product(id),
    queryFn: () => fetchAdminProduct(id),
    enabled: Boolean(id),
  })
}

export function useAdminSessions(
  search: string,
  status: string,
  page: number,
): UseQueryResult<Paged<AdminSession>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.sessions(search, status, page),
    queryFn: () => fetchAdminSessions({ search, status, page }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminSession(id: string): UseQueryResult<AdminSessionDetail, Error> {
  return useQuery({
    queryKey: adminQueryKeys.session(id),
    queryFn: () => fetchAdminSession(id),
    enabled: Boolean(id),
  })
}

export function useModerateProduct() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { product_id: string; status?: string | null; is_featured?: boolean | null; is_bestseller?: boolean | null; pin_token: string | null }) =>
      adminModerateProduct(input),
    onSuccess: (
      result: CatalogueWriteResult,
      input: {
        product_id: string
        status?: string | null
        is_featured?: boolean | null
        is_bestseller?: boolean | null
        pin_token: string | null
      },
    ) => {
      if (result.unchanged) {
        toast.warning('No change — this moderation was already applied.')
      } else if (result.status === 'archived') {
        toast.success('Product archived. It’s now hidden from the platform storefront.')
      } else {
        toast.success('Product updated and visible on the platform again.')
      }
      invalidateCatalogue(client, input.product_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: {
      product_id: string
      status?: string | null
      is_featured?: boolean | null
      is_bestseller?: boolean | null
    }) => {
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

export function useModerateSession() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { session_id: string; status?: string | null; is_featured?: boolean | null; is_bestseller?: boolean | null; pin_token: string | null }) =>
      adminModerateSession(input),
    onSuccess: (
      result: CatalogueWriteResult,
      input: {
        session_id: string
        status?: string | null
        is_featured?: boolean | null
        is_bestseller?: boolean | null
        pin_token: string | null
      },
    ) => {
      if (result.unchanged) {
        toast.warning('No change — this moderation was already applied.')
      } else if (result.status === 'archived') {
        toast.success('Session archived. It’s now hidden from the platform storefront.')
      } else {
        toast.success('Session updated and available on the platform again.')
      }
      invalidateCatalogue(client, input.session_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: {
      session_id: string
      status?: string | null
      is_featured?: boolean | null
      is_bestseller?: boolean | null
    }) => {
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