import type { AutoDMStatus, AutoDMRequestStatus } from '../../../lib/types'

/** What the creator sees right now. `none` means no request has ever been made. */
export interface AutoDMAccess {
  status: AutoDMStatus
  requestId: string | null
  instagramHandle: string | null
  /** Present only on a rejection — the admin's reason. Never sent for other
   *  statuses, so a stale value cannot leak across a state change. */
  adminNote: string | null
  requestedAt: string | null
  reviewedAt: string | null
  attempts: number
}

/** One past submission attempt, newest first, with attempt_no derived server-side. */
export interface AutoDMHistoryEntry {
  id: string
  instagramHandle: string
  note: string | null
  status: AutoDMRequestStatus
  adminNote: string | null
  createdAt: string
  reviewedAt: string | null
  attemptNo: number
}

/** Result envelope from creator_submit_autodm_request. */
export interface AutoDMSubmitResult {
  ok: boolean
  error?: AutoDMSubmitError
  id?: string
  status?: AutoDMRequestStatus
  instagramHandle?: string
  createdAt?: string
  attemptNo?: number
}

export type AutoDMSubmitError =
  | 'handle_required'
  | 'handle_length'
  | 'handle_invalid'
  | 'note_too_long'
  | 'already_approved'
  | 'request_pending'