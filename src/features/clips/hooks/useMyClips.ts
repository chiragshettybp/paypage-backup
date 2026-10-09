import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { fetchClipHistory, fetchMyClipCampaigns, fetchMyClips, submitClip } from '../lib/api'
import type { ClipSubmitResult } from '../lib/types'

/**
 * The creator's participations (docs §9, tab 3).
 *
 * Backs both the submit form and the campaign filter. Distinct from useMyClips
 * on purpose: a creator who has joined but not yet submitted has NO clips and
 * must still see the form, so the form cannot be derived from the clip list.
 */
export function useMyClipParticipations() {
  const { user } = useAuth()
  return useQuery({
    queryKey: queryKeys.clipCampaignsMine(user?.id ?? null),
    queryFn: fetchMyClipCampaigns,
    enabled: Boolean(user?.id),
  })
}

/**
 * Tab 3 - the creator's own submissions (docs §9).
 *
 * Keyed by userId so a sign-out or a switch of account can never leave the
 * previous creator's clips on screen. No polling: the clipping tables are in
 * the realtime publication and `useCreatorRealtime` refetches this query when
 * an admin records views, decides a clip or changes a campaign, so the only
 * thing this query does on its own is the initial load.
 */
export function useMyClips(filters?: { campaignId?: string | null; status?: string | null }) {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...queryKeys.clipsMine(user?.id ?? null), filters?.campaignId ?? null, filters?.status ?? null],
    queryFn: () => fetchMyClips(filters),
    enabled: Boolean(user?.id),
  })
}

/**
 * The verification trail for one clip.
 *
 * Only fetched when a row is actually expanded, so opening the list does not
 * issue one request per submission. Phase 4 always gets an empty trail back -
 * that is the true state, not a failure.
 */
export function useClipHistory(clipId: string | null, enabled = true) {
  const { user } = useAuth()
  return useQuery({
    queryKey: queryKeys.clipHistory(clipId),
    queryFn: () => fetchClipHistory(clipId as string),
    enabled: Boolean(user?.id) && Boolean(clipId) && enabled,
  })
}

export interface SubmitClipInput {
  participationId: string
  platform: string
  url: string
}

/**
 * Submits a video (docs §9).
 *
 * On success it invalidates the clip list AND the my-campaigns list, because the
 * latter carries clip_count / pending_clips and a new submission changes both.
 * The browse list is left alone: a submission does not change whether a creator
 * can join anything.
 *
 * The form owns double-click protection (it disables itself while in flight);
 * this hook's job is the refetch and the announcement. A refusal surfaces as a
 * toast and the Error is re-thrown so the form can keep the creator's input and
 * focus the offending field rather than wiping what they typed.
 */
export function useSubmitClip() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: SubmitClipInput) => submitClip(input),

    async onSuccess(result: ClipSubmitResult) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['clips-mine'] }),
        queryClient.invalidateQueries({ queryKey: ['clip-campaigns-mine'] }),
      ])
      toast.success(`Submitted for review. Your code ${result.code_snapshot} is recorded against this video.`)
    },

    onError(error: Error) {
      toast.danger(error.message)
    },
  })
}
