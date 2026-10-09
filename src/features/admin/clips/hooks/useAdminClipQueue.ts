import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from '@heroui/react'
import {
  adminApproveClip,
  adminApproveClipDryRun,
  adminClaimClip,
  adminDeferClip,
  adminRejectClip,
  adminReleaseClip,
  adminSetClipViews,
  fetchAdminClip,
  fetchAdminClipQueue,
  type AdminClipQueueInput,
  type AdminClipQueuePage,
  type AdminClipReviewWriteInput,
} from '../../lib/api'
import { adminQueryKeys, invalidateClipCampaigns, invalidateClipReview, invalidateFinance } from '../../lib/invalidation'
import { AdminUnlockCancelled } from '../../lib/pin'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type {
  AdminApproveVerification,
  AdminClipApproveDryRun,
  AdminClipApproveSuccess,
  AdminClipDetailResult,
  AdminClipSetViewsSuccess,
  ClipRejectionReason,
} from '../../lib/types'
import type { AdminClipQueueFilters } from '../../../../lib/queryClient'
import type { ClipChecklist } from '../../../../lib/types'
import { formatInr } from '../../../../lib/format'

/**
 * Phase 5 review-queue hooks.
 *
 * Every mutation here is PIN-gated, and they all follow the same unlock dance as
 * `useRotateClipCode`: ask for a token, treat a dismissed modal as a silent
 * cancel rather than an error, and always settle the caller's dialog so a failure
 * cannot strand the admin with an open form they have already answered.
 */

/** The queue query, keyed on the whole filter set so any filter change is a
 *  distinct cache entry rather than one entry compared field by field.
 *
 *  `enabled` lets the caller hold the query until the queue is actually on screen.
 *  Both surfaces share this page, so without it an admin sitting on Campaigns would
 *  still pull the whole queue on mount, and every campaign filter change would
 *  refetch rows nobody is looking at. */
export function useAdminClipQueue(
  filters: AdminClipQueueFilters,
  options: { enabled?: boolean } = {},
): UseQueryResult<AdminClipQueuePage, Error> {
  const input: AdminClipQueueInput = {
    campaign_id: filters.campaignId,
    status: filters.status,
    platform: filters.platform,
    checklist_outcome: filters.checklistOutcome,
    claimed: filters.claimed,
    search: filters.search,
    page: filters.page,
  }
  return useQuery({
    queryKey: adminQueryKeys.clipQueue(filters),
    queryFn: () => fetchAdminClipQueue(input),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}

/**
 * One clip for the drawer, with its trail.
 *
 * Resolves to null for a clip that no longer exists or that this caller may not
 * see, which renders as the drawer's empty state rather than an error page.
 */
export function useAdminClip(id: string | null): UseQueryResult<AdminClipDetailResult | null, Error> {
  return useQuery({
    queryKey: adminQueryKeys.clip(id ?? ''),
    queryFn: () => fetchAdminClip(id as string),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  })
}

/** What every review RPC can answer on success, as far as the toast cares. */
interface ReviewSuccess {
  unchanged?: boolean
}

/**
 * Build one PIN-gated review mutation.
 *
 * The four actions differ only in which RPC they call, what they require and what
 * their confirmation says, so they share one implementation. Copying the unlock
 * and cancel handling four times would have meant four places to fix it.
 */
function useReviewMutation<TVars extends { clipId: string; checklist?: AdminClipReviewWriteInput }>(config: {
  call: (vars: TVars, pinToken: string | null) => Promise<ReviewSuccess>
  /** The shape `call` resolves to, so the hooks below can rely on `unchanged`. */
  successMessage: (result: ReviewSuccess & Record<string, unknown>) => string
}) {
  const client = useQueryClient()
  const pin = useAdminPin()

  const mutation = useMutation({
    mutationFn: (input: TVars & { pin_token: string | null }) => config.call(input, input.pin_token),
    onSuccess: (result: ReviewSuccess & Record<string, unknown>, variables: TVars & { pin_token: string | null }) => {
      toast.success(config.successMessage(result))
      invalidateClipReview(client, variables.clipId)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  /**
   * A dismissed prompt throws AdminUnlockCancelled, which callers treat as a
   * silent cancel. A verified session resolves immediately with no prompt;
   * the null token then authorizes the RPC through the session grant.
   */
  return {
    run: (vars: TVars, onDone?: () => void) => {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          // Settle either way: the caller's dialog must come down on a
          // cancel, a success and a failure alike.
          onDone?.()
          return
        }
        mutation.mutate({ ...vars, pin_token: null }, { onSettled: () => onDone?.() })
      })()
    },
    /** Await the outcome, for a caller that wants to react to success itself. */
    mutateAsync: async (vars: TVars) => {
      await pin.waitForUnlock()
      return mutation.mutateAsync({ ...vars, pin_token: null })
    },
    /** Which clip is in flight, so only that row's control shows as busy. */
    pendingClipId: (mutation.variables as { clipId: string } | undefined)?.clipId ?? null,
    isPending: mutation.isPending,
  }
}

/**
 * Soft-claim a pending clip so other admins can see it is being worked on.
 *
 * Re-claiming your own claim is answered `unchanged:true` by the server and
 * reported as "already yours" rather than a toast claiming something changed.
 */
export function useClaimClip() {
  return useReviewMutation<{ clipId: string; checklist?: AdminClipReviewWriteInput }>({
    call: (vars, pinToken) =>
      adminClaimClip({ clip_id: vars.clipId, pin_token: pinToken, checklist: vars.checklist }),
    successMessage: (result) =>
      result.unchanged ? 'You already hold this review.' : 'Claimed. Other reviewers can see it is yours.',
  })
}

/** Drop your own claim so someone else can pick the clip up. */
export function useReleaseClip() {
  return useReviewMutation<{ clipId: string; checklist?: AdminClipReviewWriteInput }>({
    call: (vars, pinToken) =>
      adminReleaseClip({ clip_id: vars.clipId, pin_token: pinToken, checklist: vars.checklist }),
    successMessage: (result) =>
      result.unchanged ? 'This clip was already unclaimed.' : 'Claim released. Anyone can pick it up.',
  })
}

/**
 * Defer as not-yet-judgeable. PIN + a required note.
 *
 * The clip stays pending and goes back in the queue, and the toast says so: a
 * bare "deferred" reads like a decision, and this phase does not decide.
 */
export function useDeferClip() {
  return useReviewMutation<{ clipId: string; note: string; checklist?: AdminClipReviewWriteInput }>({
    call: (vars, pinToken) =>
      adminDeferClip({
        clip_id: vars.clipId,
        note: vars.note,
        pin_token: pinToken,
        checklist: vars.checklist,
      }),
    successMessage: () => 'Deferred. The clip stays in the queue and the creator can see your note.',
  })
}

/**
 * Reject. PIN + one of the eleven reasons + a required note.
 *
 * The only terminal decision in Phase 5. The toast names what did NOT happen -
 * no money moved - because "rejected" is the word a creator most wants to be sure
 * is not quietly a clawback.
 */
export function useRejectClip() {
  return useReviewMutation<{
    clipId: string
    reason: ClipRejectionReason
    note: string
    checklist?: AdminClipReviewWriteInput
  }>({
    call: (vars, pinToken) =>
      adminRejectClip({
        clip_id: vars.clipId,
        reason: vars.reason,
        note: vars.note,
        pin_token: pinToken,
        checklist: vars.checklist,
      }),
    successMessage: (result) =>
      result.unchanged
        ? 'This clip was already rejected.'
        : 'Rejected. The creator sees the reason and your note. No money was moved.',
  })
}

export type { ClipChecklist }

/** How a `useSetClipViews` attempt ended, so the drawer can settle correctly. */
export type SetViewsOutcome =
  /** The figure was written (and changed something). */
  | 'saved'
  /** The figure already matched; written, but the UI skips its toast. */
  | 'unchanged'
  /** The PIN prompt was dismissed: not an error, and the dialog stays open. */
  | 'cancelled'
  /** The RPC refused, or the PIN unlock failed. `error` carries the sentence. */
  | 'failed'

/**
 * Record the verified view count on a clip. PIN-gated, Phase 6.
 *
 * Deliberately NOT built on `useReviewMutation`, for two reasons that are both
 * about failure. That factory settles its caller's dialog on every outcome - a
 * cancel closes the form - which is right for a claim and wrong here: a figure
 * and a note have just been typed, and dismissing the PIN prompt should not
 * throw them away. And it reports failure as a toast, which scrolls out of
 * reach, where this dialog stays open with the message next to the fields so
 * the admin can fix the input and press confirm again.
 *
 * Success DOES toast, because a number quietly landing is easy to miss, and it
 * is skipped when `changed` is false: saying "recorded" for a figure that was
 * already there would be a small lie. On an approved clip the server also
 * re-prices the locked reward, so the toast names the new locked figure and
 * the finance surfaces (ledger, balances, campaign budget, creator earnings)
 * are invalidated alongside the review ones - the creator sees the new locked
 * earnings through their realtime subscription and these refetches.
 */
export function useSetClipViews() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const [error, setError] = useState<Error | null>(null)

  type Vars = { clipId: string; validViews: number; sourceNote: string; pinToken: string | null }

  const mutation = useMutation({
    mutationFn: (input: Vars) =>
      adminSetClipViews({
        clip_id: input.clipId,
        valid_views: input.validViews,
        source_note: input.sourceNote,
        pin_token: input.pinToken,
      }),
    // Annotated the way `useReviewMutation` annotates its callbacks: this
    // version of the options overload does not contextually type them.
    onSuccess: (result: AdminClipSetViewsSuccess, variables: Vars) => {
      if (!result.changed) return
      if (result.reward_recalculated && result.reward_amount != null) {
        toast.success(
          `Views updated to ${result.valid_views.toLocaleString('en-IN')} — locked earnings now ${formatInr(result.reward_amount)}.`,
        )
      } else {
        toast.success('Verified views recorded. No reward has been credited yet.')
      }
      invalidateClipReview(client, variables.clipId)
      // A recalculation writes ledger + budget rows, so the finance surfaces
      // and the campaign (plus the creator's own balance/earnings) are stale
      // the instant it lands - the same pair approve invalidates.
      if (result.reward_recalculated) {
        invalidateFinance(client, result.creator_id)
        invalidateClipCampaigns(client, result.campaign_id)
      }
    },
  })

  return {
    run: async (vars: { clipId: string; validViews: number; sourceNote: string }): Promise<SetViewsOutcome> => {
      setError(null)

      try {
        await pin.waitForUnlock()
      } catch (unlockError) {
        if (unlockError instanceof AdminUnlockCancelled) return 'cancelled'
        setError(unlockError instanceof Error ? unlockError : new Error('Could not read the Admin PIN.'))
        return 'failed'
      }

      try {
        const result = await mutation.mutateAsync({ ...vars, pinToken: null })
        return result.changed ? 'saved' : 'unchanged'
      } catch (mutationError) {
        setError(mutationError instanceof Error ? mutationError : new Error('Could not record those views.'))
        return 'failed'
      }
    },
    /** For clearing a stale message when the dialog is reopened. */
    reset: () => {
      setError(null)
      mutation.reset()
    },
    error,
    isPending: mutation.isPending,
  }
}

/** How an approve attempt ended, so the dialog can settle correctly. */
export type ApproveOutcome =
  /** The money was created (amount may be ₹0.00: a real, thresholded decision). */
  | 'approved'
  /** The clip was already approved; the existing reward stands, nothing moved. */
  | 'already_approved'
  /** The PIN prompt was dismissed: not an error, and the dialog stays open. */
  | 'cancelled'
  /** The RPC refused, or the PIN unlock failed. `error` carries the sentence. */
  | 'failed'

/**
 * Phase 7: preview an approval, then execute it. PIN-gated end to end.
 *
 * Built on the `useSetClipViews` pattern rather than `useReviewMutation`,
 * because the approve dialog has the same two failure needs: a dismissed PIN
 * prompt must leave the form as the admin filled it, and a refusal
 * (`budget_exceeded`, `verification_incomplete`, ...) has to appear INSIDE the
 * dialog next to the figures rather than as a toast that scrolls away.
 *
 * `preview` is the dry run. It takes the eight verification ticks as they
 * stand, so `blocked_reason` and `would_succeed` are the verdict the Confirm
 * button will get - the dialog shows the amount it would pay and the first gate
 * that would refuse, before any money is at risk. Both calls authorize through
 * the session grant (null token), so the admin types their PIN once per login
 * session and never per dialog.
 *
 * Success invalidates both the review surfaces AND the finance ones: an
 * approval writes a ledger row, so the creator's balance, transactions and the
 * admin's balances/ledger feeds are all stale the instant it lands.
 */
export function useApproveClip() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const [error, setError] = useState<Error | null>(null)
  const [dryRun, setDryRun] = useState<AdminClipApproveDryRun | null>(null)
  const [previewError, setPreviewError] = useState<Error | null>(null)
  const [previewPending, setPreviewPending] = useState(false)

  /** The shared unlock: a dismissed prompt throws AdminUnlockCancelled. */
  async function unlock(): Promise<void> {
    await pin.waitForUnlock()
  }

  const mutation = useMutation<AdminClipApproveSuccess, Error, {
  clipId: string
  verification: AdminApproveVerification
  checklist?: AdminClipReviewWriteInput
  pinToken: string | null
}>({
  mutationFn: (input: { clipId: string; verification: AdminApproveVerification; checklist?: AdminClipReviewWriteInput; pinToken: string | null }) =>
    adminApproveClip({
      clip_id: input.clipId,
      pin_token: input.pinToken,
      verification: input.verification,
      checklist: input.checklist,
    }),
    onSuccess: (result: AdminClipApproveSuccess, variables: { clipId: string; verification: AdminApproveVerification; checklist?: AdminClipReviewWriteInput; pinToken: string | null }) => {
      if (result.already_approved) {
        toast.success(`Already approved — ${formatInr(result.amount)} stands and nothing moved twice.`)
      } else if (result.amount > 0) {
        toast.success(`Approved. ${formatInr(result.amount)} credited, locked to this campaign.`)
      } else {
        toast.success('Approved. This clip earned no reward, so no money moved.')
      }
      invalidateClipReview(client, variables.clipId)
      invalidateFinance(client)
    },
  })

  return {
    /**
     * Run the read-only dry run and stash its verdict. Resolves 'ok' when the
     * dialog can show figures, 'cancelled' when the PIN prompt was dismissed
     * (the dialog closes as never opened), 'failed' when it cannot preview.
     */
    preview: async (vars: {
      clipId: string
      verification: AdminApproveVerification
    }): Promise<'ok' | 'cancelled' | 'failed'> => {
      setError(null)
      setPreviewError(null)
      setDryRun(null)
      setPreviewPending(true)
      try {
        await unlock()
        const result = await adminApproveClipDryRun({
          clip_id: vars.clipId,
          pin_token: null,
          verification: vars.verification,
        })
        setDryRun(result)
        return 'ok' as const
      } catch (previewErr) {
        if (previewErr instanceof AdminUnlockCancelled) return 'cancelled' as const
        setPreviewError(previewErr instanceof Error ? previewErr : new Error('Could not check this approval.'))
        return 'failed' as const
      } finally {
        setPreviewPending(false)
      }
    },
    /** Execute the write. Settles the caller's dialog on every outcome. */
    run: async (vars: {
      clipId: string
      verification: AdminApproveVerification
      checklist?: AdminClipReviewWriteInput
    }): Promise<ApproveOutcome> => {
      setError(null)
      try {
        await unlock()
      } catch (unlockError) {
        if (unlockError instanceof AdminUnlockCancelled) return 'cancelled'
        setError(unlockError instanceof Error ? unlockError : new Error('Could not read the Admin PIN.'))
        return 'failed'
      }
      try {
        const result = await mutation.mutateAsync({ ...vars, pinToken: null })
        return result.already_approved ? 'already_approved' : 'approved'
      } catch (mutationError) {
        setError(mutationError instanceof Error ? mutationError : new Error('Could not approve this clip.'))
        return 'failed'
      }
    },
    /** For clearing stale state when the dialog is reopened. */
    reset: () => {
      setError(null)
      setDryRun(null)
      setPreviewError(null)
      mutation.reset()
    },
    error,
    dryRun,
    previewError,
    previewPending,
    isPending: mutation.isPending,
  }
}