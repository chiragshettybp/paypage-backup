import { supabase } from '../../../lib/supabase'
import { adminRpcError } from './errors'
import type { AdminPinErrorCode } from './types'

const PIN_ERROR_MESSAGES: Record<Exclude<AdminPinErrorCode, 'not_authorized'>, string> = {
  invalid_pin_format: 'Enter a 6-digit PIN.',
  invalid_pin: 'That PIN isn’t correct. Please try again.',
  pin_not_set: 'No Admin PIN is set yet. Set one first.',
  pin_required: 'Enter the current Admin PIN to make this change.',
  pin_reused: 'That PIN was used recently. Choose a different one.',
  rate_limited: 'Too many failed attempts. Please wait a minute and try again.',
}

export class AdminPinError extends Error {
  readonly code: AdminPinErrorCode
  attemptsRemaining?: number
  retryAfterSeconds?: number

  constructor(
    code: AdminPinErrorCode,
    message?: string,
    extra?: { attemptsRemaining?: number; retryAfterSeconds?: number },
  ) {
    super(
      message ?? (code === 'not_authorized'
        ? 'You don’t have access to this information.'
        : PIN_ERROR_MESSAGES[code]),
    )
    this.name = 'AdminPinError'
    this.code = code
    if (extra?.attemptsRemaining != null) this.attemptsRemaining = extra.attemptsRemaining
    if (extra?.retryAfterSeconds != null) this.retryAfterSeconds = extra.retryAfterSeconds
  }
}

/** Thrown when a PIN-gated action was waiting for unlock and the prompt was dismissed. */
export class AdminUnlockCancelled extends Error {
  constructor() {
    super('The Admin PIN prompt was closed — the action was cancelled.')
    this.name = 'AdminUnlockCancelled'
  }
}

type PinFailureResult = {
  ok?: boolean
  error?: AdminPinErrorCode
  attempts_remaining?: number
  retry_after_seconds?: number
}

function failFromResult(result: PinFailureResult): AdminPinError {
  const code: AdminPinErrorCode = result?.error ?? 'invalid_pin'
  return new AdminPinError(code, undefined, {
    attemptsRemaining: result?.attempts_remaining,
    retryAfterSeconds: result?.retry_after_seconds,
  })
}

export interface AdminPinStatusInfo {
  pin_set: boolean
  set_at: string | null
  last_changed_at: string | null
  expiry_minutes: number
  failed_attempts: number
  rate_limited: boolean
}

export async function fetchAdminPinStatus(): Promise<AdminPinStatusInfo> {
  const { data, error } = await supabase.rpc('admin_pin_status')
  if (error) throw adminRpcError(error)
  return data as AdminPinStatusInfo
}

export interface AdminPinGrantStatus {
  verified: boolean
  expires_at: string | null
}

/**
 * Whether this admin holds a live PIN session grant. Read-only probe the
 * provider uses to restore verification without prompting: true means the
 * server will accept a null PIN token on protected RPCs until expires_at.
 */
export async function fetchPinGrantStatus(): Promise<AdminPinGrantStatus> {
  const { data, error } = await supabase.rpc('admin_pin_session_status')
  if (error) throw adminRpcError(error)
  const result = (data ?? {}) as Partial<AdminPinGrantStatus>
  return { verified: result.verified === true, expires_at: result.expires_at ?? null }
}

/**
 * Ends the caller's PIN session grant (logout, manual lock). Best-effort by
 * design: a missing grant, a dead session or a network failure all resolve
 * quietly, because locking must never trap the admin. The server-side expiry
 * remains the authoritative end of verification.
 */
export async function revokePinGrant(): Promise<void> {
  try {
    const { error } = await supabase.rpc('admin_pin_revoke_grant')
    if (error) throw adminRpcError(error)
  } catch {
    // Best effort: expiry still ends verification server-side.
  }
}

export interface AdminVerifiedSession {
  token: string
  expiresAt: string
}

export async function verifyAdminAccess(pin: string): Promise<AdminVerifiedSession> {
  const { data, error } = await supabase.rpc('admin_verify_access', { p_pin: pin })
  if (error) throw adminRpcError(error)
  const result = data as PinFailureResult & { token?: string; expires_at?: string }
  if (!result?.ok) throw failFromResult(result)
  if (!result.token || !result.expires_at) {
    throw new AdminPinError('not_authorized', 'We couldn’t finish that. Please try again.')
  }
  return { token: result.token, expiresAt: result.expires_at }
}

export interface SetAdminPinInput {
  pin: string
  token?: string | null
}

export async function setAdminPin(input: SetAdminPinInput): Promise<void> {
  const { data, error } = await supabase.rpc('admin_set_pin', {
    p_pin: input.pin,
    p_pin_token: input.token ?? null,
  })
  if (error) throw adminRpcError(error)
  const result = data as PinFailureResult
  if (!result?.ok) throw failFromResult(result)
}

export async function rotateAdminTokenSecret(token: string | null): Promise<void> {
  const { data, error } = await supabase.rpc('admin_rotate_token_secret', {
    p_pin_token: token,
  })
  if (error) throw adminRpcError(error)
  const result = data as PinFailureResult
  if (!result?.ok) throw failFromResult(result)
}