import { useSearchParams } from 'react-router-dom'
import { Tabs } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { AccountSection } from '../components/AccountSection'
import { PayPageSection } from '../components/PayPageSection'
import { PayoutDetailsSection } from '../components/PayoutDetailsSection'
import { ProfileSection } from '../components/ProfileSection'
import { SocialLinksSection } from '../components/SocialLinksSection'

const TABS = [
  { id: 'profile', label: 'Profile' },
  { id: 'paypage', label: 'PayPage' },
  { id: 'social', label: 'Social links' },
  { id: 'payout', label: 'Payout details' },
  { id: 'account', label: 'Account' },
] as const

type TabId = (typeof TABS)[number]['id']

function isTabId(value: string | null): value is TabId {
  return TABS.some((tab) => tab.id === value)
}

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const requested = searchParams.get('tab')
  const activeTab: TabId = isTabId(requested) ? requested : 'profile'

  const handleTabChange = (key: string) => {
    const next = new URLSearchParams(searchParams)
    next.set('view', 'settings')
    next.set('tab', key)
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your profile, public PayPage, payout details and account."
      />

      <Tabs selectedKey={activeTab} onSelectionChange={(key) => handleTabChange(String(key))}>
        <Tabs.ListContainer className="overflow-x-auto">
          <Tabs.List aria-label="Settings sections">
            {TABS.map((tab) => (
              <Tabs.Tab key={tab.id} id={tab.id}>
                {tab.label}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>

        <Tabs.Panel id="profile" className="pt-6">
          <ProfileSection />
        </Tabs.Panel>
        <Tabs.Panel id="paypage" className="pt-6">
          <PayPageSection />
        </Tabs.Panel>
        <Tabs.Panel id="social" className="pt-6">
          <SocialLinksSection />
        </Tabs.Panel>
        <Tabs.Panel id="payout" className="pt-6">
          <PayoutDetailsSection />
        </Tabs.Panel>
        <Tabs.Panel id="account" className="pt-6">
          <AccountSection />
        </Tabs.Panel>
      </Tabs>
    </div>
  )
}
