import { useQuery } from '@tanstack/react-query'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { checkUsernameAvailability, validateUsernameFormat } from '../../../lib/validators'

export type UsernameStatus =
  | 'idle'
  | 'invalid'
  | 'checking'
  | 'available'
  | 'unavailable'
  | 'error'

export interface UsernameAvailabilityState {
  status: UsernameStatus
  message: string | null
  available: boolean
  normalized: string
}

const REASON_MESSAGES: Record<string, string> = {
  length: 'Username must be 3–20 characters.',
  format: 'Start with a letter and use only lowercase letters, numbers and single underscores.',
  reserved: 'That username is reserved.',
  taken: 'That username is already taken.',
}

function messageForReason(reason: string | null | undefined): string {
  if (!reason) return 'That username is not available.'
  return REASON_MESSAGES[reason] ?? 'That username is not available.'
}

export function useUsernameAvailable(
  rawUsername: string,
  options?: { enabled?: boolean; excludeId?: string },
): UsernameAvailabilityState {
  const enabled = options?.enabled ?? true
  const trimmed = rawUsername.trim().toLowerCase()
  const debounced = useDebouncedValue(trimmed, 400)
  const immediateFormat = validateUsernameFormat(trimmed)
  const debouncedFormat = validateUsernameFormat(debounced)

  const query = useQuery({
    queryKey: ['username-available', debounced, options?.excludeId ?? null],
    queryFn: () => checkUsernameAvailability(debounced, options?.excludeId),
    enabled: enabled && debounced.length > 0 && debouncedFormat.valid,
    staleTime: 30_000,
    retry: 1,
  })

  if (!enabled || trimmed.length === 0) {
    return { status: 'idle', message: null, available: false, normalized: trimmed }
  }

  if (!immediateFormat.valid) {
    return {
      status: 'invalid',
      message: messageForReason(immediateFormat.reason),
      available: false,
      normalized: trimmed,
    }
  }

  if (trimmed !== debounced) {
    return { status: 'checking', message: null, available: false, normalized: trimmed }
  }

  if (query.isError) {
    return {
      status: 'error',
      message: 'Could not check availability. Please try again.',
      available: false,
      normalized: trimmed,
    }
  }

  if (query.isFetching && !query.data) {
    return { status: 'checking', message: null, available: false, normalized: trimmed }
  }

  if (query.data) {
    if (query.data.available) {
      return {
        status: 'available',
        message: `@${trimmed} is available`,
        available: true,
        normalized: trimmed,
      }
    }
    return {
      status: 'unavailable',
      message: messageForReason(query.data.reason),
      available: false,
      normalized: trimmed,
    }
  }

  return { status: 'checking', message: null, available: false, normalized: trimmed }
}
