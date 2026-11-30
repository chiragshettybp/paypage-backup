import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, WandSparkles } from 'lucide-react'
import { Button, Tooltip, toast } from '@heroui/react'
import { cn } from '../../../../lib/utils'
import { EXAMPLE_STOREFRONT } from '../../../landing/lib/example'
import type { StorefrontComponent, StorefrontComponentType, StorefrontConfig } from '../../../../lib/types'
import { defaultComponents } from '../../../storefront/lib/storefront'
import type { ComponentKind, CanvasDevice } from '../../../storefront/lib/sections'
import { EditorToolbar, type EditorMobileView, type SaveStatus } from '../../../storefront/builder/EditorToolbar'
import { StructurePanel } from '../../../storefront/builder/StructurePanel'
import { EditorCanvas } from '../../../storefront/builder/EditorCanvas'
import { InspectorPanel } from '../../../storefront/builder/InspectorPanel'

const LEGACY_FLAG_KIND = {
  products: 'showProducts',
  sessions: 'showSessions',
  testimonials: 'showTestimonials',
} as const

export interface ThemeWorkspaceViewProps {
  title: string
  onTitleChange: (title: string) => void
  description: string
  onDescriptionChange: (description: string) => void
  draft: StorefrontConfig
  onDraftChange: (draft: StorefrontConfig) => void
  saved: boolean
  status: 'draft' | 'published' | 'new'
  dirty: boolean
  isBusy: boolean
  isPublishing: boolean
  saveDetail?: string | null
  onBack: () => void
  onValidate: () => void
  onSave: () => void
  onPublish: () => void
  onUnpublish: () => void
}

/**
 * Admin Theme workspace: the SAME builder chrome as the creator editor
 * (toolbar + structure + canvas + inspector) rendered against a sample
 * creator shell (`EXAMPLE_STOREFRONT`), so a theme author sees exactly what a
 * creator applying the theme will get. The theme stores NO content — only the
 * token palette + optional component template; the sample shell is purely a
 * preview scaffold and is never saved.
 */
export function ThemeWorkspaceView({
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  draft,
  onDraftChange,
  saved,
  status,
  dirty,
  isBusy,
  isPublishing,
  saveDetail,
  onBack,
  onValidate,
  onSave,
  onPublish,
  onUnpublish,
}: ThemeWorkspaceViewProps) {
  const [selectedKind, setSelectedKind] = useState<ComponentKind | null>('profile')
  const [focusSignal, setFocusSignal] = useState<{ kind: ComponentKind; n: number } | null>(null)
  const [device, setDevice] = useState<CanvasDevice>('mobile')
  const [mobileView, setMobileView] = useState<EditorMobileView>('canvas')
  const [announcement, setAnnouncement] = useState('')
  const [copied, setCopied] = useState(false)

  const announce = useCallback((message: string) => setAnnouncement(message), [])

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  useEffect(() => {
    if (selectedKind && !draft.components.some((c) => c.kind === selectedKind)) {
      setSelectedKind('profile')
    }
  }, [draft.components, selectedKind])

  const saveStatus: SaveStatus = isBusy
    ? 'saving'
    : dirty
      ? 'unsaved'
      : status === 'published'
        ? 'published'
        : saved
          ? 'draft'
          : 'new'

  const preview = useMemo<typeof EXAMPLE_STOREFRONT>(
    () => ({ ...EXAMPLE_STOREFRONT, config: draft }),
    [draft],
  )

  function patchTheme(patch: Partial<StorefrontConfig['theme']>) {
    onDraftChange({
      ...draft,
      theme: { ...draft.theme, ...patch },
      accentColor: patch.accent ?? draft.accentColor,
    })
  }

  function patchComponent(kind: ComponentKind, patch: Partial<StorefrontComponent>) {
    onDraftChange({
      ...draft,
      components: draft.components.map((component) =>
        component.kind === kind ? ({ ...component, ...patch } as StorefrontComponent) : component,
      ),
    })
  }

  function toggleComponent(kind: ComponentKind) {
    onDraftChange((() => {
      const components = draft.components.map((component) =>
        component.kind === kind
          ? ({ ...component, visible: component.visible === false } as StorefrontComponent)
          : component,
      )
      const flag = LEGACY_FLAG_KIND[kind as keyof typeof LEGACY_FLAG_KIND]
      const toggled = components.find((component) => component.kind === kind)
      return flag && toggled
        ? { ...draft, [flag]: toggled.visible !== false, components }
        : { ...draft, components }
    })())
  }

  function moveComponentTo(kind: ComponentKind, toIndex: number) {
    const from = draft.components.findIndex((c) => c.kind === kind)
    if (from < 0) return
    const moving = draft.components[from]
    const rest = draft.components.filter((c) => c.kind !== kind)
    const clamped = Math.max(0, Math.min(toIndex, rest.length))
    rest.splice(clamped, 0, moving)
    onDraftChange({ ...draft, components: rest })
  }

  function moveComponent(kind: ComponentKind, dir: -1 | 1) {
    const components = [...draft.components]
    const from = components.findIndex((c) => c.kind === kind)
    const to = from + dir
    if (from < 0 || to < 0 || to >= components.length) return
    ;[components[from], components[to]] = [components[to], components[from]]
    onDraftChange({ ...draft, components })
  }

  function removeComponent(kind: ComponentKind) {
    onDraftChange({
      ...draft,
      components: draft.components.filter((component) => component.kind !== kind),
    })
  }

  function addComponent(kind: StorefrontComponentType) {
    if (draft.components.some((component) => component.kind === kind)) return
    const base = defaultComponents().find((component) => component.kind === kind)
    if (!base) return
    const flag = LEGACY_FLAG_KIND[kind as keyof typeof LEGACY_FLAG_KIND]
    onDraftChange({
      ...draft,
      ...(flag ? { [flag]: true } : {}),
      components: [...draft.components, { ...base, visible: true }],
    })
  }

  function handleSelect(kind: ComponentKind) {
    setSelectedKind(kind)
    setFocusSignal((signal) => ({ kind, n: (signal?.n ?? 0) + 1 }))
    if (window.matchMedia('(max-width: 1279px)').matches) {
      setMobileView('inspector')
    }
  }

  function handleCopy() {
    void navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      })
      .catch(() => toast.danger('Could not copy the link.'))
  }

  return (
    <div
      className="editor-shell fixed inset-0 z-50 flex flex-col overflow-hidden bg-background"
      role="region"
      aria-label="Theme visual workspace"
    >
      <EditorToolbar
        username={null}
        isPublished
        dirty={dirty}
        isBusy={isBusy}
        canPublish
        saveStatus={saveStatus}
        saveDetail={saveDetail}
        copied={copied}
        device={device}
        onDeviceChange={setDevice}
        mobileView={mobileView}
        onMobileViewChange={setMobileView}
        onBack={onBack}
        onCopyLink={handleCopy}
        onPrimary={onSave}
        onUnpublish={onUnpublish}
      />

      <div className="shrink-0 border-b border-separator bg-surface px-4 py-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-48 flex-1 flex-col gap-1.5">
            <span className="text-xs font-medium leading-4 text-foreground">Theme name</span>
            <input
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              placeholder="e.g. Coral — Warm and bold"
              autoComplete="off"
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </label>
          <label className="min-w-64 flex-[1.5] flex-col gap-1.5">
            <span className="text-xs font-medium leading-4 text-foreground">Description</span>
            <input
              value={description}
              onChange={(event) => onDescriptionChange(event.target.value)}
              placeholder="What does this look say? Shown in the Theme Library."
              autoComplete="off"
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </label>
          <div className="flex items-center gap-2">
            <Button
              variant="tertiary"
              className="min-h-11"
              isDisabled={isBusy}
              onPress={() => {
                onValidate()
              }}
            >
              <WandSparkles className="size-4" aria-hidden="true" />
              Validate
            </Button>
            {saved && status !== 'published' ? (
              <Button
                variant="primary"
                className="min-h-11"
                isPending={isPublishing}
                isDisabled={isBusy || dirty}
                onPress={onPublish}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Publish
              </Button>
            ) : status !== 'published' ? (
              <Tooltip>
                <Tooltip.Trigger>
                  <span className="inline-flex">
                    <Button
                      variant="primary"
                      className="min-h-11"
                      isDisabled={isBusy}
                      onPress={onPublish}
                    >
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      Publish
                    </Button>
                  </span>
                </Tooltip.Trigger>
                <Tooltip.Content>
                  <Tooltip.Arrow />
                  {dirty ? 'Save your latest changes, then publish.' : 'Save once to publish.'}
                </Tooltip.Content>
              </Tooltip>
            ) : null}
          </div>
        </div>
      </div>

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
            data={preview}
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
            creatorId={null}
          />
        </aside>
      </div>

      <div aria-live="polite" className="visually-hidden">
        {announcement}
      </div>
    </div>
  )
}