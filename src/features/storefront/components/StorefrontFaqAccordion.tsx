import { ChevronDown } from 'lucide-react'
import type { StorefrontFaqItem } from '../../../lib/types'

interface StorefrontFaqAccordionProps {
  items: StorefrontFaqItem[]
}

export function StorefrontFaqAccordion({ items }: StorefrontFaqAccordionProps) {
  return (
    <section data-purpose="faq-section">
      <h2 className="mb-3 text-sm font-bold leading-5 tracking-tight" style={{ color: 'var(--storefront-primary-text)' }}>
        Frequently asked questions
      </h2>
      <div className="space-y-2">
        {items.map((item) => (
          <details
            key={item.id}
            className="group rounded-xl border shadow-sm"
            style={{ backgroundColor: 'var(--storefront-card-bg)', borderColor: 'var(--storefront-card-border)' }}
          >
            <summary
              className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold leading-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden"
              style={{ color: 'var(--storefront-primary-text)' }}
            >
              {item.question}
              <ChevronDown
                className="size-4 flex-shrink-0 transition-transform group-open:rotate-180"
                style={{ color: 'var(--storefront-secondary-text)' }}
                aria-hidden="true"
              />
            </summary>
            <p
              className="px-4 pb-4 text-xs leading-5"
              style={{ color: 'var(--storefront-secondary-text)' }}
            >
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  )
}