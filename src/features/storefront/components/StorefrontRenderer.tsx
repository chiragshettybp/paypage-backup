import { useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import type { PublicStorefront, StorefrontCategoryValue, StorefrontConfig } from '../../../lib/types'
import { resolveStorefrontConfig } from '../lib/storefront'
import { SECTION_META, type ComponentKind } from '../lib/sections'
import { storefrontThemeVars } from '../lib/themeVars'
import { sortStorefrontProducts, sortStorefrontSessions } from '../lib/sort'
import { StorefrontProfileHeader } from './StorefrontProfileHeader'
import { TestimonialsCarousel } from './TestimonialsCarousel'
import { StorefrontCategoryTabs } from './StorefrontCategoryTabs'
import { StorefrontProductsSection } from './StorefrontProductsSection'
import { StorefrontSessionsSection } from './StorefrontSessionsSection'
import { StorefrontCustomCard } from './StorefrontCustomCard'
import { StorefrontTextBlock, StorefrontButtonBlock, StorefrontTestimonialCta } from './StorefrontTextBlock'
import { StorefrontFaqAccordion } from './StorefrontFaqAccordion'
import { StorefrontFooter } from './StorefrontFooter'

interface StorefrontRendererProps {
  data: PublicStorefront
  config?: StorefrontConfig
  interactive?: boolean
  /**
   * Opt-in visual-builder chrome. When absent the renderer outputs exactly
   * what the public storefront shows — no extra DOM, no handlers.
   */
  editor?: {
    selectedKind: ComponentKind | null
    onSelect: (kind: ComponentKind) => void
  }
}

/**
 * Click-to-select frame used ONLY inside the builder. It captures clicks
 * (so preview links never navigate while editing) and exposes a stable
 * `data-section` anchor the canvas uses to scroll to a section.
 */
function EditorFrame({
  kind,
  label,
  active,
  onSelect,
  children,
}: {
  kind: ComponentKind
  label: string
  active: boolean
  onSelect: (kind: ComponentKind) => void
  children: ReactNode
}) {
  function handleCapture(event: ReactMouseEvent) {
    event.preventDefault()
    event.stopPropagation()
    onSelect(kind)
  }

  return (
    <div
      role="group"
      aria-label={`${label} section${active ? ', selected' : ''}`}
      data-section={SECTION_META[kind].anchor}
      data-label={label}
      data-active={active ? 'true' : 'false'}
      className="editor-frame"
      onClickCapture={handleCapture}
    >
      {children}
    </div>
  )
}

export function StorefrontRenderer({ data, config, interactive = true, editor }: StorefrontRendererProps) {
  const resolved = useMemo(() => resolveStorefrontConfig(config ?? data.config), [config, data.config])
  const { profile, products, sessions, testimonials } = data
  const theme = resolved.theme
  const username = profile.username ?? profile.id
  const [activeCategory, setActiveCategory] = useState<StorefrontCategoryValue>('all')

  /** Wraps a section node in builder chrome only when the editor is active. */
  function frame(kind: ComponentKind, node: ReactNode): ReactNode {
    if (!editor) return node
    const headerKinds: ComponentKind[] = ['profile', 'stats', 'badges']
    const active =
      kind === 'profile' && headerKinds.includes(editor.selectedKind as ComponentKind)
        ? true
        : editor.selectedKind === kind
    const labelKind = kind === 'profile' && editor.selectedKind && headerKinds.includes(editor.selectedKind) ? editor.selectedKind : kind
    return (
      <EditorFrame
        key={kind}
        kind={kind}
        label={SECTION_META[labelKind].label}
        active={active}
        onSelect={editor.onSelect}
      >
        {node}
      </EditorFrame>
    )
  }

  const badgeItems = useMemo(() => {
    const badges = resolved.components.find((c) => c.kind === 'badges')
    return badges?.kind === 'badges' ? badges.badges : []
  }, [resolved.components])

  const testimonialOptions = useMemo(() => {
    const testimonials = resolved.components.find((c) => c.kind === 'testimonials')
    if (testimonials?.kind !== 'testimonials') return { showArrows: true, showAll: true }
    return { showArrows: testimonials.showArrows !== false, showAll: testimonials.showAll !== false }
  }, [resolved.components])

  const visible = (kind: string): boolean => {
    const component = resolved.components.find((c) => c.kind === kind)
    return component?.visible !== false
  }

  const { showProfile, showStats, showBadges, showHeader } = useMemo(() => {
    const showProfile = resolved.components.find((c) => c.kind === 'profile')?.visible !== false
    const showStats = resolved.components.find((c) => c.kind === 'stats')?.visible !== false
    const showBadges = resolved.components.find((c) => c.kind === 'badges')?.visible !== false
    return { showProfile, showStats, showBadges, showHeader: showProfile || showStats || showBadges }
  }, [resolved.components])

  const showProducts = visible('products')
  const showSessions = visible('sessions')
  const themeStyle = useMemo(() => storefrontThemeVars(theme), [theme])

  const categoryFromData = resolved.components.find((c) => c.kind === 'categories')?.visible !== false
  const hasProducts = products.length > 0
  const hasSessions = sessions.length > 0

  const sortedProducts = useMemo(() => sortStorefrontProducts(products), [products])
  const sortedSessions = useMemo(() => sortStorefrontSessions(sessions), [sessions])

  const body = (
    <main className="flex-1 space-y-4 px-4 pb-14 pt-4">
      {visible('testimonials') && testimonials.length > 0
        ? frame(
            'testimonials',
            <TestimonialsCarousel
              items={testimonials}
              showArrows={testimonialOptions.showArrows}
              showAll={testimonialOptions.showAll}
            />,
          )
        : null}

      {categoryFromData && (hasProducts || hasSessions)
        ? frame(
            'categories',
            <StorefrontCategoryTabs
              value={activeCategory}
              hasProducts={hasProducts}
              hasSessions={hasSessions}
              onChange={setActiveCategory}
            />,
          )
        : null}

      {showProducts && activeCategory !== 'sessions' && sortedProducts.length > 0
        ? frame(
            'products',
            <StorefrontProductsSection
              username={username}
              products={sortedProducts}
              contentType={theme.contentType}
              interactive={interactive}
              hidden={false}
            />,
          )
        : null}
      {showSessions && activeCategory !== 'products' && sortedSessions.length > 0
        ? frame(
            'sessions',
            <StorefrontSessionsSection
              username={username}
              sessions={sortedSessions}
              rating={data.stats.rating_avg}
              interactive={interactive}
              hidden={false}
            />,
          )
        : null}

      {visible('faq') && data.faq.length > 0 ? frame('faq', <StorefrontFaqAccordion items={data.faq} />) : null}

      {resolved.components.map((component) => {
        if (component.kind === 'profile' || component.kind === 'stats' || component.kind === 'badges') return null
        if (component.kind === 'testimonials' || component.kind === 'categories') return null
        if (component.kind === 'products' || component.kind === 'sessions') return null
        if (component.kind === 'faq') return null
        if (!component.visible) return null
        switch (component.kind) {
          case 'custom_card':
            if (!component.card.title && !component.card.description) return null
            return frame('custom_card', <StorefrontCustomCard key={component.kind} card={component.card} />)
          case 'text':
            if (!component.text.content) return null
            return frame('text', <StorefrontTextBlock key={component.kind} text={component.text} />)
          case 'button':
            if (!component.button.label) return null
            return frame('button', <StorefrontButtonBlock key={component.kind} button={component.button} />)
          case 'testimonial_cta':
            if (!component.cta.content) return null
            return frame('testimonial_cta', <StorefrontTestimonialCta key={component.kind} cta={component.cta} />)
          default:
            return null
        }
      })}

      {visible('footer') ? frame('footer', <StorefrontFooter />) : null}
    </main>
  )

  return (
    <div
      className="flex min-h-screen w-full flex-col overflow-x-hidden"
      style={{
        ...themeStyle,
        backgroundColor: 'var(--storefront-page-bg)',
        fontFamily: 'var(--storefront-font)',
        color: 'var(--storefront-primary-text)',
      }}
    >
      {showHeader
        ? frame(
            'profile',
            <StorefrontProfileHeader
              profile={profile}
              stats={data.stats}
              badges={badgeItems}
              interactive={interactive}
              showProfile={showProfile}
              showStats={showStats}
              showBadges={showBadges}
            />,
          )
        : null}
      {body}
    </div>
  )
}