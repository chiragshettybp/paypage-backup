import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@heroui/react'
import { PageDetailShell } from '../../storefront/components/PageDetailShell'
import { withStorefrontColors } from '../../storefront/lib/themeVars'
import { PageRenderer, type RelatedItem } from '../render/PageRenderer'
import { StickyPurchaseBar } from '../components/StickyPurchaseBar'
import { buildPageThemeVars } from '../lib/tokens'
import type {
  PageCustomizationConfig,
  PageEntityType,
  Product,
  Session,
  StorefrontProfile,
  StorefrontTheme,
} from '../../../lib/types'
import type { PreviewDevice } from './EditorHeader'

/**
 * Physical size of each preview screen, in CSS px. The desktop width is a real
 * desktop layout width (>= the cq-lg 64rem threshold) so the shared shell and
 * renderer lay out exactly as they do for a desktop buyer; the frame is scaled
 * down visually to fit the editor column.
 */
const FRAMES: Record<PreviewDevice, { screenWidth: number; screenHeight: number; bezel: string; screen: string }> = {
  mobile: { screenWidth: 390, screenHeight: 780, bezel: 'p-2.5 rounded-[2.75rem]', screen: 'rounded-[2.25rem]' },
  desktop: { screenWidth: 1280, screenHeight: 800, bezel: 'p-0 rounded-xl', screen: 'rounded-xl' },
}

interface PreviewCanvasProps {
  entityType: PageEntityType
  entity: Product | Session
  config: PageCustomizationConfig
  /** The creator's public storefront identity, so the preview shows the real header. */
  profile: StorefrontProfile
  /** The creator's storefront theme — the colours the published page will use. */
  theme: StorefrontTheme
  accentColor: string
  related: RelatedItem[]
  device: PreviewDevice
  selectedSectionId: string | null
  onSelectSection: (id: string) => void
}

export function PreviewCanvas({
  entityType,
  entity,
  config,
  profile,
  theme,
  accentColor,
  related,
  device,
  selectedSectionId,
  onSelectSection,
}: PreviewCanvasProps) {
  const outerRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [barHeight, setBarHeight] = useState(140)

  const frame = FRAMES[device]

  // Scale the fixed-size device down when the editor column is narrower than
  // the device, so a desktop preview is never cut off. Container queries read
  // the frame's untransformed inline size, so layout stays true to the device.
  useLayoutEffect(() => {
    const node = outerRef.current
    if (!node) return
    const compute = () => {
      const availW = node.clientWidth - 32
      const availH = node.clientHeight - 32
      setScale(Math.min(1, availW / frame.screenWidth, availH / frame.screenHeight))
    }
    compute()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(compute)
    observer.observe(node)
    return () => observer.disconnect()
  }, [frame.screenWidth, frame.screenHeight])

  useEffect(() => {
    if (!selectedSectionId) return
    const container = scrollRef.current
    const target = container?.querySelector<HTMLElement>(`[data-section-id="${selectedSectionId}"]`)
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [selectedSectionId])

  // Page Studio keeps layout/typography; colours come from the creator's
  // storefront theme — exactly as the published page does — so the preview can
  // never disagree with what buyers see.
  const themedConfig: PageCustomizationConfig = {
    ...config,
    design: withStorefrontColors(config.design, theme),
  }
  const pageVars = buildPageThemeVars(themedConfig.design)
  const isProduct = entityType === 'product'

  return (
    <div
      ref={outerRef}
      className="flex h-full items-start justify-center overflow-auto bg-surface-secondary p-4"
    >
      <div
        className="relative shrink-0"
        style={{ width: frame.screenWidth * scale, height: frame.screenHeight * scale }}
      >
        <div
          className={`border border-border bg-black shadow-xl ${frame.bezel}`}
          style={{
            width: frame.screenWidth,
            height: frame.screenHeight,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
          data-testid="preview-device-frame"
        >
          {/* The screen is the query container (so the shell's cq-sm/cq-lg
              breakpoints resolve to the device width, not the editor width) and
              the positioned ancestor for the preview's absolute sticky bar. */}
          <div
            className={`relative h-full overflow-hidden bg-white ${frame.screen}`}
            style={{ containerType: 'inline-size' }}
          >
            <div ref={scrollRef} className="h-full overflow-y-auto">
              <PageDetailShell
                username={profile.username ?? 'creator'}
                profile={profile}
                theme={theme}
                accentColor={accentColor}
                animation={themedConfig.animation}
                config={themedConfig}
                barHeight={barHeight}
                fill
                inertHeader
                shellTestId="preview-page-shell"
                surfaceTestId="preview-content-surface"
              >
                <PageRenderer
                  entityType={entityType}
                  entity={entity}
                  config={themedConfig}
                  author={{ name: profile.name, username: profile.username, avatarUrl: profile.avatar_url, bio: profile.bio }}
                  mode="preview"
                  related={related}
                  selectedSectionId={selectedSectionId}
                  onSelectSection={onSelectSection}
                  cta={
                    <div className="hidden cq-lg:block">
                      <div className="w-full">
                        <Button fullWidth size="lg" variant="primary" className="min-h-12" isDisabled>
                          {isProduct ? 'Buy now' : 'Continue to checkout'}
                        </Button>
                        <p
                          className="mt-2 text-center text-xs leading-4"
                          style={{ color: 'var(--page-muted)' }}
                        >
                          {isProduct ? 'Instant access after payment' : 'Select a time to continue'}
                        </p>
                      </div>
                    </div>
                  }
                />
              </PageDetailShell>
            </div>

            <StickyPurchaseBar
              priceFields={entity}
              ctaLabel={isProduct ? 'Buy now' : 'Select a time'}
              note="Preview only — buyers see this action here."
              isDisabled
              position="absolute"
              onPurchase={() => {}}
              themeVars={pageVars}
              onHeightChange={setBarHeight}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
