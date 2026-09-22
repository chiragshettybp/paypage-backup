import type { StorefrontConfig } from '../../../../lib/types'
import { resolveStorefrontConfig } from '../../../storefront/lib/storefront'

/**
 * Compact, dependency-free swatch of a storefront theme: header strip, body
 * block with primary/secondary text, accent + button tokens. Used by the
 * admin Theme Library cards.
 */
export function ThemePreview({ config }: { config: StorefrontConfig | null }) {
  const resolved = resolveStorefrontConfig(config)
  const theme = resolved.theme

  return (
    <div className="relative h-32 shrink-0" style={{ background: theme.pageBackground }}>
      <div
        className="flex h-10 items-center justify-center gap-1 px-3"
        style={{ background: theme.headerBackground }}
      >
        <span className="size-2 rounded-full" style={{ background: theme.headerText }} aria-hidden="true" />
        <span
          className="h-1.5 flex-1 rounded-full"
          style={{ background: `color-mix(in oklab, ${theme.headerText} 60%, transparent)` }}
          aria-hidden="true"
        />
      </div>
      <div className="flex flex-col gap-1.5 px-3 py-2.5">
        <div className="h-2 w-2/3 rounded-full" style={{ background: theme.primaryText }} aria-hidden="true" />
        <div className="h-1.5 w-1/2 rounded-full" style={{ background: theme.secondaryText }} aria-hidden="true" />
        <div className="mt-1 flex gap-1.5">
          <span className="h-1.5 w-10 rounded-full" style={{ background: theme.buttonBackground }} aria-hidden="true" />
          <span className="h-1.5 w-10 rounded-full" style={{ background: theme.tabInactiveBackground }} aria-hidden="true" />
        </div>
      </div>
      <span
        className="absolute right-2 top-2 size-3 rounded-full border-2 border-white/70 shadow-xs"
        style={{ background: theme.accent }}
        aria-hidden="true"
      />
    </div>
  )
}