/**
 * Centralized URL sanitizer for user, creator, and actor-controlled hrefs.
 *
 * PayPage renders many links whose destination is not a trusted constant:
 * storefront button/card links, social links, clip submission URLs, session
 * meeting links, and Drive briefs. Without scheme validation any of these
 * becomes stored XSS — a `javascript:`/`data:` URI executes in a visitor's or
 * admin's browser, and since auth tokens live in localStorage that is a direct
 * account-takeover path.
 *
 * Allow, by default, only: same-origin path links (`/...`), fragments (`#...`),
 * `http:`/`https:`, and `mailto:`. Everything else (javascript:, data:, vbscript:,
 * protocol-relative `//host`) is rejected → the caller falls back to a safe href.
 */
const SAFE_SCHEME = /^(https?:\/\/|mailto:)/i

export function safeUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined

  // Same-document / same-origin-path links (an open-redirect to another host is
  // not possible here: protocol-relative `//host` is explicitly excluded).
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed
  if (trimmed.startsWith('#')) return trimmed

  // Only explicit, non-executable schemes are allowed. `javascript:` uses mixed
  // case/whitespace tricks, so match case-insensitively on the trimmed string.
  if (SAFE_SCHEME.test(trimmed)) return trimmed

  return undefined
}

/** Safe href for an anchor: a sanitized value, or '#' so the element stays a
 *  non-navigating, non-executing anchor instead of dropping semantics. */
export function safeHref(value: string | null | undefined): string {
  return safeUrl(value) ?? '#'
}
