import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminResolveReconciliationFinding,
  adminRunReconciliation,
  fetchAdminReconciliationFindings,
} from '../../lib/api'
import { adminQueryKeys, invalidateReconciliation } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  ReconciliationAutoAction,
  ReconciliationFindingsList,
  ReconciliationResolveResult,
  ReconciliationSweepResult,
} from '../../lib/types'

export function useAdminReconciliationFindings(
  status: string,
  kind: string,
  page: number,
): UseQueryResult<ReconciliationFindingsList, Error> {
  return useQuery({
    queryKey: adminQueryKeys.reconciliationFindings(status, kind, page),
    queryFn: () => fetchAdminReconciliationFindings({ status, kind, page }),
    placeholderData: keepPreviousData,
  })
}

function toastSweepResult(result: ReconciliationSweepResult) {
  const found = result.found
  if (found === 0) {
    toast.success('Reconciliation sweep complete — no new findings.')
  } else {
    toast.success(`Reconciliation sweep complete — ${found} finding${found === 1 ? '' : 's'} surfaced.`)
  }
}

/** OP sweep: no PIN required. Re-runs the full check catalogue. */
export function useAdminRunReconciliation() {
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (since?: string | null) => adminRunReconciliation(since),
    onSuccess: (result: ReconciliationSweepResult) => {
      toastSweepResult(result)
      invalidateReconciliation(client)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (since?: string | null) => mutation.mutate(since),
    isPending: mutation.isPending,
  }
}

function toastResolveResult(action: ReconciliationAutoAction) {
  switch (action) {
    case 'payment_refund':
      toast.success('Finding resolved — the captured payment was refunded.')
      break
    case 'payment_fail':
      toast.success('Finding resolved — the stuck payment was failed.')
      break
    case 'fee_snapshot_repair':
      toast.success('Finding resolved — the fee snapshot was repaired.')
      break
    default:
      toast.success('Finding resolved — noted as a manual action.')
      break
  }
}

/**
 * PIN-gated resolve. A typed resolution note (>= 10 chars) is required by the
 * backend; resolving can move money for the eligible kinds, so opening the PIN
 * modal here guarantees a fresh token right before the write.
 */
export function useAdminResolveFinding() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { finding_id: string; resolution: string; pin_token: string | null }) =>
      adminResolveReconciliationFinding(input),
    onSuccess: (result: ReconciliationResolveResult) => {
      toastResolveResult(result.auto_action)
      invalidateReconciliation(client)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: async (input: { finding_id: string; resolution: string }): Promise<ReconciliationResolveResult | null> => {
      try {
        await pin.waitForUnlock()
      } catch {
        return null // dismissed — silent cancel
      }
      try {
        return await mutation.mutateAsync({ pin_token: null, ...input })
      } catch {
        return null
      }
    },
    isPending: mutation.isPending,
  }
}