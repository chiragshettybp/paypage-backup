import type { ReactNode } from 'react'
import type {
  PageAnimationSetting,
  PageCustomizationConfig,
  StorefrontProfile,
  StorefrontTheme as StorefrontThemeTokens,
} from '../../../lib/types'
import { StorefrontTheme } from './StorefrontTheme'
import { BackToStorefront, StorefrontMiniHeader } from './StorefrontMiniHeader'
import { AnimatedBackground } from '../../pages/components/AnimatedBackground'
import { buildPageThemeVars } from '../../pages/lib/tokens'

interface PageDetailShellProps {
  username: string
  profile: StorefrontProfile
  theme: StorefrontThemeTokens
  accentColor: string
  animation: PageAnimationSetting
  /** The page config whose `design` drives the shell's `--page-*` variables. */
  config: PageCustomizationConfig
  /** Reserved bottom space for the sticky bar, in px. */
  barHeight: number
  /**
   * Preview mode: the shell fills its (bounded) container instead of the
   * viewport, so it can live inside a device frame with its own scroll.
   */
  fill?: boolean
  /**
   * Preview mode: keep the header visually identical but stop its storefront
   * links from navigating the editor away from the page being edited.
   */
  inertHeader?: boolean
  /** The rendered purchase bar. Fixed on the public page; pinned to the device in preview. */
  stickyBar?: ReactNode
  shellTestId?: string
  surfaceTestId?: string
  children: ReactNode
}

/**
 * The single visual shell for a product/session detail page: the animated hero
 * band, the creator header row, and the full-bleed content card that overlaps
 * the hero.
 *
 * It is shared verbatim by the public detail pages and the Page Studio preview
 * so the two can never drift. Layout breakpoints use container-query variants
 * (`cq-sm`/`cq-lg`) rather than viewport variants: with no query container the
 * public page resolves them against the viewport (identical to `sm:`/`lg:`); a
 * preview device frame resolves them against its own width.
 */
export function PageDetailShell({
  username,
  profile,
  theme,
  accentColor,
  animation,
  config,
  barHeight,
  fill = false,
  inertHeader = false,
  stickyBar,
  shellTestId = 'page-detail-shell',
  surfaceTestId = 'page-content-surface',
  children,
}: PageDetailShellProps) {
  const pageVars = buildPageThemeVars(config.design)
  return (
    <StorefrontTheme accentColor={accentColor}>
      {/* Decorative page shell. Child order defines the visual order: hero
          (animated background + creator header) then the full-bleed card. */}
      <div
        className={fill ? 'relative isolate min-h-full' : 'relative isolate min-h-screen'}
        style={{ ...pageVars, background: 'var(--page-bg)', paddingBottom: `${barHeight + 8}px` }}
        data-testid={shellTestId}
      >
        {/* Hero: a deliberately sized region holding only the animated
            background and the creator header. Its floor sits just under the
            header content so the bars never collapse; the content — not the
            floor — sets the real height. */}
        <div className="relative min-h-[110px] cq-sm:min-h-[120px]">
          <AnimatedBackground preset={animation.preset} enabled={animation.enabled} intensity={animation.intensity} />
          {/* Creator navigation/header layered over the background. The bottom
              padding is the band the card overlaps into: pb minus the card's
              pull-up leaves a deliberate 5px gap under the profile. */}
          <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-[45px] pt-6 cq-sm:px-6 cq-sm:pb-[53px] cq-sm:pt-8">
            <div
              className={
                'flex min-w-0 items-center justify-between gap-2 cq-sm:gap-3' +
                (inertHeader ? ' pointer-events-none' : '')
              }
            >
              <BackToStorefront username={username} />
              <StorefrontMiniHeader profile={profile} username={username} accent={theme.accent} />
            </div>
          </div>
        </div>

        {/* Full-bleed content card, pulled up so it overlaps only the hero's
            bottom padding band, leaving a 5px gap under the profile. */}
        <div
          className="relative z-20 -mt-10 overflow-hidden rounded-t-[1.75rem] shadow-[0_-8px_30px_-12px_rgba(0,0,0,0.35)] cq-sm:-mt-12 cq-sm:rounded-t-[2rem]"
          style={{ background: 'var(--page-surface)' }}
          data-testid={surfaceTestId}
        >
          {children}
        </div>

        {stickyBar}
      </div>
    </StorefrontTheme>
  )
}
