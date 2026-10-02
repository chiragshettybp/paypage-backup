import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { queryKeys } from '../../../lib/queryClient'
import { submitAutoDMRequest } from '../lib/api'
import type { AutoDMSubmitResult } from '../lib/types'

interface SubmitInput {
  userId: string
  instagramHandle: string
  note: string | null
}

/**
 * Submit a request (or re-request after a rejection).
 *
 * Expected validation failures come back as `{ok:false, error}` codes rather
 * than thrown errors, so the form marks the offending field and shows inline
 * copy. `run` resolves with the envelope so the caller can do that; only a
 * transport failure surfaces as a thrown error + toast.
 */
export function useSubmitAutoDMRequest() {
  const client = useQueryClient()

  const mutation = useMutation({
    mutationFn: (input: SubmitInput) =>
      submitAutoDMRequest(input.instagramHandle, input.note),
    onSuccess: (result: AutoDMSubmitResult, input: SubmitInput) => {
      // Refresh both: the snapshot drives the page state, history gains a row.
      client.invalidateQueries({ queryKey: queryKeys.autodmAccess(input.userId) })
      client.invalidateQueries({ queryKey: queryKeys.autodmHistory(input.userId) })

      if (result.ok) {
        toast.success('Request sent. We will review it shortly.')
      }
    },
    onError: () => {
      toast.danger('We could not send your request. Please try again.')
    },
  })

  return {
    /** Resolves with the server envelope so the form can render field errors. */
    run: (input: SubmitInput): Promise<AutoDMSubmitResult> => mutation.mutateAsync(input),
    isPending: mutation.isPending,
  }
}