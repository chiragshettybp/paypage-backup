/**
 * SEO / head management for the single-page app (Workstream I).
 *
 * Everything is client-applied: the build is a static SPA, so crawlers that
 * execute JavaScript (Google, Bing) see the tags after hydration, and crawlers
 * that do not are handled by `robots.txt` + the `X-Robots-Tag` response header
 * (see `public/robots.txt` and `vercel.json`). There is no prerenderer because
 * only the marketing + storefront routes need indexing, and inventing one would
 * duplicate the router.
 *
 * The rules encoded here:
 *   - public pages get a canonical URL, a description, Open Graph / Twitter
 *     cards so shared links preview correctly;
 *   - private surfaces (dashboard, admin, checkout, auth) are marked
 *     `noindex` on every render and can be un-set when navigating back out;
 *   - nothing here ever invents data — callers pass what the page truly shows.
 */

import { useEffect } from 'react'

const SITE_NAME = 'PayPage'

export interface SeoOptions {
  /** Page title, already formatted (e.g. "PayPage — one link to sell…"). */
  title?: string
  /** Meta description. Keep under ~160 chars. */
  description?: string
  /** Path for the canonical/og:url, e.g. `/pricing` or `/alice`. */
  path?: string
  /** Absolute or root-relative image for og:image/twitter:image. */
  image?: string
  /** og:type; defaults to 'website'. */
  type?: string
  /** When true the page is excluded from search indexes. */
  noindex?: boolean
}

function upsertMeta(selector: string, attrs: Record<string, string>, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector)
  if (!el) {
    el = document.createElement('meta')
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function upsertLink(rel: string, href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', rel)
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

/** Collapse whitespace and clamp free text (bios, product copy) to meta length. */
export function clipDescription(text: string | null | undefined, max = 160): string | undefined {
  if (!text) return undefined
  const collapsed = text.replace(/\s+/g, ' ').trim()
  if (!collapsed) return undefined
  if (collapsed.length <= max) return collapsed
  const cut = collapsed.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/** Absolute URL from a root-relative path (or pass through absolute URLs). */
export function absoluteUrl(path: string | undefined): string | undefined {
  if (!path) return undefined
  if (/^https?:\/\//i.test(path)) return path
  const origin =
    (import.meta.env.VITE_SITE_URL ?? '').replace(/\/+$/, '') ||
    (typeof location !== 'undefined' ? location.origin : '')
  if (!origin) return path
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`
}

/** Apply head tags. Idempotent: safe to call on every route change. */
export function applySeo(options: SeoOptions): void {
  if (typeof document === 'undefined') return
  const { title, description, path, image, type, noindex } = options

  if (title) document.title = title

  if (description) upsertMeta('meta[name="description"]', { name: 'description' }, description)

  // Canonical only for indexable pages: a noindex page (dashboard, checkout,
  // auth) has nothing to consolidate, and a self-referential canonical there
  // would just be noise in the head. When noindex we also REMOVE any canonical
  // inherited from index.html — otherwise a private page would ship a
  // contradictory "canonical → home" alongside "noindex" (the static entry
  // document supplies one before React mounts).
  const canonical =
    noindex || typeof location === 'undefined'
      ? undefined
      : absoluteUrl(path) ?? location.origin + location.pathname
  if (canonical) {
    upsertLink('canonical', canonical)
    upsertMeta('meta[property="og:url"]', { property: 'og:url' }, canonical)
  } else if (noindex) {
    document.head.querySelector('link[rel="canonical"]')?.remove()
    document.head.querySelector('meta[property="og:url"]')?.remove()
  }

  if (title) {
    upsertMeta('meta[property="og:title"]', { property: 'og:title' }, title)
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title' }, title)
  }
  if (description) {
    upsertMeta('meta[property="og:description"]', { property: 'og:description' }, description)
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description' }, description)
  }
  upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name' }, SITE_NAME)
  upsertMeta('meta[property="og:type"]', { property: 'og:type' }, type ?? 'website')

  if (image) {
    const url = absoluteUrl(image)
    if (url) {
      upsertMeta('meta[property="og:image"]', { property: 'og:image' }, url)
      upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image' }, url)
    }
  }
  upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card' }, image ? 'summary_large_image' : 'summary')

  // Indexing control. Written every render so a private page visited before a
  // public one never leaves a stale `noindex` (or a stale `index`) behind.
  const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')
  if (noindex) {
    upsertMeta('meta[name="robots"]', { name: 'robots' }, 'noindex, nofollow')
  } else if (robots) {
    robots.remove()
  }
}

/**
 * React hook wrapper. Pass only what the current page genuinely has; fields you
 * omit are left untouched (except `noindex`, which always resolves so route
 * changes cannot leak the previous page's directive).
 */
export function useSeo(options: SeoOptions): void {
  const key = JSON.stringify(options)
  useEffect(() => {
    applySeo(options)
    // `key` keeps the effect cheap and correct without listing every field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}
