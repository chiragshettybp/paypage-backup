import { supabase } from '../../../lib/supabase'
import type { AutoDMAccess, AutoDMHistoryEntry, AutoDMSubmitResult } from './types'

/** Raw row shape from creator_autodm_access(). */
interface AccessRow {
  ok: boolean
  status: AutoDMAccess['status']
  request_id: string | null
  instagram_handle: string | null
  admin_note: string | null
  requested_at: string | null
  reviewed_at: string | null
  attempts: number
}

/**
 * The creator's current AutoDM access snapshot.
 *
 * `creator_id` is never sent from the browser — the RPC derives it from
 * auth.uid(), so a creator cannot read another creator's request by tampering
 * with the request payload.
 */
export async function fetchAutoDMAccess(): Promise<AutoDMAccess> {
  const { data, error } = await supabase.rpc('creator_autodm_access')
  if (error) throw error

  const row = data as AccessRow | null
  if (!row || typeof row !== 'object') {
    throw new Error('Could not load AutoDM access.')
  }

  return {
    status: row.status,
    requestId: row.request_id,
    instagramHandle: row.instagram_handle,
    adminNote: row.admin_note,
    requestedAt: row.requested_at,
    reviewedAt: row.reviewed_at,
    attempts: Number(row.attempts ?? 0),
  }
}

interface HistoryRow {
  id: string
  instagram_handle: string
  note: string | null
  status: AutoDMHistoryEntry['status']
  admin_note: string | null
  created_at: string
  reviewed_at: string | null
  attempt_no: number
}

/** Every attempt this creator has made, newest first. Rejected attempts are
 *  preserved so a re-request shows the full trail rather than erasing it. */
export async function fetchAutoDMHistory(): Promise<AutoDMHistoryEntry[]> {
  const { data, error } = await supabase.rpc('creator_autodm_history')
  if (error) throw error

  const rows = (data ?? []) as HistoryRow[]
  return rows.map((row) => ({
    id: row.id,
    instagramHandle: row.instagram_handle,
    note: row.note,
    status: row.status,
    adminNote: row.admin_note,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    attemptNo: Number(row.attempt_no ?? 0),
  }))
}

/**
 * Submit a request (or a re-request after a rejection).
 *
 * The RPC returns {ok:false, error} rather than raising for expected
 * validation failures, so we surface the code to the caller and let the form
 * decide which field to mark. Only a transport failure throws.
 */
export async function submitAutoDMRequest(
  instagramHandle: string,
  note: string | null,
): Promise<AutoDMSubmitResult> {
  const { data, error } = await supabase.rpc('creator_submit_autodm_request', {
    p_instagram_handle: instagramHandle,
    p_note: note,
  })
  if (error) throw error

  const result = data as AutoDMSubmitResult | null
  if (!result || typeof result !== 'object') {
    throw new Error('Could not submit your request. Please try again.')
  }
  return result
}