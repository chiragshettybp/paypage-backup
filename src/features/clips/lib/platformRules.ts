import type { ClipPlatform } from '../../../lib/types'

/**
 * Client mirror of the server's URL rules (docs/clippingphase.md §14,
 * docs/clippingfeature.md §5).
 *
 * This is a CONVENIENCE, never the authority: `clip_submit_clip` re-runs the same
 * chain in the database and the UI always shows the server's message. What this
 * module buys is a creator who learns their link is an ordinary YouTube video
 * rather than a Short before they press submit, instead of after.
 *
 * Every rule here is a deliberate line-for-line mirror of
 * `clip_canonicalize_url` in migration 004. The two are pinned to each other by
 * `platformRules.test.ts` (pattern corpus and idempotence) and by the SQL suite,
 * so a change to one without the other fails a test rather than silently letting
 * a creator submit something the server will refuse.
 *
 * Nothing here performs I/O. A submitted URL is never fetched, never scraped and
 * never checked for reachability (Phase 4 §5, §8).
 */

/** The database caps the stored URL at 500 characters; so does the mirror. */
export const CLIP_URL_MAX_LENGTH = 500

/** The three platforms the schema allows. Order is the display order. */
export const CLIP_SUPPORTED_PLATFORMS: readonly ClipPlatform[] = ['instagram', 'youtube', 'tiktok']

/** Why a submitted link was refused, so the form can say something specific. */
export type ClipUrlRejection =
  | 'empty'
  | 'too_long'
  | 'not_https'
  | 'credentials_in_url'
  | 'bad_host'
  | 'bad_path'
  | 'invalid_platform'

export type ClipUrlCheck =
  | { ok: true; canonical: string }
  | { ok: false; reason: ClipUrlRejection }

/**
 * Identifiers are 5+ characters of the platform's own alphabet. The same shape
 * as the SQL, which is why a two-character id is refused on both sides.
 */
const IDENTIFIER = '[A-Za-z0-9_-]{5,}'

/**
 * Accepted hosts, each mapped to the path shape that host actually uses.
 *
 * Keyed per host rather than per platform on purpose: youtu.be carries the id in
 * the first path segment while the youtube.com hosts carry it under /shorts/,
 * so a single platform-wide pattern would accept `youtube.com/<id>` and
 * `youtu.be/shorts/<id>` - both of which the server refuses. Matching per host
 * is what keeps the mirror and the database from disagreeing.
 *
 * The host list is matched by EQUALITY and never by suffix, which is what
 * refuses `instagram.com.evil.tld` and a Cyrillic homograph host alike.
 * `m.youtube.com` is kept because it is a real YouTube host and not a `www.`
 * prefix, so folding it away would change the identity of the link.
 */
const RULES: Record<ClipPlatform, Record<string, RegExp>> = {
  instagram: {
    'instagram.com': new RegExp(`^/(?:reel|reels|p|tv)/${IDENTIFIER}$`),
  },
  youtube: {
    'youtu.be': new RegExp(`^/${IDENTIFIER}$`),
    'youtube.com': new RegExp(`^/shorts/${IDENTIFIER}$`),
    'm.youtube.com': new RegExp(`^/shorts/${IDENTIFIER}$`),
  },
  tiktok: {
    'tiktok.com': new RegExp(`^/@[A-Za-z0-9_.]+/video/[0-9]+$`),
  },
}

/** Accepted-pattern hint shown under the URL field, per platform (docs §14). */
export const CLIP_URL_HINTS: Record<ClipPlatform, string> = {
  instagram: 'Paste a reel link, e.g. https://instagram.com/reel/XXXXXXXX',
  youtube: 'Paste a Short link, e.g. https://youtube.com/shorts/XXXXXXXX or https://youtu.be/XXXXXXXX',
  tiktok: 'Paste a video link, e.g. https://tiktok.com/@you/video/1234567890',
}

function isClipPlatform(value: string | null | undefined): value is ClipPlatform {
  return value != null && (CLIP_SUPPORTED_PLATFORMS as readonly string[]).includes(value)
}

/**
 * Validates a submitted link and returns its canonical form, mirroring
 * `clip_canonicalize_url` exactly: https only, length capped, credentials and
 * ports refused, scheme and host lowercased, a leading `www.` folded away, path
 * case preserved, fragment and query dropped, trailing slashes trimmed.
 */
export function checkClipUrl(platform: string | null | undefined, rawUrl: string | null | undefined): ClipUrlCheck {
  if (!isClipPlatform(platform)) return { ok: false, reason: 'invalid_platform' }

  const url = rawUrl ?? ''
  if (url.trim() === '') return { ok: false, reason: 'empty' }

  // The length is measured on the submitted value, before any trimming, because
  // that is what would be stored.
  if (url.length > CLIP_URL_MAX_LENGTH) return { ok: false, reason: 'too_long' }

  if (!/^https:\/\//i.test(url)) return { ok: false, reason: 'not_https' }

  const rest = url.replace(/^https:\/\//i, '')
  const slash = rest.indexOf('/')
  const authority = slash === -1 ? rest : rest.slice(0, slash)
  const path = slash === -1 ? '' : rest.slice(slash)

  // Credentials or a port in the authority are refused outright. This is also
  // what refuses `user@instagram.com.evil.tld`, since the host is compared by
  // equality and never by suffix.
  //
  // The two share one reason because the SQL shares one, and a single "malformed
  // authority" sentence keeps the client and the server from disagreeing about
  // which of the two a creator got wrong.
  if (authority.includes('@') || authority.includes(':')) {
    return { ok: false, reason: 'credentials_in_url' }
  }

  let host = authority.toLowerCase()
  if (host.startsWith('www.')) host = host.slice(4)

  const rule = RULES[platform][host]
  if (!rule) return { ok: false, reason: 'bad_host' }

  // Fragment first, then query - matching split_part(split_part(x,'#',1),'?',1)
  // so `?a=1#frag` and `#frag?a=1` both collapse to nothing after the path.
  let cleanPath = path.split('#')[0].split('?')[0]
  cleanPath = cleanPath.replace(/\/+$/, '')

  if (!rule.test(cleanPath)) return { ok: false, reason: 'bad_path' }

  return { ok: true, canonical: `https://${host}${cleanPath}` }
}

/** The canonical form, or null when the link is not acceptable. */
export function canonicalizeClipUrl(
  platform: string | null | undefined,
  rawUrl: string | null | undefined,
): string | null {
  const result = checkClipUrl(platform, rawUrl)
  return result.ok ? result.canonical : null
}

export function isValidClipUrl(platform: string | null | undefined, rawUrl: string | null | undefined): boolean {
  return checkClipUrl(platform, rawUrl).ok
}

/**
 * A live host check for the form: true only when the link's host is one this
 * platform accepts, whatever the rest of the path looks like. Used to grey out
 * the submit button early without pretending the link is fully valid.
 */
export function clipUrlHostMatches(platform: string | null | undefined, rawUrl: string | null | undefined): boolean {
  if (!isClipPlatform(platform)) return false
  const url = rawUrl ?? ''
  if (!/^https:\/\//i.test(url)) return false
  const rest = url.replace(/^https:\/\//i, '')
  const slash = rest.indexOf('/')
  const authority = slash === -1 ? rest : rest.slice(0, slash)
  if (authority.includes('@') || authority.includes(':')) return false
  let host = authority.toLowerCase()
  if (host.startsWith('www.')) host = host.slice(4)
  return Boolean(RULES[platform][host])
}

/** The per-rejection sentence shown under the URL field. */
export const CLIP_URL_REJECTION_COPY: Record<ClipUrlRejection, string> = {
  empty: 'Paste the link to your published video.',
  too_long: `That link is too long — keep it under ${CLIP_URL_MAX_LENGTH} characters.`,
  not_https: 'The link must start with https://',
  // One sentence for both credentials and a non standard port, because the two
  // share a reason here exactly as they share one in the SQL. Telling a creator
  // to "remove the username" when their link merely had a port would send them
  // editing the wrong thing.
  credentials_in_url:
    'That link contains a username, password or port. Paste the plain share link instead.',
  bad_host: 'That is not a link from the platform you selected.',
  bad_path: 'That link is not a reel, Short or video of the kind this campaign accepts.',
  invalid_platform: 'Choose a platform first.',
}
