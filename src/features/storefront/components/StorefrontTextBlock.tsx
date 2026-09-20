import { cn } from '../../../lib/utils'
import type { ButtonContent, StorefrontTheme, TextContent } from '../../../lib/types'

interface StorefrontTextBlockProps {
  text: TextContent
  theme: StorefrontTheme
}

export function StorefrontTextBlock({ text, theme }: StorefrontTextBlockProps) {
  return (
    <p
      className={cn(
        'text-sm leading-relaxed',
        text.align === 'center' && 'text-center',
        text.align === 'right' && 'text-right',
      )}
      style={{ color: theme.secondaryText }}
    >
      {text.content}
    </p>
  )
}

interface StorefrontButtonBlockProps {
  button: ButtonContent
  theme: StorefrontTheme
}

export function StorefrontButtonBlock({ button, theme }: StorefrontButtonBlockProps) {
  const className =
    'inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold transition-all hover:opacity-90 active:scale-95'
  const style = { backgroundColor: theme.buttonBackground, color: theme.buttonText }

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
  theme: StorefrontTheme
}

export function StorefrontTestimonialCta({ cta, theme }: StorefrontTestimonialCtaProps) {
  return (
    <p
      className={cn(
        'text-sm font-semibold leading-relaxed',
        cta.align === 'left' && 'text-left',
        cta.align === 'center' && 'text-center',
        cta.align === 'right' && 'text-right',
      )}
      style={{ color: theme.primaryText }}
    >
      {cta.content}
    </p>
  )
}