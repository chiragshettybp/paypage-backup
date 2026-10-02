import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminReviewAutoDMRequest,
  fetchAdminAutoDMRequest,
  fetchAdminAutoDMRequestAudit,
  fetchAdminAutoDMRequests,
  fetchAdminAutoDMStats,
} from '../../lib/api'
import { adminQueryKeys, invalidateAutoDM } from '../../lib/invalidation'
import type {
  AdminAutoDMAuditRow,
  AdminAutoDMRequest,
  AdminAutoDMRequestDetail,
  AdminAutoDMStatsJson,
  AutoDMReviewAction,
  AutoDMWriteResult,
  Paged,
} from '../../lib/types'

export function useAdminAutoDMRequests(
  search: string,
  status: string,
  from: string | null,
  to: string | null,
  page: number,
): UseQueryResult<Paged<AdminAutoDMRequest>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.autoDMRequests(search, status, from, to, page),
    queryFn: () =>
      fetchAdminAutoDMRequests({
        search,
        status: status === 'all' ? null : status,
        from,
        to,
        page,
      }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminAutoDMStats(): UseQueryResult<AdminAutoDMStatsJson, Error> {
  return useQuery({
    queryKey: adminQueryKeys.autoDMStats,
    queryFn: fetchAdminAutoDMStats,
  })
}

/** Audit trail for one request. Polls slowly so a second admin's decision
 *  shows up even if the realtime channel is not connected. */
export function useAdminAutoDMRequestAudit(id: string): UseQueryResult<AdminAutoDMAuditRow[], Error> {
  return useQuery({
    queryKey: adminQueryKeys.autoDMRequestAudit(id),
    queryFn: () => fetchAdminAutoDMRequestAudit(id),
    enabled: Boolean(id),
    refetchInterval: 30_000,
  })
}

/** Single request detail. Polls so a concurrent decision by another admin is
 *  visible without a manual refresh. Returns null when the row is gone, which
 *  the page renders as an empty state. */
export function useAdminAutoDMRequest(id: string): UseQueryResult<AdminAutoDMRequestDetail | null, Error> {
  return useQuery({
    queryKey: adminQueryKeys.autoDMRequest(id),
    queryFn: () => fetchAdminAutoDMRequest(id),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })
}

interface ReviewInput {
  request_id: string
  creator_id: string
  action: AutoDMReviewAction
  /** Echoed back in the toast so the admin sees which Instagram account they
   *  just granted access to without navigating away. */
  instagram_handle?: string
  admin_note?: string | null
}

function toastReviewResult(result: AutoDMWriteResult, action: AutoDMReviewAction, handle?: string) {
  const target = handle ? `@${handle}` : 'that creator'
  if (!result.ok) {
    toast.danger(
      result.error === 'note_required'
        ? 'Please write a reason so the creator knows what to fix.'
        : 'We couldn’t save that decision. Please try again.',
    )
    return
  }
  if (result.unchanged) {
    toast.warning('No change — this request was already decided.')
    return
  }
  toast.success(
    action === 'approve'
      ? `${target} now has AutoDM access.`
      : `Rejected ${target}. They can read your note and request again.`,
  )
}

/** Approve / reject. Unlike the money surfaces this is NOT PIN-gated: it grants
 *  a product login rather than moving funds, and the UI gates it behind an
 *  explicit typed confirmation instead. The server still requires is_admin(). */
export function useAdminReviewAutoDMRequest() {
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (input: ReviewInput) => adminReviewAutoDMRequest(input),
    onSuccess: (result: AutoDMWriteResult, input: ReviewInput) => {
      toastReviewResult(result, input.action, input.instagram_handle)
      invalidateAutoDM(client, input.request_id, input.creator_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: ReviewInput) => mutation.mutate(input),
    isPending: mutation.isPending,
  }
}