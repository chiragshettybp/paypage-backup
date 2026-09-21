import type { ReactNode } from 'react'
import { Tabs } from '@heroui/react'
import { cn } from '../../lib/utils'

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
      <Tabs selectedKey={selectedKey} onSelectionChange={(key) => onSelectionChange(String(key))}>
        <Tabs.ListContainer className="overflow-x-auto">
          <Tabs.List aria-label={ariaLabel}>
            {tabs.map((tab) => (
              <Tabs.Tab key={tab.key} id={tab.key}>
                {tab.label}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>
      <div role="tabpanel" aria-label={active?.label} className="min-w-0">
        {active ? active.content : null}
      </div>
    </div>
  )
}