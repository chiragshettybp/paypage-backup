import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Scrolls to the top of the page on every route change so navigation never
 * lands mid-page. Scroll restoration is set to manual so browser back/forward
 * also starts at the top (consistent with "always open at top").
 *
 * When the route carries a hash (the footer deep-links into /developers#webhooks)
 * the matching element wins instead, with a one-frame retry so anchors work even
 * when the target renders after the route commits.
 */
export function ScrollToTop() {
  const { pathname, hash } = useLocation()

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'
    }
  }, [])

  useEffect(() => {
    const scrollToHash = (): boolean => {
      if (!hash || hash === '#') return false
      const target = document.getElementById(decodeURIComponent(hash.slice(1)))
      if (!target) return false
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return true
    }

    if (hash && hash !== '#') {
      if (scrollToHash()) return
      const frame = requestAnimationFrame(() => {
        scrollToHash()
      })
      return () => cancelAnimationFrame(frame)
    }

    window.scrollTo(0, 0)
  }, [pathname, hash])

  return null
}