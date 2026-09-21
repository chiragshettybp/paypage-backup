import { cn } from '../../../lib/utils'
import type { StorefrontCategoryValue } from '../../../lib/types'

interface StorefrontCategoryTabsProps {
  value: StorefrontCategoryValue
  hasProducts: boolean
  hasSessions: boolean
  onChange: (value: StorefrontCategoryValue) => void
}

export function StorefrontCategoryTabs({ value, hasProducts, hasSessions, onChange }: StorefrontCategoryTabsProps) {
  const tabs: Array<{ value: StorefrontCategoryValue; label: string }> = [{ value: 'all', label: 'All' }]
  if (hasSessions) tabs.push({ value: 'sessions', label: '1:1 Call' })
  if (hasProducts) tabs.push({ value: 'products', label: 'Digital Products' })

  return (
    <section data-purpose="service-filters">
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const active = tab.value === value
          const className = cn(
            'min-h-11 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold leading-4 outline-none transition-standard press-strong focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 motion-reduce:transform-none',
            active ? 'shadow-sm' : 'border font-medium',
          )
          const style = active
            ? {
                backgroundColor: 'var(--storefront-tab-active-bg)',
                color: 'var(--storefront-tab-active-text)',
                borderColor: 'var(--storefront-tab-active-bg)',
              }
            : {
                backgroundColor: 'var(--storefront-tab-inactive-bg)',
                borderColor: 'var(--storefront-tab-inactive-text)',
                color: 'var(--storefront-primary-text)',
              }
          const props = active ? { 'aria-pressed': true } : { 'aria-pressed': false }
          return (
            <button
              key={tab.value}
              type="button"
              className={className}
              style={style}
              onClick={() => onChange(tab.value)}
              {...props}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}