import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminSetCreatorStatus,
  adminSetRole,
  adminSetStorefrontVisible,
  fetchAdminCreator,
  fetchAdminCreatorAudit,
  fetchAdminCreatorClips,
  fetchAdminCreators,
} from '../../lib/api'
import { adminQueryKeys, invalidateCreator } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  AdminCreator,
  AdminCreatorAuditRow,
  AdminCreatorDetail,
  CreatorWriteResult,
  Paged,
} from '../../lib/types'
import type { ClipClippedSummary } from '../../../../features/clips/lib/types'

export function useAdminCreators(
  search: string,
  status: string,
  role: string,
  page: number,
): UseQueryResult<Paged<AdminCreator>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.creators(search, status, role, page),
    queryFn: () => fetchAdminCreators({ search, status, role, page }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminCreator(id: string): UseQueryResult<AdminCreatorDetail, Error> {
  return useQuery({
    queryKey: adminQueryKeys.creator(id),
    queryFn: () => fetchAdminCreator(id),
    enabled: Boolean(id),
  })
}

export function useAdminCreatorAudit(userId: string, page: number): UseQueryResult<Paged<AdminCreatorAuditRow>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.creatorAudit(userId, page),
    queryFn: () => fetchAdminCreatorAudit(userId, page),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
  })
}

/**
 * The creator's clipping money (Phase 10), read through the same
 * `creator_clipped_summary` the creator's own earnings header uses. Enabled
 * only when the detail page has a creator id.
 */
export function useAdminCreatorClips(id: string): UseQueryResult<ClipClippedSummary, Error> {
  return useQuery({
    queryKey: adminQueryKeys.creatorClips(id),
    queryFn: () => fetchAdminCreatorClips(id),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  })
}

export function useSetCreatorStatus() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { user_id: string; is_suspended: boolean; pin_token: string | null }) =>
      adminSetCreatorStatus(input),
    onSuccess: (result: CreatorWriteResult, input: { user_id: string; is_suspended: boolean; pin_token: string | null }) => {
      if (result.unchanged) {
        toast.warning(
          result.is_suspended ? 'The creator was already suspended.' : 'The creator was already active.',
        )
      } else if (result.is_suspended) {
        toast.success('Creator suspended. Their storefront is now hidden from the platform.')
      } else {
        toast.success('Creator restored. They can publish and sell again.')
      }
      invalidateCreator(client, input.user_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { user_id: string; is_suspended: boolean }) => {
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

export function useSetCreatorRole() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { user_id: string; role: string; pin_token: string | null }) => adminSetRole(input),
    onSuccess: (result: CreatorWriteResult, input: { user_id: string; role: string; pin_token: string | null }) => {
      if (result.unchanged) {
        toast.warning(`This account is already ${result.role === 'admin' ? 'an admin' : 'a creator'}.`)
      } else if (result.role === 'admin') {
        toast.success('Account promoted to Admin. They now have platform management access.')
      } else {
        toast.success('Account demoted to Creator. Platform management access was removed.')
      }
      invalidateCreator(client, input.user_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { user_id: string; role: string }) => {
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

export function useSetStorefrontVisible() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { user_id: string; visible: boolean; pin_token: string | null }) =>
      adminSetStorefrontVisible(input),
    onSuccess: (result: CreatorWriteResult, input: { user_id: string; visible: boolean; pin_token: string | null }) => {
      if (result.unchanged) {
        toast.warning(
          result.storefront_visible
            ? 'The storefront was already visible.'
            : 'The storefront was already hidden.',
        )
      } else if (result.storefront_visible) {
        toast.success('Storefront is now visible across the platform.')
      } else {
        toast.success('Storefront is now hidden from the platform.')
      }
      invalidateCreator(client, input.user_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { user_id: string; visible: boolean }) => {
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