import { ChevronDown } from 'lucide-react'
import type { StorefrontFaqItem, StorefrontTheme } from '../../../lib/types'

interface StorefrontFaqAccordionProps {
  items: StorefrontFaqItem[]
  theme: StorefrontTheme
}

export function StorefrontFaqAccordion({ items, theme }: StorefrontFaqAccordionProps) {
  return (
    <section data-purpose="faq-section">
      <h2 className="mb-3 text-sm font-bold tracking-tight" style={{ color: theme.primaryText }}>
        Frequently asked questions
      </h2>
      <div className="space-y-2">
        {items.map((item) => (
          <details
            key={item.id}
            className="group rounded-2xl border bg-white shadow-sm"
            style={{ backgroundColor: theme.cardBackground, borderColor: theme.cardBorder }}
          >
            <summary
              className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold [&::-webkit-details-marker]:hidden"
              style={{ color: theme.primaryText }}
            >
              {item.question}
              <ChevronDown
                className="h-4 w-4 flex-shrink-0 transition-transform group-open:rotate-180"
                style={{ color: theme.secondaryText }}
                aria-hidden="true"
              />
            </summary>
            <p
              className="px-4 pb-4 text-xs leading-relaxed"
              style={{ color: theme.secondaryText }}
            >
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  )
}