import { useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ErrorState } from '../../../components/ui/ErrorState'
import { APP_NAME } from '../../../lib/constants'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { StorefrontRenderer } from '../components/StorefrontRenderer'
import { StorefrontSkeleton } from '../components/StorefrontSkeleton'
import { StorefrontUnavailable } from '../components/StorefrontUnavailable'
import { StorefrontTheme } from '../components/StorefrontTheme'
import { useStorefront } from '../hooks/useStorefront'
import { usePublicStorefrontRealtime } from '../hooks/useStorefrontRealtime'
import { parseUsernameParam, resolveStorefrontConfig } from '../lib/storefront'

export function StorefrontPage() {
  const { username: rawUsername } = useParams()
  const username = parseUsernameParam(rawUsername)
  const navigate = useNavigate()
  const location = useLocation()
  const query = useStorefront(username)

  const data = query.data
  const creatorId = data?.profile.id ?? null
  usePublicStorefrontRealtime(username, creatorId)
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
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn't load this PayPage"
          description="Something went wrong on our end. Please try again."
          isRetrying={query.isFetching}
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
      <StorefrontRenderer data={data} config={config} />
    </StorefrontTheme>
  )
}