import type { ReactNode } from 'react'
import { SlidingTabs } from '../../../components/ui/SlidingTabs'
import { CLIP_TABS } from '../lib/clipsUrlState'
import type { ClipsTab } from '../lib/clipsUrlState'

interface ClipCampaignTabsProps {
  activeTab: ClipsTab
  onTabChange: (tab: ClipsTab) => void
  children: (tab: ClipsTab) => ReactNode
}

/**
 * Thin wrapper over the shared SlidingTabs rendering the three Clips tabs with
 * URL-backed active state. Only the active tab's panel is rendered, so a tab
 * switch never leaves a stale list mounted behind the new one.
 */
export function ClipCampaignTabs({ activeTab, onTabChange, children }: ClipCampaignTabsProps) {
  return (
    <div className="border-b border-separator">
      <SlidingTabs
        items={CLIP_TABS.map((tab) => ({ key: tab.value, label: tab.label }))}
        selectedKey={activeTab}
        onSelectionChange={(key: string) => onTabChange(key as ClipsTab)}
        aria-label="Clips tabs"
        className="border-b-0"
      />
      <div className="pt-4">{children(activeTab)}</div>
    </div>
  )
}