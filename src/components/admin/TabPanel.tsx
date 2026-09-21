import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'
import { SlidingTabs } from '../ui/SlidingTabs'

export interface TabPanelTab {
  key: string
  label: string
  content: ReactNode
}

interface TabPanelProps {
  tabs: readonly TabPanelTab[]
  selectedKey: string
  onSelectionChange: (key: string) => void
  ariaLabel: string
  className?: string
}

export function TabPanel({ tabs, selectedKey, onSelectionChange, ariaLabel, className }: TabPanelProps) {
  const active = tabs.find((tab) => tab.key === selectedKey)
  return (
    <div className={cn('space-y-4', className)}>
      <SlidingTabs
        scrollable
        aria-label={ariaLabel}
        selectedKey={selectedKey}
        onSelectionChange={onSelectionChange}
        items={tabs.map((tab) => ({ key: tab.key, label: tab.label }))}
      />
      <div role="tabpanel" aria-label={active?.label} className="min-w-0">
        {active ? active.content : null}
      </div>
    </div>
  )
}