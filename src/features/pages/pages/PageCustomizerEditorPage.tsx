import { useCallback, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { PackageOpen } from 'lucide-react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { PageSkeleton } from '../../../components/ui/LoadingState'
import { useAuth } from '../../../hooks/useAuth'
import { uploadPageAsset } from '../../../lib/api'
import { isUUID } from '../../../lib/validators'
import { useProduct } from '../../products/hooks/useProductMutations'
import { useSession } from '../../sessions/hooks/useSessionMutations'
import { useStorefrontHeader } from '../../storefront/hooks/useStorefront'
import { resolveStorefrontConfig } from '../../storefront/lib/storefront'
import { usePageCustomization } from '../hooks/usePageCustomization'
import { fetchPageCustomization } from '../../../lib/api'
import { PageCustomizerWorkspace } from '../editor/PageCustomizerWorkspace'
import type { PageEntityType, Product, Session } from '../../../lib/types'

export function PageCustomizerEditorPage() {
  const params = useParams()
  const navigate = useNavigate()
  const { user, profile, canPublish } = useAuth()

  const username = profile?.username ?? null

  const sessionId = params.sessionId && isUUID(params.sessionId) ? params.sessionId : null
  const productId = params.productId && isUUID(params.productId) ? params.productId : null
  const entityType: PageEntityType = sessionId ? 'session' : 'product'
  const entityId = sessionId ?? productId

  const productQuery = useProduct(entityType === 'product' ? (entityId ?? undefined) : undefined)
  const sessionQuery = useSession(entityType === 'session' ? (entityId ?? undefined) : undefined)
  const customizationQuery = usePageCustomization(entityType, entityId ?? undefined)
  // The creator's public storefront theme drives the preview's colours, matching
  // how the published page is themed.
  const headerQuery = useStorefrontHeader(username)
  const storefrontConfig = useMemo(
    () => resolveStorefrontConfig(headerQuery.data?.config ?? null),
    [headerQuery.data],
  )

  const entity: Product | Session | null =
    entityType === 'product' ? (productQuery.data ?? null) : (sessionQuery.data ?? null)

  const entityLoading = entityType === 'product' ? productQuery.isLoading : sessionQuery.isLoading
  const entityError = entityType === 'product' ? productQuery.isError : sessionQuery.isError
  const entityFetching = entityType === 'product' ? productQuery.isFetching : sessionQuery.isFetching

  const userError = profile?.role !== 'creator'

  const onReload = useCallback(async () => {
    if (!user || !entityId) return null
    return fetchPageCustomization(entityType, entityId, user.id)
  }, [user, entityId, entityType])

  const onUpload = useCallback(
    async (file: File) => {
      if (!user) throw new Error('Not signed in')
      return uploadPageAsset(user.id, file)
    },
    [user],
  )

  const unavailable = (!entityId && !entityLoading) || (!entityLoading && !entityError && !entity)

  if (!entityId || unavailable) {
    return (
      <div className="p-6">
        <EmptyState
          icon={PackageOpen}
          title="This page isn't available"
          description="It may have been removed, or it isn't yours to edit."
          action={<Button className="min-h-11" onPress={() => navigate('/dashboard?view=pages')}>Back to Page Studio</Button>}
        />
      </div>
    )
  }

  if (entityLoading || customizationQuery.isLoading) return <PageSkeleton />

  if (entityError || customizationQuery.isError || userError) {
    return (
      <div className="p-6">
        <ErrorState
          title="Couldn't open the editor"
          description="Check your connection and try again."
          isRetrying={entityFetching || customizationQuery.isFetching}
          onRetry={() => {
            if (entityType === 'product') void productQuery.refetch()
            else void sessionQuery.refetch()
            void customizationQuery.refetch()
          }}
        />
      </div>
    )
  }

  if (!entity || !user) return null

  const segment = entityType === 'product' ? 'product' : 'session'
  const publicUrl = username ? `/${username}/${segment}/${entityId}` : null

  return (
    <PageCustomizerWorkspace
      key={`${entityType}:${entityId}`}
      entityType={entityType}
      entityId={entityId}
      entity={entity}
      ownerId={user.id}
      canPublish={canPublish}
      authorName={profile?.name ?? null}
      authorUsername={username}
      storefrontProfile={headerQuery.data?.profile ?? null}
      storefrontConfig={storefrontConfig}
      initial={customizationQuery.data ?? null}
      publicUrl={publicUrl}
      onReload={onReload}
      onUpload={onUpload}
    />
  )
}
