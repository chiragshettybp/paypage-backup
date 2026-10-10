import { cn } from '../../../lib/utils'
import { safeHref } from '../../../lib/safeUrl'
import type { CustomCardContent } from '../../../lib/types'

interface StorefrontCustomCardProps {
  card: CustomCardContent
}

export function StorefrontCustomCard({ card }: StorefrontCustomCardProps) {
  const { title, description, icon, linkUrl, linkLabel } = card

  return (
    <article
      className="flex w-full flex-col items-center justify-between gap-4 overflow-hidden rounded-2xl border p-5 text-center shadow-sm"
      style={{ backgroundColor: 'var(--storefront-card-bg)', borderColor: 'var(--storefront-card-border)' }}
    >
      <div className="flex w-full flex-col items-center gap-2">
        <span
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={{ backgroundColor: 'var(--storefront-badge-bg)', color: 'var(--storefront-badge-text)' }}
        >
          <CardIcon name={icon} />
        </span>
        {title ? (
          <h3 className="text-base font-extrabold tracking-tight" style={{ color: 'var(--storefront-primary-text)' }}>
            {title}
          </h3>
        ) : null}
        {description ? (
          <p className="text-xs leading-relaxed" style={{ color: 'var(--storefront-secondary-text)' }}>
            {description}
          </p>
        ) : null}
      </div>
      {linkLabel ? (
        <a
          href={safeHref(linkUrl)}
          target={linkUrl ? '_blank' : undefined}
          rel={linkUrl ? 'noreferrer' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center justify-center gap-1 rounded-full px-4 py-2 text-xs font-semibold transition-standard press-subtle motion-reduce:transform-none',
            !linkUrl && 'pointer-events-none opacity-80',
          )}
          style={{ backgroundColor: 'var(--storefront-button-bg)', color: 'var(--storefront-button-text)' }}
        >
          {linkLabel}
          <svg className="h-3 w-3 fill-current" viewBox="0 0 20 20" aria-hidden="true">
            <path
              clipRule="evenodd"
              d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z"
              fillRule="evenodd"
            />
          </svg>
        </a>
      ) : null}
    </article>
  )
}

function CardIcon({ name }: { name: string }) {
  const strokes = (
    <>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  )
  return (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.75} aria-hidden="true">
      {name === 'bookmark' || name === 'star' || name === 'rocket' || name === 'users' ? (
        <path d="M12 2l2.4 4.8 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4L4.2 7.6l5.4-.8L12 2z" />
      ) : (
        strokes
      )}
    </svg>
  )
}