import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminCreateClipCampaign,
  adminDeleteClipCampaign,
  adminPauseClipCampaign,
  adminPublishClipCampaign,
  adminUpdateClipCampaign,
  adminRotateClipCode,
  adminRemoveClipParticipant,
  adminCloseClipCampaign,
  fetchAdminClipCampaign,
  fetchAdminClipCampaignReport,
  fetchAdminClipCampaigns,
} from '../../lib/api'
import { adminQueryKeys, invalidateClipCampaigns } from '../../lib/invalidation'
import { AdminUnlockCancelled } from '../../lib/pin'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import { patchNeedsPin } from '../lib/campaignMeta'
import type {
  AdminClipCampaign,
  AdminClipCampaignDetail,
  AdminClipCampaignInput,
  AdminClipCampaignReport,
  AdminClipCampaignWriteSuccess,
  AdminClipCloseSuccess,
  AdminClipRemoveParticipantSuccess,
  AdminClipRotateCodeSuccess,
  ClipSortDir,
  ClipSortKey,
  Paged,
} from '../../lib/types'

/**
 * Clipping campaign reads and writes. Every mutation invalidates the list and
 * the affected campaign, so the table and the detail page can never disagree
 * after a write.
 */

/** Campaign list. Search, status, sort and paging are applied client-side
 *  inside `fetchAdminClipCampaigns` - the RPC returns the whole (bounded) set. */
export function useAdminClipCampaigns(
  search: string,
  status: string,
  page: number,
  sortKey: ClipSortKey = 'title',
  sortDir: ClipSortDir = 'asc',
): UseQueryResult<Paged<AdminClipCampaign>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.clipCampaigns(search, status, page, sortKey, sortDir),
    queryFn: () => fetchAdminClipCampaigns({ search, status, page, sortKey, sortDir }),
    placeholderData: keepPreviousData,
  })
}

/** Campaign detail payload: campaign + participants + budget figures. A campaign that
 *  was deleted resolves to null, which renders as the
 *  empty state rather than an error. */
export function useAdminClipCampaign(id: string): UseQueryResult<AdminClipCampaignDetail | null, Error> {
  return useQuery({
    queryKey: adminQueryKeys.clipCampaign(id),
    queryFn: () => fetchAdminClipCampaign(id),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  })
}

/**
 * Campaign financial report (Phase 10): stored budget/counter figures, pending
 * liability, funnel, per-platform splits and per-participant money in one
 * request. A deleted campaign resolves to null (empty state, not an error).
 * Explicitly a snapshot with a `generated_at` line - the tab never pretends
 * to be live.
 */
export function useAdminClipCampaignReport(id: string): UseQueryResult<AdminClipCampaignReport | null, Error> {
  return useQuery({
    queryKey: adminQueryKeys.clipReport(id),
    queryFn: () => fetchAdminClipCampaignReport(id),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  })
}

/** Create a draft. No PIN: a draft commits nothing and is invisible to
 *  creators, so it carries no money risk. */
export function useCreateClipCampaign() {
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (payload: AdminClipCampaignInput) => adminCreateClipCampaign(payload),
    onSuccess: (result: AdminClipCampaignWriteSuccess, variables: AdminClipCampaignInput) => {
      toast.success(`Draft “${variables.title}” created. Publish it when the details are right.`)
      invalidateClipCampaigns(client, result.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  // No `run` here: the only caller closes the drawer on success, so it has to
  // await the write. A fire-and-forget `run` (mutate() returns void) made that
  // caller close the drawer before the RPC answered, dropping the form's input
  // whenever the write failed. `mutateAsync` rejects, so success and failure
  // are distinguishable at the call site.
  return {
    mutateAsync: (payload: AdminClipCampaignInput) => mutation.mutateAsync(payload),
    isPending: mutation.isPending,
  }
}

/**
 * Partial update. Only a patch naming one of the six platform-money terms needs
 * a PIN; `patchNeedsPin` decides that, and the server enforces the same rule -
 * so the modal is the only place the admin is asked, and the fallback path
 * (token expired between check and submit) surfaces `pin_required` as a mapped
 * error rather than a silent failure.
 */
export function useUpdateClipCampaign() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { campaign_id: string; patch: Partial<AdminClipCampaignInput>; pin_token: string | null }) =>
      adminUpdateClipCampaign({ campaign_id: input.campaign_id, patch: input.patch, pin_token: input.pin_token }),
    onSuccess: (result: AdminClipCampaignWriteSuccess) => {
      if (result.changed) toast.success('Campaign saved.')
      else toast.warning('Nothing changed, so nothing was saved.')
      invalidateClipCampaigns(client, result.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  async function tokenFor(needsPin: boolean): Promise<null> {
    if (!needsPin) return null
    // Throws AdminUnlockCancelled when the prompt is dismissed; the callers
    // already treat that as a silent cancel. The session grant authorizes the
    // RPC, so no token travels — null means "check the session".
    await pin.waitForUnlock()
    return null
  }

  return {
    run: (campaignId: string, patch: Partial<AdminClipCampaignInput>) => {
      void (async () => {
        try {
          const pin_token = await tokenFor(patchNeedsPin(patch))
          mutation.mutate({ campaign_id: campaignId, patch, pin_token })
        } catch (error) {
          // A dismissed PIN modal is not an error worth shouting about.
          if (error instanceof AdminUnlockCancelled) return
          toast.danger(error instanceof Error ? error.message : 'We couldn’t save that campaign.')
        }
      })()
    },
    mutateAsync: async (campaignId: string, patch: Partial<AdminClipCampaignInput>) => {
      const pin_token = await tokenFor(patchNeedsPin(patch))
      return mutation.mutateAsync({ campaign_id: campaignId, patch, pin_token })
    },
    isPending: mutation.isPending,
  }
}

/** Publish a draft, or resume a paused one. PIN required. */
export function usePublishClipCampaign() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { campaign_id: string; pin_token: string | null }) => adminPublishClipCampaign(input),
    onSuccess: (result: AdminClipCampaignWriteSuccess) => {
      toast.success(
        result.changed && result.status === 'published'
          ? 'Campaign is live — creators can join it now.'
          : 'No change — this campaign is already live.',
      )
      invalidateClipCampaigns(client, result.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { campaign_id: string }) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          return // dismissed — silent cancel
        }
        mutation.mutate({ campaign_id: input.campaign_id, pin_token: null })
      })()
    },
    isPending: mutation.isPending,
  }
}

/** Pause a live campaign. Reversible: creators keep their clips and the
 *  campaign can be resumed through publish, which preserves its original
 *  go-live date. */
export function usePauseClipCampaign() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { campaign_id: string; pin_token: string | null }) => adminPauseClipCampaign(input),
    onSuccess: (result: AdminClipCampaignWriteSuccess) => {
      toast.warning('Campaign paused. Creators can no longer submit new clips until you resume it.')
      invalidateClipCampaigns(client, result.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { campaign_id: string }) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          return // dismissed — silent cancel
        }
        mutation.mutate({ campaign_id: input.campaign_id, pin_token: null })
      })()
    },
    isPending: mutation.isPending,
  }
}

/** Hard-delete an empty draft. Irreversible, so the confirm dialog names the
 *  campaign and the server refuses anything with participants. */
export function useDeleteClipCampaign() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { campaign_id: string; pin_token: string | null }) => adminDeleteClipCampaign(input),
    onSuccess: (result: AdminClipCampaignWriteSuccess) => {
      toast.success('Draft deleted.')
      invalidateClipCampaigns(client, result.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { campaign_id: string }) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          return // dismissed — silent cancel
        }
        mutation.mutate({ campaign_id: input.campaign_id, pin_token: null })
      })()
    },
    isPending: mutation.isPending,
  }
}

/**
 * Rotate a creator's code (docs §12). PIN required.
 *
 * The mutation is deliberately caller-driven rather than fire-and-forget: the
 * detail page owns the confirmation dialog, so it needs to know which row is in
 * flight, and `onDone` closes that dialog once the work settles - on a cancelled
 * PIN, a success or a failure alike.
 */
export function useRotateClipCode() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation<AdminClipRotateCodeSuccess, Error, { participation_id: string; pin_token: string | null; campaign_id: string }>({
    mutationFn: (input: { participation_id: string; pin_token: string | null; campaign_id: string }) =>
      adminRotateClipCode(input),
    onSuccess: (result: AdminClipRotateCodeSuccess, variables: { participation_id: string; pin_token: string | null; campaign_id: string }) => {
      toast.success(
        result.unchanged
          ? 'That code is already current.'
          : `New code issued: ${result.clip_code}. Update any videos still showing the old one.`,
      )
      invalidateClipCampaigns(client, variables.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (participationId: string, campaignId: string, onDone?: () => void) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch (error) {
          // A dismissed PIN modal is not a failure worth reporting, but the
          // caller's dialog still has to come down or it hangs open forever.
          if (!(error instanceof AdminUnlockCancelled)) {
            toast.danger(error instanceof Error ? error.message : 'Could not read the Admin PIN.')
          }
          onDone?.()
          return
        }
        // Settle rather than mutate: the dialog must close on success AND on
        // failure, since both outcomes are already reported by a toast. A
        // mutation left open on failure would strand the admin mid-dialog.
        mutation.mutate(
          { participation_id: participationId, pin_token: null, campaign_id: campaignId },
          { onSettled: () => onDone?.() },
        )
      })()
    },
    /** Participation currently being rotated, so only that row spins. */
    pendingId: (mutation.variables as { participation_id: string } | undefined)?.participation_id ?? null,
    isPending: mutation.isPending,
  }
}

/**
 * Force-remove a participant (docs §12). PIN + a non-blank reason required.
 *
 * This only flips `status` to `removed_by_admin`: no reward is voided, no lock
 * state changes and `budget_committed` is left alone.
 */
export function useRemoveClipParticipant() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation<AdminClipRemoveParticipantSuccess, Error, { participation_id: string; reason: string; pin_token: string | null; campaign_id: string }>({
    mutationFn: (input: { participation_id: string; reason: string; pin_token: string | null; campaign_id: string }) =>
      adminRemoveClipParticipant(input),
    onSuccess: (result: AdminClipRemoveParticipantSuccess, variables: { participation_id: string; reason: string; pin_token: string | null; campaign_id: string }) => {
      toast.success(
        result.unchanged
          ? 'That participant was already removed.'
          : 'Participant removed. No money was moved.',
      )
      invalidateClipCampaigns(client, variables.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { participationId: string; reason: string; campaignId: string }, onDone?: () => void) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch (error) {
          if (!(error instanceof AdminUnlockCancelled)) {
            toast.danger(error instanceof Error ? error.message : 'Could not read the Admin PIN.')
          }
          onDone?.()
          return
        }
        mutation.mutate(
          {
            participation_id: input.participationId,
            reason: input.reason,
            pin_token: null,
            campaign_id: input.campaignId,
          },
          // Settle on both outcomes so the dialog always comes down. The reason
          // textarea is cleared with it: keeping a typed reason attached to a
          // dialog the admin has to reopen is how the wrong row gets removed.
          { onSettled: () => onDone?.() },
        )
      })()
    },
    /** Participation currently being removed, so only that row spins. */
    pendingId: (mutation.variables as { participation_id: string } | undefined)?.participation_id ?? null,
    isPending: mutation.isPending,
  }
}

/**
 * Close a campaign (Phase 8). PIN required and irreversible - the server lapses
 * undecided clips, completes active participations, unlocks every remaining
 * locked reward and writes one audit row.
 *
 * The detail page owns the confirmation dialog and its result panel: it needs the
 * settled envelope (what lapsed / completed / unlocked, and the budget figures)
 * to render the outcome, so `run` passes the payload back through `onResult`.
 * A dismissed PIN modal leaves the dialog exactly as it was - nothing settles,
 * so nothing closes. Mutations that fail are reported by toast and still call
 * `onResult` with undefined so the dialog can come down.
 */
export function useCloseClipCampaign() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { campaign_id: string; pin_token: string | null }) => adminCloseClipCampaign(input),
    onSuccess: (result: AdminClipCloseSuccess) => {
      toast.success(
        result.already_closed
          ? 'This campaign was already closed.'
          : 'Campaign closed — locked rewards have been released.',
      )
      invalidateClipCampaigns(client, result.campaign_id)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: { campaignId: string }, onResult?: (result?: AdminClipCloseSuccess) => void) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch (error) {
          // A dismissed PIN modal is not a failure: leave the confirm dialog
          // open so the admin can press Confirm again, exactly as they left it.
          if (!(error instanceof AdminUnlockCancelled)) {
            toast.danger(error instanceof Error ? error.message : 'Could not read the Admin PIN.')
            onResult?.()
          }
          return
        }
        mutation.mutate(
          { campaign_id: input.campaignId, pin_token: null },
          { onSettled: (data: AdminClipCloseSuccess | undefined) => onResult?.(data) },
        )
      })()
    },
    /** The settled close envelope, for the drawer's result panel. */
    data: mutation.data,
    isPending: mutation.isPending,
  }
}