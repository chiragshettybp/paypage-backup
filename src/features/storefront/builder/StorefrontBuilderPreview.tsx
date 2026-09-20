import { useMemo } from 'react'
import type {
  PublicStorefront,
  StorefrontConfig,
  StorefrontFaqItem,
  StorefrontProduct,
  StorefrontProfile,
  StorefrontSession,
  StorefrontStats,
  StorefrontTestimonial,
} from '../../../lib/types'
import { StorefrontRenderer } from '../components/StorefrontRenderer'
import { StorefrontTheme } from '../components/StorefrontTheme'

interface StorefrontBuilderPreviewProps {
  profile: StorefrontProfile
  config: StorefrontConfig
  products: StorefrontProduct[]
  sessions: StorefrontSession[]
  testimonials: StorefrontTestimonial[]
  faq: StorefrontFaqItem[]
}

/** Live storefront preview rendered through the SAME renderer the public page uses. */
export function StorefrontBuilderPreview({
  profile,
  config,
  products,
  sessions,
  testimonials,
  faq,
}: StorefrontBuilderPreviewProps) {
  const stats = useMemo<StorefrontStats>(() => {
    const rated = testimonials.filter((t) => t.rating != null)
    const average = rated.length
      ? rated.reduce((sum, t) => sum + (t.rating ?? 0), 0) / rated.length
      : null
    return {
      rating_avg: average,
      rating_count: rated.length,
      testimonials_count: testimonials.length,
      bookings_count: null,
    }
  }, [testimonials])

  const data: PublicStorefront = { profile, config, products, sessions, testimonials, faq, stats }

  return (
    <div className="flex justify-center py-6">
      <div className="w-full max-w-[390px] overflow-hidden rounded-[2rem] border border-border shadow-2xl">
        <div className="flex items-center justify-between border-b border-border bg-surface-secondary px-4 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Live preview</span>
          <span className="text-[11px] text-muted">390px · mobile</span>
        </div>
        <StorefrontTheme accentColor={config.accentColor}>
          <div className="max-h-[72vh] overflow-y-auto overscroll-contain">
            <StorefrontRenderer data={data} interactive={false} />
          </div>
        </StorefrontTheme>
      </div>
    </div>
  )
}