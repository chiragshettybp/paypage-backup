import type { CSSProperties, ReactNode } from 'react'
import { ChevronDown, Download, ImageOff, RefreshCw, Sparkles } from 'lucide-react'
import { PricingLabel } from '../../../components/ui/PricingLabel'
import { StorefrontBadgeImages } from '../../../components/ui/StorefrontBadgeImages'
import { formatInrWhole } from '../../../lib/format'
import { getCompareAtPrice, getDiscountPercent, getSellingPrice, toPricingConfig } from '../../../lib/pricing'
import { cn } from '../../../lib/utils'
import type {
  PageCustomizationConfig,
  PageEntityType,
  PageSection,
  PageSectionSettings,
  Product,
  Session,
  StorefrontBadgeId,
  StorefrontProduct,
  StorefrontSession,
} from '../../../lib/types'
import { buildPageThemeVars } from '../lib/tokens'
import { ClampText } from './ClampText'

type PageEntity = Product | Session | StorefrontProduct | StorefrontSession

export interface RelatedItem {
  id: string
  title: string
  entityType: PageEntityType
  price?: number | null
  pricingType?: string | null
  minimumPrice?: number | null
  suggestedPrice?: number | null
  thumbnailUrl?: string | null
}

export interface PageAuthor {
  name: string | null
  username: string | null
  avatarUrl?: string | null
  bio?: string | null
}

export interface PageRendererProps {
  entityType: PageEntityType
  entity: PageEntity
  config: PageCustomizationConfig
  author: PageAuthor
  mode: 'preview' | 'public'
  /** The real purchase/booking control (public) or a visual stand-in (preview). */
  cta?: ReactNode
  related?: RelatedItem[]
  /** Public mode: link builder for related items. Preview mode ignores it. */
  hrefForRelated?: (item: RelatedItem) => string
  selectedSectionId?: string | null
  onSelectSection?: (id: string) => void
  className?: string
}

const rootStyle = (config: PageCustomizationConfig): CSSProperties => ({
  ...buildPageThemeVars(config.design),
  background: 'var(--page-bg)',
  color: 'var(--page-text)',
  fontFamily: 'var(--page-font)',
  fontWeight: Number(config.design.bodyWeight),
})

const coverAspect: Record<NonNullable<PageSectionSettings['height']>, string> = {
  compact: 'aspect-[2/1]',
  standard: 'aspect-[16/9]',
  tall: 'aspect-[3/2]',
}

/**
 * The ONE canonical renderer for a customized product/session page.
 *
 * The editor preview and the public detail page both render through this, so a
 * creator always sees exactly what a buyer will. Entity data (title, price,
 * description, purchase control) is authoritative and passed in; the stored
 * config only decides presentation.
 */
export function PageRenderer({
  entityType,
  entity,
  config,
  author,
  mode,
  cta,
  related = [],
  hrefForRelated,
  selectedSectionId,
  onSelectSection,
  className,
}: PageRendererProps) {
  const sections = config.sections.filter((section) => section.visible)

  return (
    <article
      className={cn('w-full', className)}
      style={rootStyle(config)}
      data-page-mode={mode}
      data-page-entity={entityType}
    >
      <div
        className="mx-auto flex w-full flex-col px-4 py-8 cq-sm:px-6 cq-sm:py-12"
        style={{ maxWidth: 'var(--page-content-width)', gap: 'var(--page-section-gap)' }}
      >
        {sections.map((section) => {
          const selected = selectedSectionId === section.id
          return (
            <div
              key={section.id}
              data-section-id={section.id}
              onClick={onSelectSection ? () => onSelectSection(section.id) : undefined}
              className={cn(
                onSelectSection && 'relative -mx-2 rounded-lg px-2 transition-shadow',
                onSelectSection && 'cursor-pointer',
                selected && 'ring-2 ring-offset-2 ring-offset-transparent',
              )}
              style={selected ? { boxShadow: '0 0 0 2px var(--page-primary)' } : undefined}
            >
              <SectionView
                section={section}
                entityType={entityType}
                entity={entity}
                config={config}
                author={author}
                mode={mode}
                cta={cta}
                related={related}
                hrefForRelated={hrefForRelated}
              />
            </div>
          )
        })}
      </div>
    </article>
  )
}

interface SectionViewProps extends Omit<PageRendererProps, 'className' | 'config'> {
  section: PageSection
  config: PageCustomizationConfig
}

function SectionView({
  section,
  entityType,
  entity,
  config,
  author,
  mode,
  cta,
  related = [],
  hrefForRelated,
}: SectionViewProps) {
  const s = section.settings
  const align = s.align ?? config.design.sectionAlign
  const wrap = (children: ReactNode) => (
    <section key={section.id} style={{ textAlign: align }} data-section={section.type}>
      {children}
    </section>
  )

  switch (section.type) {
    case 'cover': {
      const image = config.cover.url ?? (entityType === 'product' ? (entity as Product).thumbnail_url : null)
      if (!image) return null
      const isSavedCrop = Boolean(config.cover.url)
      const isWide = (s.height ?? 'standard') === 'standard'
      // A saved 16:9 crop fills the default 16:9 frame exactly (no second crop).
      // Anything else — a height variant or a raw thumbnail fallback — is shown
      // whole with object-contain so the creator's artwork is never clipped.
      const objectFit = isSavedCrop && isWide ? (config.design.imageLayout === 'contain' ? 'contain' : 'cover') : 'contain'
      return (
        <section key={section.id} data-section="cover" className="w-full">
          <div
            className={cn('relative w-full overflow-hidden', coverAspect[s.height ?? 'standard'])}
            style={{
              borderRadius: 'var(--page-image-radius)',
              background: 'var(--page-bg)',
              // A hairline border keeps the artwork defined against the surface
              // without adding a heavy frame.
              border: '1px solid var(--page-border-color)',
            }}
          >
            <img
              src={image}
              alt={s.showTitle && entity.title ? '' : entity.title}
              className="absolute inset-0 size-full"
              style={{ objectFit }}
              loading="eager"
              decoding="async"
            />
            {s.showTitle && entity.title ? (
              <div
                className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-4 cq-sm:p-6"
                style={{ textAlign: align }}
              >
                <h1
                  className="text-balance text-white"
                  style={{ fontSize: 'var(--page-heading-size)', fontWeight: Number(config.design.headingWeight), lineHeight: 1.2 }}
                >
                  {entity.title}
                </h1>
              </div>
            ) : null}
          </div>
        </section>
      )
    }

    case 'title': {
      const meta = entity as { is_featured?: boolean; is_bestseller?: boolean }
      const badgeIds: StorefrontBadgeId[] = []
      if (meta.is_featured) badgeIds.push('featured')
      if (meta.is_bestseller) badgeIds.push('bestseller')
      return wrap(
        <div className="flex flex-col gap-3">
          <h1
            className="text-balance"
            style={{ fontSize: 'var(--page-heading-size)', fontWeight: Number(config.design.headingWeight), lineHeight: 1.15 }}
          >
            {entity.title}
          </h1>
          {badgeIds.length > 0 ? <StorefrontBadgeImages ids={badgeIds} /> : null}
        </div>,
      )
    }

    case 'price':
      return wrap(renderPriceRow(entity))

    case 'description': {
      const text = entity.description?.trim()
      if (!text) return null
      return wrap(
        <div style={{ fontSize: 'var(--page-body-size)' }} className="text-[color:var(--page-text)]">
          <ClampText text={text} lines={3} />
        </div>,
      )
    }

    case 'whats_included':
    case 'what_you_learn':
    case 'agenda':
    case 'audience':
      return renderList(section, s)

    case 'delivery_format': {
      const label = s.label?.trim()
      const note = s.note?.trim()
      if (!label && !note) return null
      return wrap(
        <div className="rounded-[var(--page-radius)] border border-[color:var(--page-border-color)] bg-[color:var(--page-surface)] p-4 cq-sm:p-5">
          <div className="space-y-1.5">
            {s.heading ? <SectionHeading text={s.heading} /> : null}
            {label ? <p className="font-semibold">{label}</p> : null}
            {note ? <Prose text={note} /> : null}
          </div>
        </div>,
      )
    }

    case 'schedule': {
      if (entityType !== 'session') return null
      const duration = (entity as Session).duration_minutes
      const note = s.note ?? s.content
      if (!note && !duration) return null
      return wrap(
        <div className="space-y-1.5">
          {s.heading ? <SectionHeading text={s.heading} /> : null}
          {duration ? <p className="text-[color:var(--page-muted)]">{duration} minutes per session</p> : null}
          {note ? <Prose text={note} /> : null}
        </div>,
      )
    }

    case 'creator': {
      if (!author.username) return null
      const name = author.name ?? `@${author.username}`
      const initials = authorInitials(name)
      return wrap(
        <div className="flex flex-col gap-3">
          {s.heading ? <SectionHeading text={s.heading} /> : null}
          {/* One compact profile row: avatar, name and handle on a single line,
              bio underneath. Nothing is card-wrapped. */}
          <a
            href={`/@${author.username}`}
            className="flex items-center gap-3 rounded-[var(--page-radius)] p-1 transition hover:bg-[color:var(--page-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--page-primary)]"
          >
            {author.avatarUrl ? (
              <img
                src={author.avatarUrl}
                alt=""
                className="size-11 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
                style={{ background: 'var(--page-primary)', color: 'var(--page-surface)' }}
              >
                {initials}
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-semibold">{name}</span>
              <span className="truncate text-sm text-[color:var(--page-muted)]">@{author.username}</span>
            </span>
          </a>
          {author.bio?.trim() ? (
            <div className="text-sm leading-6 text-[color:var(--page-muted)]">
              <Prose text={author.bio.trim()} />
            </div>
          ) : null}
        </div>,
      )
    }

    case 'faq':
      return renderFaq(section, s)

    case 'support': {
      const hasContent = Boolean(s.content?.trim())
      const hasLink = Boolean(s.linkUrl)
      if (!hasContent && !hasLink) return null
      return wrap(
        <div className="space-y-1.5">
          <SectionHeading text={s.heading ?? 'Need help?'} />
          {hasContent ? <Prose text={s.content!.trim()} /> : null}
          {hasLink ? (
            <a
              className="font-semibold underline"
              style={{ color: 'var(--page-primary)' }}
              href={s.linkUrl!}
              rel="noopener noreferrer nofollow"
              target="_blank"
            >
              {s.linkLabel?.trim() || 'Get in touch'}
            </a>
          ) : null}
        </div>,
      )
    }

    case 'related': {
      if (related.length === 0) return null
      return wrap(
        <div className="space-y-4">
          <SectionHeading text={s.heading ?? 'More from this creator'} />
          <ul className="grid gap-3 cq-sm:grid-cols-2">
            {related.map((item) => {
              const href = hrefForRelated?.(item)
              const inner = (
                <>
                  <span
                    className="relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-[var(--page-radius)]"
                    style={{ background: 'var(--page-bg)' }}
                  >
                    {item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt="" className="size-full object-cover" loading="lazy" />
                    ) : (
                      <ImageOff className="size-6 text-[color:var(--page-muted)]" aria-hidden="true" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="break-words line-clamp-2 font-semibold">{item.title}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[color:var(--page-bg)] px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-[color:var(--page-muted)]">
                        {item.entityType === 'product' ? 'Product' : 'Session'}
                      </span>
                      {item.price != null || item.pricingType ? (
                        <PricingLabel
                          fields={{
                            price: item.price,
                            pricing_type: item.pricingType,
                            minimum_price: item.minimumPrice,
                            suggested_price: item.suggestedPrice,
                          }}
                          size="sm"
                          color="var(--page-text)"
                        />
                      ) : null}
                    </span>
                  </span>
                </>
              )
              const cardClass =
                'flex h-full min-w-0 flex-col gap-2.5 overflow-hidden rounded-[var(--page-radius)] border border-[color:var(--page-border-color)] bg-[color:var(--page-surface)] p-3 text-left transition'
              return (
                <li key={`${item.entityType}-${item.id}`} className="min-w-0">
                  {href && mode === 'public' ? (
                    <a href={href} className={cn(cardClass, 'hover:border-[color:var(--page-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--page-primary)]')}>
                      {inner}
                    </a>
                  ) : (
                    <div className={cardClass}>{inner}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>,
      )
    }

    case 'cta': {
      if (cta) return wrap(<div className="flex flex-col gap-2" style={{ alignItems: alignmentFlex(align) }}>{cta}</div>)
      return wrap(
        <div className="flex flex-col gap-2" style={{ alignItems: alignmentFlex(align) }}>
          <span
            className="inline-flex min-h-11 items-center justify-center px-5 text-sm font-semibold"
            style={{
              background: 'var(--page-btn-bg)',
              color: 'var(--page-btn-text)',
              border: '1px solid var(--page-btn-border)',
              borderRadius: 'var(--page-btn-radius)',
            }}
          >
            {s.label?.trim() || (entityType === 'product' ? 'Buy now' : 'Book now')}
          </span>
          {s.note ? <p className="text-xs text-[color:var(--page-muted)]">{s.note}</p> : null}
        </div>,
      )
    }

    case 'custom_text':
      return renderText(section, s.content, s.heading)

    case 'custom_card':
      return renderCustomCard(section, s, config.design.cardLayout === 'flat')

    default:
      return null
  }
}

function SectionHeading({ text }: { text: string }) {
  return (
    <h2
      className="text-balance"
      style={{ fontSize: 'calc(var(--page-heading-size) * 0.7)', fontWeight: Number(600), lineHeight: 1.25 }}
    >
      {text}
    </h2>
  )
}

/**
 * The authoritative price row: selling price first, optional crossed-out
 * compare-at price, and a discount badge only when the maths is genuine.
 * `getCompareAtPrice` already rejects missing/invalid/non-discounted values, so
 * nothing here can ever imply a discount that does not exist.
 */
function renderPriceRow(entity: PageEntity): ReactNode {
  const config = toPricingConfig(entity)
  const compareAt = getCompareAtPrice(config)
  const sellingPrice = getSellingPrice(config)
  const discount = compareAt !== null ? getDiscountPercent(sellingPrice, compareAt) : null
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <PricingLabel fields={entity} size="lg" showSuggestion color="var(--page-text)" />
      {compareAt !== null ? (
        <>
          <span className="sr-only">Original price {formatInrWhole(compareAt)}</span>
          <s
            className="text-base font-medium tabular-nums text-[color:var(--page-muted)] decoration-1"
            aria-hidden="true"
          >
            {formatInrWhole(compareAt)}
          </s>
        </>
      ) : null}
      {discount !== null ? (
        <span
          className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide"
          style={{ background: 'var(--page-primary)', color: 'var(--page-surface)' }}
        >
          {discount}% off
        </span>
      ) : null}
    </div>
  )
}

function alignmentFlex(align: NonNullable<PageSectionSettings['align']>): CSSProperties['alignItems'] {
  if (align === 'center') return 'center'
  if (align === 'right') return 'flex-end'
  return 'flex-start'
}

function authorInitials(name: string): string {
  const parts = name.replace(/^@/, '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function renderList(section: PageSection, s: PageSectionSettings) {
  const items = (s.items ?? []).map((item) => item.trim()).filter(Boolean)
  if (items.length === 0) return null
  return (
    <section key={section.id} style={{ textAlign: s.align }} data-section={section.type}>
      <div className="space-y-4">
        {s.heading ? <SectionHeading text={s.heading} /> : null}
        <ul className="space-y-2.5">
          {items.map((item, index) => (
            // `grid-template-columns` (rather than a flex gap) so a wrapped line
            // aligns with the first line of text, not with the bullet.
            <li key={`${section.id}-${index}`} className="grid grid-cols-[auto_1fr] items-start gap-x-3">
              <span
                aria-hidden="true"
                className="mt-[0.5em] size-1.5 shrink-0 rounded-full"
                style={{ background: 'var(--page-primary)' }}
              />
              <span className="break-words">{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function renderText(section: PageSection, content: string | undefined, heading: string | undefined) {
  const text = content?.trim()
  if (!text && !heading) return null
  return (
    <section key={section.id} style={{ textAlign: section.settings.align }} data-section={section.type}>
      <div className="space-y-2">
        {heading ? <SectionHeading text={heading} /> : null}
        {text ? <Prose text={text} /> : null}
      </div>
    </section>
  )
}

function renderFaq(section: PageSection, s: PageSectionSettings) {
  const items = (s.items ?? []).map((item) => item.trim()).filter(Boolean)
  if (items.length === 0) return null
  return (
    <section key={section.id} style={{ textAlign: s.align }} data-section="faq">
      <div className="space-y-4">
        {s.heading ? <SectionHeading text={s.heading} /> : null}
        <div className="divide-y divide-[color:var(--page-border-color)] border-y border-[color:var(--page-border-color)]">
          {items.map((item, index) => {
            const [question, ...rest] = item.split('\n')
            const answer = rest.join('\n').trim()
            return (
              <details key={`${section.id}-${index}`} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 font-semibold marker:content-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--page-primary)]">
                  <span className="break-words">{question}</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-[color:var(--page-muted)] transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </summary>
                {answer ? (
                  <div className="pb-3.5 text-[color:var(--page-muted)]">
                    <Prose text={answer} />
                  </div>
                ) : null}
              </details>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function renderCustomCard(section: PageSection, s: PageSectionSettings, flat: boolean) {
  const hasContent = Boolean(s.title?.trim() || s.description?.trim() || s.content?.trim() || s.linkUrl)
  if (!hasContent) return null
  const Icon = infoCardIcon(s.title ?? s.description ?? s.content ?? '')
  return (
    <section key={section.id} style={{ textAlign: s.align }} data-section="custom_card">
      <div
        className="p-4 cq-sm:p-5"
        style={{
          background: 'var(--page-surface)',
          borderRadius: 'var(--page-radius)',
          borderColor: 'var(--page-border-color)',
          borderWidth: 'var(--page-border-width)',
          borderStyle: 'solid',
          boxShadow: flat ? 'none' : '0 1px 2px rgba(0,0,0,0.06)',
        }}
      >
        <div className="flex items-start gap-3">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: 'var(--page-primary)', color: 'var(--page-surface)' }}
          >
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            {s.title ? <SectionHeading text={s.title} /> : null}
            {s.description || s.content ? (
              <div className="mt-1.5 text-[color:var(--page-muted)]">
                <Prose text={(s.description ?? s.content ?? '').trim()} />
              </div>
            ) : null}
            {s.linkUrl ? (
              <a
                className="mt-2.5 inline-block font-semibold underline"
                style={{ color: 'var(--page-primary)' }}
                href={s.linkUrl}
                rel="noopener noreferrer nofollow"
                target="_blank"
              >
                {s.linkLabel?.trim() || 'Learn more'}
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

/**
 * Picks an icon for an informational card from its own wording, so "Instant
 * digital delivery" and "Lifetime updates" read as two different promises
 * instead of the same generic chip twice.
 */
function infoCardIcon(text: string) {
  const value = text.toLowerCase()
  if (/(update|upgrade|new version|new versions|lifetime|future)/.test(value)) return RefreshCw
  if (/(deliver|download|access|instant|file|right away|immediately)/.test(value)) return Download
  return Sparkles
}

/**
 * Renders creator text safely: React escapes it (no HTML), and paragraphs are
 * preserved with `whitespace-pre-line`. `clamp` (0 = off) is used by previews.
 */
function Prose({ text, clamp }: { text: string; clamp?: number }) {
  return (
    <div
      className="whitespace-pre-line"
      style={{
        fontSize: 'var(--page-body-size)',
        color: undefined,
        ...(clamp ? { display: '-webkit-box', WebkitLineClamp: clamp, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {}),
      }}
    >
      {text}
    </div>
  )
}
