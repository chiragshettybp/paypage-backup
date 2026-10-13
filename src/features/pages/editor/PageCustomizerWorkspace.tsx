import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@heroui/react'
import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { useMyProducts } from '../../products/hooks/useProductMutations'
import { useMySessions } from '../../sessions/hooks/useSessionMutations'
import { availableSections } from '../lib/sections'
import {
  addSection,
  applyDesignTokens,
  duplicateSection,
  moveSection,
  removeSection,
  toggleSection,
  updateAnimation,
  updateDesign,
  updateSectionSettings,
} from '../lib/edit'
import { usePageEditor } from './usePageEditor'
import { EditorHeader, type EditorPane, type PreviewDevice } from './EditorHeader'
import { SectionsPanel } from './SectionsPanel'
import { InspectorPanel } from './InspectorPanel'
import { PreviewCanvas } from './PreviewCanvas'
import type { RelatedItem } from '../render/PageRenderer'
import type {
  PageCustomization,
  PageCustomizationConfig,
  PageEntityType,
  PageDesignTokens,
  Product,
  Session,
  StorefrontConfig,
  StorefrontProfile,
} from '../../../lib/types'

interface PageCustomizerWorkspaceProps {
  entityType: PageEntityType
  entityId: string
  entity: Product | Session
  ownerId: string
  canPublish: boolean
  authorName: string | null
  authorUsername: string | null
  /** The creator's public storefront identity + theme, so the preview matches the live page. */
  storefrontProfile: StorefrontProfile | null
  storefrontConfig: StorefrontConfig
  initial: PageCustomization | null
  publicUrl: string | null
  onReload: () => Promise<PageCustomization | null>
  onUpload: (file: File) => Promise<string>
}

export function PageCustomizerWorkspace({
  entityType,
  entityId,
  entity,
  ownerId,
  canPublish,
  authorName,
  authorUsername,
  storefrontProfile,
  storefrontConfig,
  initial,
  publicUrl,
  onReload,
  onUpload,
}: PageCustomizerWorkspaceProps) {
  const navigate = useNavigate()
  const products = useMyProducts()
  const sessions = useMySessions()

  const editor = usePageEditor({ entityType, entityId, ownerId, initial })
  const {
    draft,
    updateDraft,
    dirty,
    saveState,
    error,
    conflict,
    lastSavedAt,
    status,
    saveDraft,
    publish,
    unpublish,
    resetToDefault,
    applyServer,
  } = editor

  const [selectedId, setSelectedId] = useState<string | null>(() => initial?.draft_config?.sections[0]?.id ?? null)
  const [device, setDevice] = useState<PreviewDevice>('desktop')
  const [pane, setPane] = useState<EditorPane>('preview')
  const [isBusy, setIsBusy] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [reloading, setReloading] = useState(false)

  const sections = draft.sections
  const selectedSection = sections.find((section) => section.id === selectedId) ?? null

  // Keep the selection valid as sections are added/removed.
  useEffect(() => {
    if (sections.length === 0) {
      if (selectedId !== null) setSelectedId(null)
      return
    }
    if (!selectedId || !sections.some((section) => section.id === selectedId)) {
      setSelectedId(sections[0].id)
    }
  }, [sections, selectedId])

  // Protect unsaved work on tab close / reload.
  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const related = useMemo<RelatedItem[]>(() => {
    const items: RelatedItem[] = []
    for (const product of products.data ?? []) {
      if (product.status !== 'published') continue
      if (entityType === 'product' && product.id === entityId) continue
      items.push({ id: product.id, title: product.title, entityType: 'product' })
    }
    for (const session of sessions.data ?? []) {
      if (session.status !== 'active') continue
      if (entityType === 'session' && session.id === entityId) continue
      items.push({ id: session.id, title: session.title, entityType: 'session' })
    }
    return items
  }, [products.data, sessions.data, entityType, entityId])

  const coverFallbackUrl = entityType === 'product' ? (entity as Product).thumbnail_url : null

  // A storefront profile is required for the preview's real creator header.
  // Before the public header loads (or if the creator has no username yet), fall
  // back to the signed-in identity so the preview still renders.
  const previewProfile = useMemo<StorefrontProfile>(
    () =>
      storefrontProfile ?? {
        id: ownerId,
        username: authorUsername,
        name: authorName ?? 'Your storefront',
        avatar_url: null,
        bio: '',
        social_links: {},
        storefront_visible: true,
      },
    [storefrontProfile, ownerId, authorUsername, authorName],
  )

  const available = useMemo(() => availableSections(entityType, sections), [entityType, sections])

  const runBusy = useCallback(async (action: () => Promise<boolean>) => {
    setIsBusy(true)
    try {
      return await action()
    } finally {
      setIsBusy(false)
    }
  }, [])

  const handleSaveDraft = useCallback(async () => {
    const ok = await runBusy(saveDraft)
    if (ok) toast.success('Draft saved')
  }, [runBusy, saveDraft])

  const handlePrimary = useCallback(async () => {
    const ok = await runBusy(publish)
    if (ok) toast.success(status === 'published' ? 'Page updated' : 'Page published')
    else if (!ok) toast.danger(error ?? 'Could not publish your page')
  }, [runBusy, publish, status, error])

  const handleUnpublish = useCallback(async () => {
    const ok = await runBusy(unpublish)
    setConfirmUnpublish(false)
    if (ok) toast.success('Page unpublished — buyers now see the default layout')
  }, [runBusy, unpublish])

  const handleReset = useCallback(async () => {
    const ok = await runBusy(resetToDefault)
    setConfirmReset(false)
    if (ok) toast.success('Reset to the default layout')
  }, [runBusy, resetToDefault])

  const handleReload = useCallback(async () => {
    setReloading(true)
    try {
      const fresh = await onReload()
      applyServer(fresh)
      toast.success('Reloaded the latest version')
    } finally {
      setReloading(false)
    }
  }, [onReload, applyServer])

  const handleBack = useCallback(() => {
    if (dirty) {
      setConfirmLeave(true)
      return
    }
    navigate('/dashboard?view=pages')
  }, [dirty, navigate])

  const saveDetail = lastSavedAt && !dirty && saveState !== 'saving' ? 'All changes saved' : null

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface" role="application" aria-label="Page editor">
      <EditorHeader
        entityTitle={entity.title}
        entityTypeLabel={entityType === 'product' ? 'Product' : 'Session'}
        status={status}
        dirty={dirty}
        saveState={saveState}
        saveDetail={saveDetail}
        canPublish={canPublish}
        isBusy={isBusy}
        device={device}
        pane={pane}
        onDeviceChange={setDevice}
        onPaneChange={setPane}
        onBack={handleBack}
        onSaveDraft={() => void handleSaveDraft()}
        onPrimary={() => void handlePrimary()}
        onUnpublish={() => setConfirmUnpublish(true)}
        onReset={() => setConfirmReset(true)}
      />

      <div aria-live="polite" className="sr-only">
        {dirty ? 'You have unsaved changes.' : 'All changes saved.'}
      </div>

      {conflict ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-warning/40 bg-warning-soft px-3 py-2 text-xs leading-4 text-warning-soft-foreground">
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">This page was changed somewhere else. Reload to continue — your unsaved edits will be discarded.</span>
          <Button size="sm" variant="secondary" className="min-h-9" isPending={reloading} onPress={() => void handleReload()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Reload
          </Button>
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-danger/40 bg-danger-soft px-3 py-2 text-xs leading-4 text-danger">
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <Button size="sm" variant="secondary" className="min-h-9" onPress={() => void handleSaveDraft()}>
            Retry
          </Button>
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)_340px]">
        <aside
          className={
            (pane === 'sections' ? 'block' : 'hidden') +
            ' min-h-0 border-r border-separator bg-surface xl:block'
          }
          aria-label="Sections"
        >
          <SectionsPanel
            sections={sections}
            selectedId={selectedId}
            available={available}
            onSelect={(id) => {
              setSelectedId(id)
              setPane('preview')
            }}
            onAdd={(type) => {
              updateDraft((current) => addSection(current, type))
              setPane('preview')
            }}
            onToggle={(id) => updateDraft((current) => toggleSection(current, id))}
            onMove={(id, direction) => updateDraft((current) => moveSection(current, id, direction))}
            onDuplicate={(id) => updateDraft((current) => duplicateSection(current, id))}
            onRemove={(id) => updateDraft((current) => removeSection(current, id))}
          />
        </aside>

        <main className={(pane === 'preview' ? 'block' : 'hidden') + ' min-h-0 xl:block'} aria-label="Live preview">
          <PreviewCanvas
            entityType={entityType}
            entity={entity}
            config={draft}
            profile={previewProfile}
            theme={storefrontConfig.theme}
            accentColor={storefrontConfig.accentColor}
            related={related}
            device={device}
            selectedSectionId={selectedId}
            onSelectSection={(id) => {
              setSelectedId(id)
              setPane('design')
            }}
          />
        </main>

        <aside
          className={
            (pane === 'design' ? 'block' : 'hidden') + ' min-h-0 border-l border-separator bg-surface xl:block'
          }
          aria-label="Design and settings"
        >
          <InspectorPanel
            entityType={entityType}
            section={selectedSection}
            config={draft}
            ownerId={ownerId}
            coverFallbackUrl={coverFallbackUrl}
            onUpdateSettings={(patch) => {
              if (!selectedId) return
              updateDraft((current: PageCustomizationConfig) => updateSectionSettings(current, selectedId, patch))
            }}
            onUpdateDesign={(patch: Partial<PageDesignTokens>) =>
              updateDraft((current) => updateDesign(current, patch))
            }
            onUpdateAnimation={(patch) => updateDraft((current) => updateAnimation(current, patch))}
            onApplyPreset={(tokens) => updateDraft((current) => applyDesignTokens(current, tokens))}
            onCoverChange={(url) => updateDraft((current) => ({ ...current, cover: { url } }))}
            onUpload={onUpload}
          />
        </aside>
      </div>

      {publicUrl && status === 'published' ? (
        <div className="pointer-events-none fixed bottom-4 right-4 hidden xl:block">
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-semibold text-foreground shadow-sm hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            View live page
          </a>
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={confirmUnpublish}
        onOpenChange={setConfirmUnpublish}
        title="Unpublish this page?"
        description="Buyers will see the default layout again. Your saved design is kept as a draft."
        confirmLabel="Unpublish"
        tone="danger"
        isPending={isBusy}
        onConfirm={() => void handleUnpublish()}
      />
      <ConfirmDialog
        isOpen={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset to the default layout?"
        description="This clears your customization for this page. The public page will use the default layout."
        confirmLabel="Reset"
        tone="danger"
        isPending={isBusy}
        onConfirm={() => void handleReset()}
      />
      <ConfirmDialog
        isOpen={confirmLeave}
        onOpenChange={setConfirmLeave}
        title="Discard unsaved changes?"
        description="You have edits that haven't been saved. Leaving now will discard them."
        confirmLabel="Discard and leave"
        tone="danger"
        onConfirm={() => {
          setConfirmLeave(false)
          navigate('/dashboard?view=pages')
        }}
      />
    </div>
  )
}
