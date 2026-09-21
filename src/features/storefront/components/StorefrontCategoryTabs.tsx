import { SlidingTabs, type SlidingTabsItem } from '../../../components/ui/SlidingTabs'
import type { StorefrontCategoryValue } from '../../../lib/types'

interface StorefrontCategoryTabsProps {
  value: StorefrontCategoryValue
  hasProducts: boolean
  hasSessions: boolean
  onChange: (value: StorefrontCategoryValue) => void
}

export function StorefrontCategoryTabs({ value, hasProducts, hasSessions, onChange }: StorefrontCategoryTabsProps) {
  const tabs: SlidingTabsItem[] = [{ key: 'all', label: 'All' }]
  if (hasSessions) tabs.push({ key: 'sessions', label: '1:1 Call' })
  if (hasProducts) tabs.push({ key: 'products', label: 'Digital Products' })

  return (
    <section data-purpose="service-filters" className="pb-2">
      <SlidingTabs
        scrollable
        variant="storefront"
        size="lg"
        aria-label="Filter storefront content"
        selectedKey={value}
        onSelectionChange={(key) => onChange(key as StorefrontCategoryValue)}
        items={tabs}
      />
    </section>
  )
}