import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, toast } from '@heroui/react'
import {
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  MailWarning,
  Save,
  Send,
} from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { PageSkeleton } from '../../../components/ui/LoadingState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { StatusPill } from '../../../components/ui/StatusPill'
import { useAuth } from '../../../hooks/useAuth'
import { useMyProducts } from '../../products/hooks/useProductMutations'
import { useMySessions } from '../../sessions/hooks/useSessionMutations'
import { removePublicUrlObject, uploadPublicFile } from '../../../lib/api'
import { STORAGE_BUCKETS } from '../../../lib/constants'
import { errorMessage, validateStorefrontConfig } from '../../../lib/validators'
import { timeAgo } from '../../../lib/format'
import type { StorefrontConfig } from '../../../lib/types'
import { useMyStorefront } from '../hooks/useMyStorefront'
import { useSaveStorefront } from '../hooks/useStorefrontMutations'
import { DEFAULT_STOREFRONT_CONFIG, resolveStorefrontConfig } from '../lib/storefront'
import { StorefrontForm } from './StorefrontForm'
import { StorefrontLivePreview } from './StorefrontLivePreview'

export function StorefrontBuilderView() {
  const { user, profile, canPublish, emailVerified } = useAuth()
  const storefront = useMyStorefront()
  const save = useSaveStorefront()
  const productsQuery = useMyProducts()
  const sessionsQuery = useMySessions()

  const [draft, setDraft] = useState<StorefrontConfig>(DEFAULT_STOREFRONT_CONFIG)
  const [backgroundFile, setBackgroundFile] = useState<File | null>(null)
  const [initialized, setInitialized] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [confirmPublish, setConfirmPublish] = useState(false)

  useEffect(() => {
    if (storefront.isSuccess && !initialized) {
      setDraft(resolveStorefrontConfig(storefront.data?.config ?? null))
      setInitialized(true)
    }
  }, [storefront.isSuccess, storefront.data, initialized])

  const savedConfig = useMemo(
    () => resolveStorefrontConfig(storefront.data?.config ?? null),
    [storefront.data],
  )
  const isPublished = storefront.data?.is_published ?? false
  const username = profile?.username ?? null

  const dirty = useMemo(() => {
    if (backgroundFile) return true
    return JSON.stringify(draft) !== JSON.stringify(savedConfig)
  }, [draft, savedConfig, backgroundFile])

  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const validation = useMemo(() => validateStorefrontConfig(draft), [draft])
  const accentError =
    showErrors && !validation.valid
      ? (validation.errors.find((message) => message.toLowerCase().includes('accent')) ?? null)
      : null
  const backgroundError =
    showErrors && !validation.valid
      ? (validation.errors.find((message) => message.toLowerCase().includes('background')) ?? null)
      : null

  function patch(next: Partial<StorefrontConfig>) {
    setDraft((current) => ({ ...current, ...next }))
  }

  function handleBackgroundChange(next: { file: File | null; url: string | null }) {
    setBackgroundFile(next.file)
    patch({ backgroundUrl: next.url })
  }

  async function handleSave(publish: boolean) {
    setShowErrors(true)
    if (!validation.valid) {
      toast.danger('Please fix the highlighted fields before saving.')
      return
    }
    if (!user) return

    let uploadedUrl: string | null = null
    try {
      let backgroundUrl = draft.backgroundUrl
      if (backgroundFile) {
        uploadedUrl = await uploadPublicFile(STORAGE_BUCKETS.storefrontImages, user.id, backgroundFile)
        backgroundUrl = uploadedUrl
      }

      const result = await save.mutateAsync({
        config: { ...draft, backgroundUrl },
        publish,
      })

      const previousUrl = savedConfig.backgroundUrl
      if (previousUrl && previousUrl !== backgroundUrl) {
        await removePublicUrlObject(STORAGE_BUCKETS.storefrontImages, previousUrl).catch(() => {})
      }

      setDraft(resolveStorefrontConfig(result.config))
      setBackgroundFile(null)
      setShowErrors(false)
      toast.success(publish ? (isPublished ? 'Changes published.' : 'Your PayPage is live.') : 'Saved as a draft.')
    } catch (error) {
      if (uploadedUrl) {
        await removePublicUrlObject(STORAGE_BUCKETS.storefrontImages, uploadedUrl).catch(() => {})
      }
      toast.danger(errorMessage(error))
    }
  }

  const handleCopy = async () => {
    if (!username) return
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/@${username}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.danger('Could not copy the link. Please copy it manually.')
    }
  }

  if (storefront.isLoading) return <PageSkeleton />

  if (storefront.isError) {
    return (
      <ErrorState
        title="We couldn’t load your storefront"
        description="Something went wrong while loading your settings. Please try again."
        onRetry={() => void storefront.refetch()}
      />
    )
  }

  if (!profile) return <PageSkeleton />

  const liveProducts = (productsQuery.data ?? []).filter((product) => product.status === 'published')
  const liveSessions = (sessionsQuery.data ?? []).filter((session) => session.status === 'active')
  const isBusy = save.isPending

  return (
    <div className="space-y-6">
      <PageHeader
        title="Storefront"
        description="Design your public PayPage. Save a draft any time, and publish when you’re ready."
        actions={
          <>
            <StatusPill tone={isPublished ? 'green' : 'amber'} label={isPublished ? 'Published' : 'Draft'} />
            {username ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  isIconOnly
                  aria-label="Copy your PayPage link"
                  onPress={handleCopy}
                >
                  {copied ? (
                    <Check className="size-4 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                </Button>
                <a
                  href={`/@${username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium text-foreground transition hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  View live
                </a>
              </>
            ) : null}
          </>
        }
      />

      {!emailVerified ? (
        <Alert status="warning">
          <Alert.Indicator>
            <MailWarning className="size-5" aria-hidden="true" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>Verify your email to publish</Alert.Title>
            <Alert.Description>
              You can design and save your storefront now. Publishing unlocks once your email is
              confirmed.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <StorefrontForm
            values={draft}
            onChange={patch}
            backgroundFile={backgroundFile}
            onBackgroundChange={handleBackgroundChange}
            accentError={accentError}
            backgroundError={backgroundError}
            isDisabled={isBusy}
          />

          <div className="flex flex-wrap items-center gap-2">
            {isPublished ? (
              <>
                <Button isPending={isBusy} isDisabled={!dirty || isBusy} onPress={() => handleSave(true)}>
                  <Save className="size-4" aria-hidden="true" />
                  Save changes
                </Button>
                <Button
                  variant="danger"
                  isDisabled={isBusy}
                  onPress={() => setConfirmUnpublish(true)}
                >
                  <EyeOff className="size-4" aria-hidden="true" />
                  Unpublish
                </Button>
              </>
            ) : (
              <>
                <Button
                  isPending={isBusy}
                  isDisabled={!canPublish || isBusy}
                  onPress={() => setConfirmPublish(true)}
                >
                  <Send className="size-4" aria-hidden="true" />
                  Publish
                </Button>
                <Button
                  variant="tertiary"
                  isDisabled={!dirty || isBusy}
                  onPress={() => handleSave(false)}
                >
                  <Save className="size-4" aria-hidden="true" />
                  Save draft
                </Button>
              </>
            )}

            {dirty ? (
              <span className="text-xs font-medium text-warning" role="status">
                Unsaved changes
              </span>
            ) : isPublished && storefront.data?.published_at ? (
              <span className="text-xs text-muted">
                Published {timeAgo(storefront.data.published_at)}
              </span>
            ) : null}
          </div>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <StorefrontLivePreview
            profile={profile}
            config={draft}
            products={liveProducts}
            sessions={liveSessions}
          />
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmPublish}
        onOpenChange={setConfirmPublish}
        title="Publish your storefront?"
        description="Your hero, colours and sections will go live on your public PayPage."
        confirmLabel="Publish"
        isPending={isBusy}
        onConfirm={() => {
          setConfirmPublish(false)
          void handleSave(true)
        }}
      />

      <ConfirmDialog
        isOpen={confirmUnpublish}
        onOpenChange={setConfirmUnpublish}
        tone="danger"
        title="Unpublish your storefront?"
        description="Your page will revert to its default appearance. Your saved design is kept and can be published again."
        confirmLabel="Unpublish"
        isPending={isBusy}
        onConfirm={() => {
          setConfirmUnpublish(false)
          void handleSave(false)
        }}
      />
    </div>
  )
}
