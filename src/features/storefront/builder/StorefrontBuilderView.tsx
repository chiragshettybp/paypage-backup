import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, toast } from '@heroui/react'
import { Check, Copy, ExternalLink, EyeOff, MailWarning, Save, Send } from 'lucide-react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { PageSkeleton } from '../../../components/ui/LoadingState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { StatusPill } from '../../../components/ui/StatusPill'
import { useAuth } from '../../../hooks/useAuth'
import { useMyProducts } from '../../products/hooks/useProductMutations'
import { useMySessions } from '../../sessions/hooks/useSessionMutations'
import { errorMessage } from '../../../lib/validators'
import { timeAgo } from '../../../lib/format'
import { deriveStorefrontStats, fetchStorefrontStats } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import type {
  StorefrontComponent,
  StorefrontComponentType,
  StorefrontConfig,
  StorefrontFaqItem,
  StorefrontProduct,
  StorefrontSession,
} from '../../../lib/types'
import { useMyStorefront } from '../hooks/useMyStorefront'
import { useSaveStorefront } from '../hooks/useStorefrontMutations'
import { defaultComponents, deepTrim, resolveStorefrontConfig } from '../lib/storefront'
import { useMyTestimonials } from '../components/StorefrontTestimonialsEditor'
import { useMyFaqItems } from '../components/StorefrontFaqEditor'
import { StorefrontBuilderPalette } from './StorefrontBuilderPalette'
import { StorefrontBuilderPreview } from './StorefrontBuilderPreview'
import { StorefrontBuilderSettings } from './StorefrontBuilderSettings'

type ComponentKind = StorefrontComponent['kind']

const LEGACY_FLAG_KIND = {
  products: 'showProducts',
  sessions: 'showSessions',
  testimonials: 'showTestimonials',
} as const

export function StorefrontBuilderView() {
  const { user, profile, canPublish, emailVerified } = useAuth()
  const storefront = useMyStorefront()
  const save = useSaveStorefront()
  const productsQuery = useMyProducts()
  const sessionsQuery = useMySessions()
  const testimonialsQuery = useMyTestimonials(profile?.id ?? null)
  const faqQuery = useMyFaqItems(profile?.id ?? null)

  const statsQuery = useQuery({
    queryKey: queryKeys.storefrontStats(profile?.id ?? ''),
    queryFn: () => fetchStorefrontStats(profile?.id as string),
    enabled: Boolean(profile?.id),
    refetchOnWindowFocus: true,
  })

  const [draft, setDraft] = useState<StorefrontConfig>(() => resolveStorefrontConfig(null))
  const [initialized, setInitialized] = useState(false)
  const [selectedKind, setSelectedKind] = useState<ComponentKind | null>('profile')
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

  const dirty = useMemo(
    () => JSON.stringify(deepTrim(draft)) !== JSON.stringify(deepTrim(savedConfig)),
    [draft, savedConfig],
  )

  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const previewTestimonials = useMemo(() => {
    const published = (testimonialsQuery.data ?? []).filter((t) => t.is_published)
    return [...published].sort(
      (a, b) => Number(b.is_pinned) - Number(a.is_pinned) || a.position - b.position,
    )
  }, [testimonialsQuery.data])

  const previewStats = useMemo(() => {
    const derived = deriveStorefrontStats(previewTestimonials, null)
    return statsQuery.data ?? derived
  }, [previewTestimonials, statsQuery.data])

  async function handleSave(publish: boolean) {
    if (!user) return
    const snapshot = JSON.stringify(draft)
    try {
      const result = await save.mutateAsync({ config: { ...draft }, publish })
      if (JSON.stringify(draft) === snapshot) {
        setDraft(resolveStorefrontConfig(result.config))
      }
      toast.success(publish ? (isPublished ? 'Changes published.' : 'Your PayPage is live.') : 'Saved as a draft.')
      setConfirmPublish(false)
      setConfirmUnpublish(false)
    } catch (error) {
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

  function patchTheme(patch: Partial<StorefrontConfig['theme']>) {
    setDraft((current) => ({ ...current, theme: { ...current.theme, ...patch } }))
  }

  function patchComponent(kind: ComponentKind, patch: Partial<StorefrontComponent>) {
    setDraft((current) => ({
      ...current,
      components: current.components.map((component) =>
        component.kind === kind ? ({ ...component, ...patch } as StorefrontComponent) : component,
      ),
    }))
  }

  function toggleComponent(kind: ComponentKind) {
    setDraft((current) => {
      const components = current.components.map((component) =>
        component.kind === kind
          ? ({ ...component, visible: component.visible === false } as StorefrontComponent)
          : component,
      )
      const flag = LEGACY_FLAG_KIND[kind as keyof typeof LEGACY_FLAG_KIND]
      const toggled = components.find((component) => component.kind === kind)
      return flag && toggled
        ? { ...current, [flag]: toggled.visible !== false, components }
        : { ...current, components }
    })
  }

  function moveComponent(kind: ComponentKind, dir: -1 | 1) {
    setDraft((current) => {
      const components = [...current.components]
      const from = components.findIndex((c) => c.kind === kind)
      const to = from + dir
      if (from < 0 || to < 0 || to >= components.length) return current
      ;[components[from], components[to]] = [components[to], components[from]]
      return { ...current, components }
    })
  }

  function removeComponent(kind: ComponentKind) {
    setDraft((current) => ({
      ...current,
      components: current.components.filter((component) => component.kind !== kind),
    }))
  }

  function addComponent(kind: StorefrontComponentType) {
    setDraft((current) => {
      if (current.components.some((component) => component.kind === kind)) return current
      const base = defaultComponents().find((component) => component.kind === kind)
      if (!base) return current
      const flag = LEGACY_FLAG_KIND[kind as keyof typeof LEGACY_FLAG_KIND]
      return {
        ...current,
        ...(flag ? { [flag]: true } : {}),
        components: [...current.components, { ...base, visible: true }],
      }
    })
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

  const liveProducts: StorefrontProduct[] = (productsQuery.data ?? [])
    .filter((product) => product.status === 'published')
    .map((product) => ({
      id: product.id,
      creator_id: product.creator_id,
      title: product.title,
      description: product.description,
      price: product.price,
      thumbnail_url: product.thumbnail_url,
      status: product.status,
      is_featured: product.is_featured,
      is_bestseller: product.is_bestseller,
      created_at: product.created_at,
    }))
  const liveSessions: StorefrontSession[] = (sessionsQuery.data ?? [])
    .filter((session) => session.status === 'active')
    .map((session) => ({
      id: session.id,
      creator_id: session.creator_id,
      title: session.title,
      description: session.description,
      duration_minutes: session.duration_minutes,
      price: session.price,
      status: session.status,
      is_featured: session.is_featured,
      is_bestseller: session.is_bestseller,
      created_at: session.created_at,
    }))
  const previewFaq: StorefrontFaqItem[] = (faqQuery.data ?? [])
    .filter((item) => item.is_published)
    .map((item) => ({ id: item.id, question: item.question, answer: item.answer, position: item.position }))

  const previewProfile = {
    id: profile.id,
    username: profile.username,
    name: profile.name,
    avatar_url: profile.avatar_url,
    bio: profile.bio,
    social_links: profile.social_links,
    storefront_visible: profile.storefront_visible,
  }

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

      <div className="grid gap-4 lg:h-[calc(100vh-12rem)] lg:grid-cols-[240px_minmax(0,1fr)_360px]">
        <div className="overflow-hidden rounded-2xl border border-border bg-surface lg:h-full">
          <StorefrontBuilderPalette
            components={draft.components}
            selectedKind={selectedKind}
            onSelect={setSelectedKind}
            onToggle={toggleComponent}
            onMove={moveComponent}
            onRemove={removeComponent}
            onAdd={addComponent}
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          <StorefrontBuilderPreview
            profile={previewProfile}
            config={draft}
            products={liveProducts}
            sessions={liveSessions}
            testimonials={previewTestimonials}
            faq={previewFaq}
            stats={previewStats}
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-surface lg:h-full">
          <StorefrontBuilderSettings
            theme={draft.theme}
            onPatchTheme={patchTheme}
            components={draft.components}
            selectedKind={selectedKind}
            onPatchComponent={patchComponent}
            creatorId={profile.id}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isPublished ? (
          <>
            <Button isPending={isBusy} isDisabled={!dirty || isBusy} onPress={() => handleSave(true)}>
              <Save className="size-4" aria-hidden="true" />
              Save changes
            </Button>
            <Button variant="danger" isDisabled={isBusy} onPress={() => setConfirmUnpublish(true)}>
              <EyeOff className="size-4" aria-hidden="true" />
              Unpublish
            </Button>
          </>
        ) : (
          <>
            <Button isPending={isBusy} isDisabled={!canPublish || isBusy} onPress={() => setConfirmPublish(true)}>
              <Send className="size-4" aria-hidden="true" />
              Publish
            </Button>
            <Button variant="tertiary" isDisabled={!dirty || isBusy} onPress={() => handleSave(false)}>
              <Save className="size-4" aria-hidden="true" />
              Save draft
            </Button>
          </>
        )}

        <span className="ml-auto flex items-center gap-2" role="status">
          {save.isPending ? (
            <StatusPill tone="amber" label="Saving…" />
          ) : dirty ? (
            <StatusPill tone="amber" label="Unsaved changes" />
          ) : isPublished ? (
            <StatusPill tone="green" label="Published" />
          ) : storefront.data?.config ? (
            <StatusPill tone="slate" label="Draft saved" />
          ) : (
            <StatusPill tone="slate" label="Not published" />
          )}
          {!dirty && !save.isPending && isPublished && storefront.data?.published_at ? (
            <span className="text-xs text-muted">Published {timeAgo(storefront.data.published_at)}</span>
          ) : null}
        </span>
      </div>

      <ConfirmDialog
        isOpen={confirmPublish}
        onOpenChange={setConfirmPublish}
        title="Publish your storefront?"
        description="Your theme, sections and content will go live on your public PayPage."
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