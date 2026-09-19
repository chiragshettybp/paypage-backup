import type {
  Profile,
  StorefrontConfig,
  StorefrontProduct,
  StorefrontSession,
} from '../../../lib/types'
import { StorefrontBanner, StorefrontHero } from '../components/StorefrontHero'
import { StorefrontCatalog } from '../components/StorefrontCatalog'
import { StorefrontTheme } from '../components/StorefrontTheme'

interface StorefrontLivePreviewProps {
  profile: Profile
  config: StorefrontConfig
  products: StorefrontProduct[]
  sessions: StorefrontSession[]
}

export function StorefrontLivePreview({
  profile,
  config,
  products,
  sessions,
}: StorefrontLivePreviewProps) {
  const username = profile.username ?? ''

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-secondary px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Live preview</span>
        <span className="truncate text-xs text-muted">paypage.com/@{username}</span>
      </div>
      <div inert className="pointer-events-none max-h-[38rem] overflow-y-auto">
        <StorefrontTheme accentColor={config.accentColor}>
          <StorefrontBanner text={config.bannerText} />
          <StorefrontHero profile={profile} config={config} />
          <div className="px-4 py-8">
            <StorefrontCatalog
              username={username}
              config={config}
              products={products}
              sessions={sessions}
            />
          </div>
        </StorefrontTheme>
      </div>
    </div>
  )
}
