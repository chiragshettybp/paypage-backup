import { useEffect, useRef } from 'react'
import { captchaEnabled, loadTurnstileScript, TURNSTILE_SITE_KEY } from '../lib/captcha'

interface TurnstileInstance {
  render: (container: HTMLElement, options: Record<string, unknown>) => string
  remove: (widgetId: string) => void
}

function turnstileApi(): TurnstileInstance | null {
  return (window as unknown as { turnstile?: TurnstileInstance }).turnstile ?? null
}

interface TurnstileProps {
  /** Called with the token once solved, or null when expired/errored/absent. */
  onToken: (token: string | null) => void
  className?: string
}

/**
 * C11 — renders nothing unless a site key is configured, so forms are unchanged
 * on deployments without CAPTCHA.
 */
export function Turnstile({ onToken, className }: TurnstileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)

  useEffect(() => {
    onTokenRef.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!captchaEnabled()) return
    let cancelled = false

    loadTurnstileScript()
      .then(() => {
        const api = turnstileApi()
        if (cancelled || !containerRef.current || !api) return
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          callback: (token: string) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        })
      })
      .catch(() => onTokenRef.current(null))

    return () => {
      cancelled = true
      const api = turnstileApi()
      if (api && widgetIdRef.current) {
        try {
          api.remove(widgetIdRef.current)
        } catch {
          // widget already removed
        }
      }
      widgetIdRef.current = null
    }
  }, [])

  if (!captchaEnabled()) return null
  return <div ref={containerRef} className={className} data-testid="turnstile" />
}
