import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { readableForeground } from '../../../lib/color'
import { ACCENT_COLOR_DEFAULT } from '../../../lib/constants'
import { cn } from '../../../lib/utils'

interface StorefrontThemeProps {
  accentColor?: string | null
  className?: string
  children: ReactNode
}

/**
 * Scopes a creator's accent onto HeroUI's CSS variables so their public page is
 * themed without affecting the surrounding app shell. The foreground is picked
 * for WCAG contrast against the chosen accent.
 */
export function StorefrontTheme({ accentColor, className, children }: StorefrontThemeProps) {
  const accent = (accentColor ?? '').trim() || ACCENT_COLOR_DEFAULT

  const style = useMemo(
    () =>
      ({
        '--accent': accent,
        '--accent-foreground': readableForeground(accent),
        '--accent-soft': `color-mix(in oklab, ${accent} 16%, white)`,
        '--accent-soft-foreground': '#0b0b0f',
        '--focus': accent,
      }) as CSSProperties,
    [accent],
  )

  return (
    <div style={style} className={cn('theme-storefront', className)}>
      {children}
    </div>
  )
}
