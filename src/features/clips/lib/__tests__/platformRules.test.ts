import { describe, expect, it } from 'vitest'
import {
  canonicalizeClipUrl,
  checkClipUrl,
  CLIP_URL_MAX_LENGTH,
  CLIP_URL_REJECTION_COPY,
  clipUrlHostMatches,
  isValidClipUrl,
} from '../platformRules'

/**
 * These cases are the client half of a contract the database also enforces in
 * clip_canonicalize_url, so each expectation is stated as "what the server would
 * store" rather than as whatever the regex happens to return.
 */
describe('canonicalizeClipUrl', () => {
  it('drops a leading www. and a trailing slash, matching the SQL www-strip', () => {
    expect(canonicalizeClipUrl('instagram', 'https://www.instagram.com/reel/AbC123Xyz/')).toBe(
      'https://instagram.com/reel/AbC123Xyz',
    )
  })

  it('lower-cases the host, so a pasted mixed-case link still canonicalises', () => {
    expect(canonicalizeClipUrl('instagram', 'https://INSTAGRAM.COM/reel/AbC123Xyz')).toBe(
      'https://instagram.com/reel/AbC123Xyz',
    )
  })

  it('refuses m.instagram.com, matching the SQL which requires an exact instagram.com', () => {
    // Only YouTube keeps a mobile host. Instagram's is refused on both sides, so
    // a creator is told rather than silently having the link rewritten.
    expect(checkClipUrl('instagram', 'https://m.instagram.com/reel/AbC123Xyz')).toEqual({
      ok: false,
      reason: 'bad_host',
    })
  })

  it('accepts /reels, /p and /tv, because creators post there too', () => {
    expect(canonicalizeClipUrl('instagram', 'https://instagram.com/reels/AbC123Xyz')).toBe(
      'https://instagram.com/reels/AbC123Xyz',
    )
    expect(canonicalizeClipUrl('instagram', 'https://instagram.com/p/AbC123Xyz')).toBe(
      'https://instagram.com/p/AbC123Xyz',
    )
    expect(canonicalizeClipUrl('instagram', 'https://instagram.com/tv/AbC123Xyz')).toBe(
      'https://instagram.com/tv/AbC123Xyz',
    )
  })

  /**
   * youtu.be is NOT folded into youtube.com/shorts, because the SQL canonical
   * form keeps the host it was given (`'https://' || v_host || v_path`). This
   * test exists to pin that down: if the server ever starts folding, this is the
   * assertion that should fail first and point at both files at once.
   */
  it('keeps youtu.be distinct from youtube.com, as the server does', () => {
    expect(canonicalizeClipUrl('youtube', 'https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://youtu.be/dQw4w9WgXcQ',
    )
    expect(canonicalizeClipUrl('youtube', 'https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe(
      'https://m.youtube.com/shorts/dQw4w9WgXcQ',
    )
  })

  it('retains the @handle on a tiktok url so two users cannot collide', () => {
    expect(canonicalizeClipUrl('tiktok', 'https://www.tiktok.com/@chirag/video/7400000000000000000')).toBe(
      'https://tiktok.com/@chirag/video/7400000000000000000',
    )
  })

  it('preserves identifier case, because instagram and youtube ids are case sensitive', () => {
    expect(canonicalizeClipUrl('instagram', 'https://instagram.com/reel/aBcDeFgH12')).toBe(
      'https://instagram.com/reel/aBcDeFgH12',
    )
  })

  it('drops the query and fragment, which carry no identity', () => {
    expect(canonicalizeClipUrl('instagram', 'https://instagram.com/reel/AbC123Xyz/?utm_source=x#frag')).toBe(
      'https://instagram.com/reel/AbC123Xyz',
    )
  })

  it('is idempotent, because a canonical url is re-accepted by the submit form', () => {
    const once = canonicalizeClipUrl('tiktok', 'https://www.tiktok.com/@chirag/video/7400')
    expect(canonicalizeClipUrl('tiktok', once)).toBe(once)
  })
})

describe('checkClipUrl rejections', () => {
  it('refuses a non-https link rather than trusting http to redirect', () => {
    expect(checkClipUrl('instagram', 'http://instagram.com/reel/AbC123Xyz')).toEqual({
      ok: false,
      reason: 'not_https',
    })
  })

  it('refuses embedded credentials', () => {
    expect(checkClipUrl('instagram', 'https://user:pw@instagram.com/reel/AbC123Xyz')).toEqual({
      ok: false,
      reason: 'credentials_in_url',
    })
  })

  it('refuses a non standard port, and says so without blaming the username', () => {
    const result = checkClipUrl('instagram', 'https://instagram.com:8443/reel/AbC123Xyz')
    expect(result).toEqual({ ok: false, reason: 'credentials_in_url' })
    expect(CLIP_URL_REJECTION_COPY.credentials_in_url).toMatch(/port/i)
  })

  it('refuses a lookalike host rather than accepting any suffix match', () => {
    expect(checkClipUrl('instagram', 'https://instagram.com.evil.test/reel/AbC123Xyz')).toEqual({
      ok: false,
      reason: 'bad_host',
    })
  })

  it('refuses the right host with the wrong path shape', () => {
    expect(checkClipUrl('instagram', 'https://instagram.com/stories/someone/123').ok).toBe(false)
    expect(checkClipUrl('youtube', 'https://youtube.com/watch?v=dQw4w9WgXcQ').ok).toBe(false)
    expect(checkClipUrl('youtube', 'https://youtube.com/dQw4w9WgXcQ').ok).toBe(false)
    expect(checkClipUrl('youtube', 'https://youtu.be/shorts/dQw4w9WgXcQ').ok).toBe(false)
    expect(checkClipUrl('tiktok', 'https://tiktok.com/@chirag').ok).toBe(false)
  })

  it('refuses a platform link submitted under the wrong platform', () => {
    expect(checkClipUrl('tiktok', 'https://instagram.com/reel/AbC123Xyz')).toEqual({
      ok: false,
      reason: 'bad_host',
    })
  })

  it('refuses an unknown platform before it ever looks at the url', () => {
    expect(checkClipUrl('vimeo', 'https://vimeo.com/12345')).toEqual({
      ok: false,
      reason: 'invalid_platform',
    })
    expect(checkClipUrl(null, 'https://instagram.com/reel/AbC123Xyz')).toEqual({
      ok: false,
      reason: 'invalid_platform',
    })
  })

  it('refuses a malformed url without throwing', () => {
    expect(checkClipUrl('instagram', 'not a url').ok).toBe(false)
    expect(checkClipUrl('instagram', '').ok).toBe(false)
    expect(checkClipUrl('instagram', '   ').ok).toBe(false)
    expect(checkClipUrl('instagram', null).ok).toBe(false)
  })

  it('refuses an identifier that is too short to be real', () => {
    expect(checkClipUrl('youtube', 'https://youtu.be/abc')).toEqual({ ok: false, reason: 'bad_path' })
  })

  it('refuses a link longer than the server accepts, before anything else', () => {
    const long = `https://instagram.com/reel/AbC123Xyz?x=${'a'.repeat(CLIP_URL_MAX_LENGTH)}`
    expect(checkClipUrl('instagram', long)).toEqual({ ok: false, reason: 'too_long' })
  })

  it('gives every refusal reason a sentence, so no code is ever shown to a creator', () => {
    for (const reason of Object.keys(CLIP_URL_REJECTION_COPY)) {
      expect(CLIP_URL_REJECTION_COPY[reason as keyof typeof CLIP_URL_REJECTION_COPY]).toBeTruthy()
    }
  })
})

describe('isValidClipUrl and clipUrlHostMatches', () => {
  it('agrees with checkClipUrl', () => {
    expect(isValidClipUrl('youtube', 'https://youtu.be/dQw4w9WgXcQ')).toBe(true)
    expect(isValidClipUrl('youtube', 'https://youtube.com/watch?v=x')).toBe(false)
    expect(isValidClipUrl(undefined, 'https://youtube.com/shorts/dQw4w9WgXcQ')).toBe(false)
  })

  it('lets the host check pass on a right-host-wrong-path link, so the form can guide rather than block', () => {
    expect(clipUrlHostMatches('youtube', 'https://youtu.be/dQw4w9WgXcQ')).toBe(true)
    expect(clipUrlHostMatches('youtube', 'https://youtube.com/watch?v=x')).toBe(true)
    expect(clipUrlHostMatches('youtube', 'https://vimeo.com/12345')).toBe(false)
    expect(clipUrlHostMatches('youtube', 'http://youtu.be/dQw4w9WgXcQ')).toBe(false)
  })
})
