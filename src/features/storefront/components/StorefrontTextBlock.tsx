import { cn } from '../../../lib/utils'
import type { ButtonContent, TextContent } from '../../../lib/types'

interface StorefrontTextBlockProps {
  text: TextContent
}

export function StorefrontTextBlock({ text }: StorefrontTextBlockProps) {
  return (
    <p
      className={cn(
        'text-sm leading-relaxed',
        text.align === 'center' && 'text-center',
        text.align === 'right' && 'text-right',
      )}
      style={{ color: 'var(--storefront-secondary-text)' }}
    >
      {text.content}
    </p>
  )
}

interface StorefrontButtonBlockProps {
  button: ButtonContent
}

export function StorefrontButtonBlock({ button }: StorefrontButtonBlockProps) {
  const className =
    'inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold transition-all hover:opacity-90 active:scale-95'
  const style = { backgroundColor: 'var(--storefront-button-bg)', color: 'var(--storefront-button-text)' }

  if (!button.url) {
    return (
      <span className={cn(className, 'pointer-events-none')} style={style}>
        {button.label}
      </span>
    )
  }
  if (button.url.startsWith('http')) {
    return (
      <a href={button.url} target="_blank" rel="noreferrer" className={className} style={style}>
        {button.label}
      </a>
    )
  }
  return null
}

interface StorefrontTestimonialCtaProps {
  cta: TextContent
}

export function StorefrontTestimonialCta({ cta }: StorefrontTestimonialCtaProps) {
  return (
    <p
      className={cn(
        'text-sm font-semibold leading-relaxed',
        cta.align === 'left' && 'text-left',
        cta.align === 'center' && 'text-center',
        cta.align === 'right' && 'text-right',
      )}
      style={{ color: 'var(--storefront-primary-text)' }}
    >
      {cta.content}
    </p>
  )
}