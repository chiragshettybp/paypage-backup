import { useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ErrorState } from '../../../components/ui/ErrorState'
import { APP_NAME } from '../../../lib/constants'
import { clipDescription, useSeo } from '../../../lib/seo'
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
  // Public storefront: indexable, shareable. The bio is the most honest
  // description of the page; when absent the fallback names the creator and
  // what a visitor can do here rather than inventing anything.
  useSeo(
    data
      ? {
          title: `${data.profile.name} (@${data.profile.username}) · ${APP_NAME}`,
          description: clipDescription(
            data.profile.bio ||
              `${data.profile.name} on ${APP_NAME} — shop digital products and book 1:1 sessions.`,
          ),
          path: `/@${data.profile.username}`,
          image: resolveStorefrontConfig(data.config).backgroundUrl ?? undefined,
        }
      : { title: APP_NAME, noindex: true },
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
          title="We couldn't load this page"
          description="Check your connection and try again."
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
