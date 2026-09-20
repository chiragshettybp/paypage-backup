import { cn } from '../../../lib/utils'
import type { StorefrontCategoryValue, StorefrontTheme } from '../../../lib/types'

interface StorefrontCategoryTabsProps {
  value: StorefrontCategoryValue
  theme: StorefrontTheme
  hasProducts: boolean
  hasSessions: boolean
  onChange: (value: StorefrontCategoryValue) => void
  interactive?: boolean
}

export function StorefrontCategoryTabs({
  value,
  theme,
  hasProducts,
  hasSessions,
  onChange,
  interactive = true,
}: StorefrontCategoryTabsProps) {
  const tabs: Array<{ value: StorefrontCategoryValue; label: string }> = [{ value: 'all', label: 'All' }]
  if (hasSessions) tabs.push({ value: 'sessions', label: '1:1 Call' })
  if (hasProducts) tabs.push({ value: 'products', label: 'Digital Products' })

  return (
    <section data-purpose="service-filters">
      <div className="no-scrollbar flex items-center space-x-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const active = tab.value === value
          const className = cn(
            'whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold outline-none transition-all active:scale-95',
            active
              ? 'text-white shadow-sm'
              : 'border font-medium',
          )
          const style = active
            ? { backgroundColor: theme.tabActiveBackground, color: theme.tabActiveText }
            : { backgroundColor: theme.tabInactiveBackground, borderColor: theme.tabInactiveText, color: theme.primaryText }
          const props = active ? { 'aria-current': 'page' as const } : {}
          if (interactive) {
            return (
              <button key={tab.value} type="button" className={className} style={style} onClick={() => onChange(tab.value)} {...props}>
                {tab.label}
              </button>
            )
          }
          return (
            <span key={tab.value} className={className} style={style} {...props}>
              {tab.label}
            </span>
          )
        })}
      </div>
    </section>
  )
}