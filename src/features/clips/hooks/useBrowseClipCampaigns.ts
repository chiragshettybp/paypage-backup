import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { formatInr } from '../../../lib/format'
import { copyClipCode } from '../lib/codeFormat'
import {
  fetchClipCampaignsBrowse,
  fetchClippedSummary,
  fetchMyClipCampaigns,
  joinClipCampaign,
  stopClipCampaign,
} from '../lib/api'
import { clipStopErrorCode } from '../lib/errors'
import type { ClipJoinResult, ClipStopResult } from '../lib/types'

/**
 * Browse tab (docs §9). Every published campaign, joined or not; the card's Join
 * button is driven by can_join + reason_unavailable. Refetched after a join so a
 * just-joined campaign flips to "Joined" without a manual refresh.
 */
export function useBrowseClipCampaigns() {
  return useQuery({
    queryKey: queryKeys.clipCampaignsBrowse,
    queryFn: fetchClipCampaignsBrowse,
  })
}

/**
 * My-campaigns tab (docs §9). Keyed by userId so a sign-out or a switch of
 * account can never show the previous creator's participations.
 */
export function useMyClipCampaigns() {
  const { user } = useAuth()
  return useQuery({
    queryKey: queryKeys.clipCampaignsMine(user?.id ?? null),
    queryFn: fetchMyClipCampaigns,
    enabled: Boolean(user?.id),
  })
}

/**
 * Join flow (docs §9): the confirm dialog calls this, the RPC issues the code,
 * the code is copied to the clipboard and announced, and both tabs refresh.
 * A repeat join resolves with unchanged=true and toasts differently instead of
 * erroring, because double-clicking must never look like a failure.
 */
export function useJoinClipCampaign() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (campaignId: string) => joinClipCampaign(campaignId),

    async onSuccess(result: ClipJoinResult) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.clipCampaignsBrowse }),
        queryClient.invalidateQueries({ queryKey: ['clip-campaigns-mine'] }),
      ])

      const copy = await copyClipCode(result.clip_code)
      const fingerprint = 'This code is your fingerprint — put it in your video caption.'

      if (result.unchanged) {
        toast.warning('You had already joined this campaign — showing your existing code.')
      }

      if (copy.ok) {
        toast.success(`Your code is ${result.clip_code}. ${fingerprint} ${copy.fellBack ? 'Copied via selection.' : 'Copied to your clipboard.'}`)
      } else {
        toast.warning(`Your code is ${result.clip_code}. ${fingerprint} Copying failed — select the code and copy it manually.`)
      }
    },

    onError(error: Error) {
      toast.danger(error.message)
    },
  })
}

/**
 * The Clips earnings payload (Phase 8): header totals plus per-participation
 * money. Keyed by userId like every other creator key, and read whenever the
 * page mounts so the stop dialog's locked figure is always server-fresh.
 */
export function useClippedSummary() {
  const { user } = useAuth()
  return useQuery({
    queryKey: queryKeys.clipsSummary(user?.id ?? null),
    queryFn: fetchClippedSummary,
    enabled: Boolean(user?.id),
  })
}

/**
 * Stop flow (docs §10): a creator ends their own participation; the RPC unlocks
 * their locked rewards in that campaign only. The confirmation copy is driven by
 * the response envelope, which the server built — "already stopped" is silent on
 * purpose (the row already shows Stopped; a second toast is noise), while a stop
 * after the campaign closed gets one quiet line and a fresh stop names what
 * unlocked. The dialog stays open if the ONLY problem was the reason field, and
 * the toast is suppressed for that single case so the sentence lands next to the
 * field instead.
 */
export function useStopClipCampaign() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { participationId: string; reason?: string | null }) =>
      stopClipCampaign(input),

    async onSuccess(result: ClipStopResult) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['clip-campaigns-mine'] }),
        queryClient.invalidateQueries({ queryKey: ['clips-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['clips-mine'] }),
      ])

      if (result.unchanged) {
        // already_closed: the admin close did the unlock for everyone; one
        // quiet info line is enough. already_stopped: nothing else to say.
        if (result.already_closed) {
          toast.info('This campaign is already closed — your rewards are already unlocked.')
        }
        return
      }

      toast.success(
        result.unlocked_amount > 0
          ? `Your ${formatInr(result.unlocked_amount)} locked rewards are now unlocked and available to withdraw after the balance updates.`
          : 'Left campaign. No locked rewards were released.',
      )
    },

    onError(error: Error) {
      // A field-level reason problem must NOT close the dialog or toast a
      // generic line — the dialog shows the server's sentence by the field.
      if (clipStopErrorCode(error) === 'validation_error') return
      toast.danger(error.message)
    },
  })
}
