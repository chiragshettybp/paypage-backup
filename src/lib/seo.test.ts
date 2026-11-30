import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { absoluteUrl, applySeo, type SeoOptions } from './seo'

const head = document.head
const clearHead = () => {
  head.innerHTML = ''
}

const meta = (sel: string) => head.querySelector(sel)?.getAttribute('content') ?? null

describe('absoluteUrl', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SITE_URL', 'https://paypage.app/')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('passes absolute URLs through', () => {
    expect(absoluteUrl('https://example.com/x')).toBe('https://example.com/x')
  })

  it('joins root-relative paths to the configured origin', () => {
    expect(absoluteUrl('/pricing')).toBe('https://paypage.app/pricing')
    expect(absoluteUrl('pricing')).toBe('https://paypage.app/pricing')
  })

  it('returns undefined for empty input', () => {
    expect(absoluteUrl(undefined)).toBeUndefined()
  })
})

describe('applySeo', () => {
  beforeEach(() => {
    clearHead()
    vi.stubEnv('VITE_SITE_URL', 'https://paypage.app')
  })
  afterEach(() => {
    clearHead()
    vi.unstubAllEnvs()
  })

  it('sets title, description, canonical and social tags for a public page', () => {
    const options: SeoOptions = {
      title: 'PayPage — Pricing',
      description: 'Simple pricing for creators.',
      path: '/pricing',
    }
    applySeo(options)

    expect(document.title).toBe('PayPage — Pricing')
    expect(meta('meta[name="description"]')).toBe('Simple pricing for creators.')
    expect(head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://paypage.app/pricing',
    )
    expect(meta('meta[property="og:title"]')).toBe('PayPage — Pricing')
    expect(meta('meta[property="og:url"]')).toBe('https://paypage.app/pricing')
    expect(meta('meta[property="og:site_name"]')).toBe('PayPage')
    expect(meta('meta[property="og:type"]')).toBe('website')
    expect(meta('meta[name="twitter:card"]')).toBe('summary')
  })

  it('is idempotent — re-applying does not duplicate tags', () => {
    applySeo({ title: 'A', path: '/a' })
    applySeo({ title: 'A', path: '/a' })
    expect(head.querySelectorAll('meta[property="og:title"]')).toHaveLength(1)
    expect(head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
  })

  it('marks private pages noindex and clears it on the next public render', () => {
    applySeo({ title: 'Dashboard', noindex: true })
    expect(meta('meta[name="robots"]')).toBe('noindex, nofollow')
    // No canonical on a noindexed page.
    expect(head.querySelector('link[rel="canonical"]')).toBeNull()

    applySeo({ title: 'PayPage', path: '/' })
    expect(head.querySelector('meta[name="robots"]')).toBeNull()
    expect(head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://paypage.app/',
    )
  })

  it('removes a canonical inherited from the static entry document on a noindex page', () => {
    // index.html ships <link rel="canonical" href="https://paypage.app/">; the
    // first client render of a private route must not leave it in place.
    head.innerHTML = '<link rel="canonical" href="https://paypage.app/" />'
    applySeo({ title: 'Dashboard', noindex: true })
    expect(head.querySelector('link[rel="canonical"]')).toBeNull()
    expect(head.querySelector('meta[property="og:url"]')).toBeNull()
    expect(meta('meta[name="robots"]')).toBe('noindex, nofollow')
  })

  it('omits og:image unless one is supplied and upgrades the card type then', () => {
    applySeo({ title: 'X', path: '/x' })
    expect(meta('meta[property="og:image"]')).toBeNull()
    expect(meta('meta[name="twitter:card"]')).toBe('summary')

    applySeo({ title: 'X', path: '/x', image: '/logo.png' })
    expect(meta('meta[property="og:image"]')).toBe('https://paypage.app/logo.png')
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image')
  })

  it('leaves prior description untouched when a page supplies none', () => {
    applySeo({ title: 'A', description: 'first', path: '/a' })
    applySeo({ title: 'B', path: '/b' })
    expect(meta('meta[name="description"]')).toBe('first')
  })
})
