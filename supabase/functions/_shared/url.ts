// C5 — pure URL sanitizer for user-supplied links, enforced server-side at the
// trust boundary. Mirrors the render-side contract in src/lib/safeUrl.ts:
// allow same-origin paths, fragments, http(s) and mailto; drop everything else
// (javascript:, data:, vbscript:, protocol-relative `//host`). Dependency-free
// so it can be unit-tested from the Vite/Vitest suite.

const SAFE_LINK_SCHEME_RE = /^(https?:\/\/|mailto:)/i

/** Returns the safe link, or null when the value is empty or not allowed. */
export function safeLinkOrNull(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed
  if (trimmed.startsWith('#')) return trimmed
  if (SAFE_LINK_SCHEME_RE.test(trimmed)) return trimmed
  return null
}
