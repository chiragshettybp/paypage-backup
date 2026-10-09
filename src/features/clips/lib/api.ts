import { supabase } from '../../../lib/supabase'
import {
  CLIP_STOP_FAILED,
  clipRpcError,
  clipStopError,
  clipStopFieldError,
  clipSubmitError,
} from './errors'
import type {
  ClipCampaignBrowseRow,
  ClipClippedSummary,
  ClipHistoryResult,
  ClipJoinResult,
  ClipMyCampaignRow,
  ClipMyClipRow,
  ClipStopResult,
  ClipSubmitResult,
} from './types'

/**
 * Creator-side clipping RPC wrappers (docs §4, §7).
 *
 * Each returns a success value or throws: the `{ok:false}` arm is converted to
 * a mapped Error so a mutation can only resolve or reject. This mirrors the
 * Admin wrappers in features/admin/lib/api.ts and keeps the creator surface free
 * of a dependency on the Admin feature.
 */

type RpcPayload<T> = ({ ok: true } & T) | { ok: false; error: string } | null

function unwrap<T>(payload: RpcPayload<T>, fallback?: string): T {
  if (!payload?.ok) throw clipRpcError(payload?.error, fallback)
  return payload
}

/** Every published campaign, joined or not, with can_join + reason_unavailable. */
export async function fetchClipCampaignsBrowse(): Promise<ClipCampaignBrowseRow[]> {
  const { data, error } = await supabase.rpc('clip_browse_campaigns')
  if (error) throw clipRpcError(error)
  const payload = data as RpcPayload<{ campaigns: ClipCampaignBrowseRow[] }> | null
  return unwrap(payload).campaigns ?? []
}

/** Joins a campaign and returns the issued six-digit code. Idempotent. */
export async function joinClipCampaign(campaignId: string): Promise<ClipJoinResult> {
  const { data, error } = await supabase.rpc('clip_join_campaign', {
    p_campaign_id: campaignId,
  })
  if (error) throw clipRpcError(error)
  const payload = data as RpcPayload<ClipJoinResult> | null
  return unwrap(payload)
}

/** Every participation row with its campaign snapshot and clip counts. */
export async function fetchMyClipCampaigns(): Promise<ClipMyCampaignRow[]> {
  const { data, error } = await supabase.rpc('clip_my_campaigns')
  if (error) throw clipRpcError(error)
  const payload = data as RpcPayload<{ campaigns: ClipMyCampaignRow[] }> | null
  return unwrap(payload).campaigns ?? []
}

/**
 * Submits a published video against a participation (docs §7).
 *
 * Note what is NOT passed: campaign_id, creator_id, the code snapshot and the
 * status. All four are derived server-side from the locked participation, which
 * is why a creator cannot submit into a campaign they did not join, cannot submit
 * as somebody else, and cannot make a clip anything other than pending.
 *
 * `p_note` is accepted because the RPC signature fixes it, validated to 1000
 * characters by the server, and then discarded: `clips` has no note column and
 * writing one to clip_reviews at submission is forbidden so the verification
 * trail holds exactly one row per real admin act. It is therefore not sent.
 */
export async function submitClip(input: {
  participationId: string
  platform: string
  url: string
}): Promise<ClipSubmitResult> {
  const { data, error } = await supabase.rpc('clip_submit_clip', {
    p_participation_id: input.participationId,
    p_platform: input.platform,
    p_url: input.url,
  })
  if (error) throw clipSubmitError(error)
  const payload = data as RpcPayload<ClipSubmitResult> | null
  return unwrap(payload, clipSubmitError('invalid_payload').message)
}

/** The caller's own clips, newest first. Both filters are optional. */
export async function fetchMyClips(filters?: {
  campaignId?: string | null
  status?: string | null
}): Promise<ClipMyClipRow[]> {
  const { data, error } = await supabase.rpc('clip_my_clips', {
    p_campaign_id: filters?.campaignId ?? null,
    p_status: filters?.status ?? null,
  })
  if (error) throw clipRpcError(error)
  const payload = data as RpcPayload<{ clips: ClipMyClipRow[] }> | null
  return unwrap(payload).clips ?? []
}

/**
 * One of the caller's own clips plus its verification trail.
 *
 * `reviews` is legitimately empty in Phase 4: nothing writes clip_reviews until
 * the Phase 5 admin queue exists, so an empty trail is the correct state and not
 * a missing feature.
 */
export async function fetchClipHistory(clipId: string): Promise<ClipHistoryResult> {
  const { data, error } = await supabase.rpc('clip_clip_history', {
    p_clip_id: clipId,
  })
  if (error) throw clipSubmitError(error)
  const payload = data as RpcPayload<ClipHistoryResult> | null
  return unwrap(payload)
}

/**
 * The Clips earnings payload (docs §10§7): totals plus per-participation money.
 *
 * Every figure is derived from `clip_rewards` at read time, so "locked" is never
 * a cached column and a stale cache cannot paint the wrong available balance.
 * This is the single source the earnings header, the My-campaigns money cell and
 * the stop dialog's locked amount all read.
 */
export async function fetchClippedSummary(): Promise<ClipClippedSummary> {
  const { data, error } = await supabase.rpc('creator_clipped_summary')
  if (error) throw clipRpcError(error)
  const payload = data as RpcPayload<ClipClippedSummary> | null
  return unwrap(payload)
}

/**
 * Stops a participation and unlocks the creator's own locked rewards in that
 * campaign only (docs §10§7). The response names exactly what moved, so the
 * confirmation is never a client-side arithmetic guess.
 *
 * `validation_error` (reason over 500 characters) is thrown as a field error
 * carrying the server's own sentence, so the dialog can stay open with the
 * message next to the reason field instead of closing like a failure.
 */
export async function stopClipCampaign(input: {
  participationId: string
  reason?: string | null
}): Promise<ClipStopResult> {
  const { data, error } = await supabase.rpc('clip_stop_campaign', {
    p_participation_id: input.participationId,
    p_reason: input.reason ?? null,
  })
  if (error) throw clipStopError(error)
  const payload = data as
    | ({ ok: true } & ClipStopResult)
    | { ok: false; error?: string; field?: string; message?: string }
    | null
  if (!payload) throw clipStopError('invalid_payload')
  if (!payload.ok) {
    if (payload.error === 'validation_error') {
      throw clipStopFieldError(payload.message ?? CLIP_STOP_FAILED, payload.field ?? 'reason')
    }
    throw clipStopError(payload.error)
  }
  return payload
}
