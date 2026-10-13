import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { ChevronLeft, MailWarning } from 'lucide-react'
import { PageSkeleton } from '../../../components/ui/LoadingState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { useAuth } from '../../../hooks/useAuth'
import { useMyProducts } from '../../products/hooks/useProductMutations'
import { useMySessions } from '../../sessions/hooks/useSessionMutations'
import { errorMessage } from '../../../lib/validators'
import { timeAgo } from '../../../lib/format'
import { deriveStorefrontStats, fetchStorefrontStats } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import { cn } from '../../../lib/utils'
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
import { ThemesModal } from './ThemesModal'
import { defaultComponents, deepTrim, resolveStorefrontConfig } from '../lib/storefront'
import { useMyTestimonials } from '../components/StorefrontTestimonialsEditor'
import { useMyFaqItems } from '../components/StorefrontFaqEditor'
import type { ComponentKind } from '../lib/sections'
import { EditorToolbar, type EditorMobileView, type SaveStatus } from './EditorToolbar'
import { StructurePanel } from './StructurePanel'
import { EditorCanvas } from './EditorCanvas'
import { InspectorPanel } from './InspectorPanel'
import type { CanvasDevice } from '../lib/sections'

const LEGACY_FLAG_KIND = {
  products: 'showProducts',
  sessions: 'showSessions',
  testimonials: 'showTestimonials',
} as const

export function StorefrontBuilderView() {
  const { user, profile, canPublish, emailVerified } = useAuth()
  const navigate = useNavigate()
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
  const [device, setDevice] = useState<CanvasDevice>('mobile')
  const [mobileView, setMobileView] = useState<EditorMobileView>('canvas')
  const [focusSignal, setFocusSignal] = useState<{ kind: ComponentKind; n: number } | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [themesOpen, setThemesOpen] = useState(false)

  const announce = useCallback((message: string) => setAnnouncement(message), [])

  useEffect(() => {
    if (storefront.isSuccess && !initialized) {
      setDraft(resolveStorefrontConfig(storefront.data?.config ?? null))
      setInitialized(true)
    }
  }, [storefront.isSuccess, storefront.data, initialized])

  // Sync draft when server config changes (e.g., after theme apply).
  // Only runs after initial load; avoids overwriting local edits if dirty.
  useEffect(() => {
    if (initialized && storefront.data?.config) {
      const serverConfig = resolveStorefrontConfig(storefront.data.config)
      setDraft((current) => {
        if (JSON.stringify(deepTrim(current)) === JSON.stringify(deepTrim(serverConfig))) {
          return current // already in sync
        }
        return serverConfig
      })
    }
  }, [storefront.data?.config, initialized])

  // The workspace takes over the viewport — lock the page behind it.
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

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

  // If the selected section is removed, fall back to the always-present profile.
  useEffect(() => {
    if (selectedKind && !draft.components.some((c) => c.kind === selectedKind)) {
      setSelectedKind('profile')
    }
  }, [draft.components, selectedKind])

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

  // A creator who has never saved has no `creator_storefront` row yet, and the
  // `creator_apply_theme` RPC (correctly) refuses with `storefront_not_found`.
  // Materialize the row first by saving the current draft (never publishes, so
  // it can't take a live storefront offline), then let the theme apply merge in.
  const ensureStorefront = useCallback(async () => {
    if (storefront.data) return
    await save.mutateAsync({ config: { ...draft }, publish: false })
  }, [storefront.data, save, draft])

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

  function moveComponentTo(kind: ComponentKind, toIndex: number) {
    setDraft((current) => {
      const from = current.components.findIndex((c) => c.kind === kind)
      if (from < 0) return current
      const moving = current.components[from]
      const rest = current.components.filter((c) => c.kind !== kind)
      const clamped = Math.max(0, Math.min(toIndex, rest.length))
      rest.splice(clamped, 0, moving)
      return { ...current, components: rest }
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

  function handleSelect(kind: ComponentKind) {
    setSelectedKind(kind)
    setFocusSignal((signal) => ({ kind, n: (signal?.n ?? 0) + 1 }))
    // Single-view layouts show one region at a time — selecting jumps to
    // the inspector, which always reflects the current selection.
    if (window.matchMedia('(max-width: 1279px)').matches) {
      setMobileView('inspector')
    }
  }

  if (storefront.isLoading || !profile) {
    return (
      <div className="editor-shell fixed inset-0 z-50 flex flex-col overflow-hidden bg-background" role="region" aria-label="Storefront visual builder">
        <div className="flex h-14 shrink-0 items-center gap-1 border-b border-separator bg-surface px-2 sm:px-3">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            aria-label="Back to dashboard"
            className="inline-flex size-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-secondary"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <span className="text-sm font-semibold text-foreground">Storefront</span>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md">
            <PageSkeleton />
          </div>
        </div>
      </div>
    )
  }

  if (storefront.isError) {
    return (
      <div className="editor-shell fixed inset-0 z-50 flex flex-col overflow-hidden bg-background" role="region" aria-label="Storefront visual builder">
        <div className="flex h-14 shrink-0 items-center gap-1 border-b border-separator bg-surface px-2 sm:px-3">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            aria-label="Back to dashboard"
            className="inline-flex size-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-secondary"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <span className="text-sm font-semibold text-foreground">Storefront</span>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md">
            <ErrorState
              title="We couldn’t load your storefront"
              description="Something went wrong while loading your settings. Please try again."
              isRetrying={storefront.isFetching}
              onRetry={() => void storefront.refetch()}
            />
          </div>
        </div>
      </div>
    )
  }

const liveProducts: StorefrontProduct[] = (productsQuery.data ?? [])
    .filter((product) => product.status === 'published')
    .map((product) => ({
      id: product.id,
      creator_id: product.creator_id,
      title: product.title,
      description: product.description,
      price: product.price,
      pricing_type: product.pricing_type,
      minimum_price: product.minimum_price,
      suggested_price: product.suggested_price,
      compare_at_price: product.compare_at_price,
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
      pricing_type: session.pricing_type,
      minimum_price: session.minimum_price,
      suggested_price: session.suggested_price,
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
  const saveStatus: SaveStatus = save.isPending
    ? 'saving'
    : dirty
      ? 'unsaved'
      : isPublished
        ? 'published'
        : storefront.data?.config
          ? 'draft'
          : 'new'
  const saveDetail =
    !dirty && !save.isPending && isPublished && storefront.data?.published_at
      ? `Published ${timeAgo(storefront.data.published_at)}`
      : null

  return (
    <div
      className="editor-shell fixed inset-0 z-50 flex flex-col overflow-hidden bg-background"
      role="region"
aria-label="Storefront visual builder"
    >
      <EditorToolbar
        username={username}
        isPublished={isPublished}
        dirty={dirty}
        isBusy={isBusy}
        canPublish={canPublish}
        saveStatus={saveStatus}
        saveDetail={saveDetail}
        copied={copied}
        device={device}
        onDeviceChange={setDevice}
        mobileView={mobileView}
        onMobileViewChange={setMobileView}
        onBack={() => navigate('/dashboard')}
        onCopyLink={() => void handleCopy()}
        onPrimary={() => {
          if (isPublished) void handleSave(true)
          else setConfirmPublish(true)
        }}
        onUnpublish={() => setConfirmUnpublish(true)}
        onPrebuiltThemes={() => setThemesOpen(true)}
      />

      {!emailVerified ? (
        <p role="note" className="flex shrink-0 items-center gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-xs leading-4 text-warning-soft-foreground">
          <MailWarning className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Verify your email to publish — designing and saving work now.
          </span>
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Page structure"
          className={cn(
            'min-h-0 w-full shrink-0 flex-col border-separator bg-surface sm:mx-auto sm:max-w-md xl:mx-0 xl:w-70 xl:border-r',
            mobileView === 'structure' ? 'flex' : 'hidden',
            'xl:flex',
          )}
        >
          <StructurePanel
            components={draft.components}
            selectedKind={selectedKind}
            onSelect={handleSelect}
            onToggle={toggleComponent}
            onMoveTo={moveComponentTo}
            onMoveStep={moveComponent}
            onAdd={addComponent}
            announce={announce}
          />
        </aside>

        <div
          className={cn(
            'min-h-0 min-w-0 flex-1 flex-col',
            mobileView === 'canvas' ? 'flex' : 'hidden',
            'xl:flex',
          )}
        >
          <EditorCanvas
            data={{
              profile: previewProfile,
              config: draft,
              products: liveProducts,
              sessions: liveSessions,
              testimonials: previewTestimonials,
              faq: previewFaq,
              stats: previewStats,
            }}
            config={draft}
            device={device}
            selectedKind={selectedKind}
            onSelectKind={handleSelect}
            focusSignal={focusSignal}
          />
        </div>

        <aside
          aria-label="Inspector"
          className={cn(
            'min-h-0 w-full shrink-0 flex-col border-separator bg-surface sm:mx-auto sm:max-w-md xl:mx-0 xl:w-80 xl:border-l',
            mobileView === 'inspector' ? 'flex' : 'hidden',
            'xl:flex',
          )}
        >
          <InspectorPanel
            theme={draft.theme}
            components={draft.components}
            selectedKind={selectedKind}
            onPatchTheme={patchTheme}
            onPatchComponent={patchComponent}
            onToggle={toggleComponent}
            onRemove={removeComponent}
            creatorId={profile.id}
          />
        </aside>
      </div>

      <div aria-live="polite" className="visually-hidden">
        {announcement}
      </div>

      <ConfirmDialog
        isOpen={confirmPublish}
        onOpenChange={setConfirmPublish}
        title="Publish your page?"
        description="Your page will go live at your public link."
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
        title="Unpublish your page?"
        description="Your page will be hidden. Your design is saved and can be republished."
        confirmLabel="Unpublish"
        isPending={isBusy}
        onConfirm={() => {
          setConfirmUnpublish(false)
          void handleSave(false)
        }}
      />

      <ThemesModal
        isOpen={themesOpen}
        onOpenChange={setThemesOpen}
        currentAppliedThemeId={storefront.data?.applied_theme_id ?? null}
        ensureStorefront={ensureStorefront}
      />
    </div>
  )
}


