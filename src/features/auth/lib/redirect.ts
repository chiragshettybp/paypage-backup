import type { Location } from 'react-router-dom'

interface LocationState {
  from?: { pathname?: string; search?: string }
}

function isSafeInternalPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\')
}

export function resolvePostAuthRedirect(location: Location): string | null {
  const params = new URLSearchParams(location.search)
  const queryRedirect = params.get('redirect')
  const state = location.state as LocationState | null
  const stateFrom = state?.from
    ? `${state.from.pathname ?? ''}${state.from.search ?? ''}`
    : null

  for (const candidate of [queryRedirect, stateFrom]) {
    if (candidate && isSafeInternalPath(candidate)) return candidate
  }

  return null
}

export function safeRedirect(path: string | null | undefined): string | null {
  if (!path) return null
  return isSafeInternalPath(path) ? path : null
}
