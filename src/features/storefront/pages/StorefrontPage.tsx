import { useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ErrorState } from '../../../components/ui/ErrorState'
import { APP_NAME } from '../../../lib/constants'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { StorefrontBanner, StorefrontHero } from '../components/StorefrontHero'
import { StorefrontCatalog } from '../components/StorefrontCatalog'
import { StorefrontSkeleton } from '../components/StorefrontSkeleton'
import { StorefrontTheme } from '../components/StorefrontTheme'
import { StorefrontUnavailable } from '../components/StorefrontUnavailable'
import { useStorefront } from '../hooks/useStorefront'
import { parseUsernameParam, resolveStorefrontConfig } from '../lib/storefront'

export function StorefrontPage() {
  const { username: rawUsername } = useParams()
  const username = parseUsernameParam(rawUsername)
  const navigate = useNavigate()
  const location = useLocation()
  const query = useStorefront(username)

  const data = query.data
  useDocumentTitle(
    data ? `${data.profile.name} (@${data.profile.username}) · ${APP_NAME}` : APP_NAME,
  )

  useEffect(() => {
    if (username && rawUsername && rawUsername !== `@${username}`) {
      navigate(`/@${username}${location.search}`, { replace: true })
    }
  }, [username, rawUsername, navigate, location.search])

  if (!username) return <StorefrontUnavailable />

  if (query.isLoading) return <StorefrontSkeleton />

  if (query.isError) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <ErrorState
          title="We couldn’t load this PayPage"
          description="Something went wrong on our end. Please try again."
          onRetry={() => void query.refetch()}
        />
      </div>
    )
  }

  if (!data) return <StorefrontUnavailable username={username} />

  if (!data.profile.storefront_visible) return <StorefrontUnavailable username={username} />

  const config = resolveStorefrontConfig(data.config)

  return (
    <StorefrontTheme accentColor={config.accentColor}>
      <StorefrontBanner text={config.bannerText} />
      <StorefrontHero profile={data.profile} config={config} />
      <div className="mx-auto max-w-5xl px-4 py-10">
        <StorefrontCatalog
          username={username}
          config={config}
          products={data.products}
          sessions={data.sessions}
          showEmptyStates
        />
      </div>
    </StorefrontTheme>
  )
}
