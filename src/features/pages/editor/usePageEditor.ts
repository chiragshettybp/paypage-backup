import { useCallback, useEffect, useRef, useState } from 'react'
import { useSavePageCustomization } from '../hooks/usePageCustomization'
import { defaultPageConfig, resolvePageConfig, validatePageConfig } from '../lib/config'
import type { PageCustomization, PageCustomizationConfig, PageEntityType } from '../../../lib/types'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const serialize = (config: PageCustomizationConfig) => JSON.stringify(config)
const AUTOSAVE_MS = 1500

export interface UsePageEditorArgs {
  entityType: PageEntityType
  entityId: string
  ownerId: string
  /** Loaded once when the workspace mounts; later refetches never reset state. */
  initial: PageCustomization | null
}

export interface UsePageEditorResult {
  draft: PageCustomizationConfig
  updateDraft: (updater: (current: PageCustomizationConfig) => PageCustomizationConfig) => void
  replaceDraft: (next: PageCustomizationConfig) => void
  dirty: boolean
  saveState: SaveState
  error: string | null
  conflict: boolean
  lastSavedAt: string | null
  status: 'draft' | 'published'
  draftVersion: number
  publishedVersion: number
  saveDraft: () => Promise<boolean>
  publish: () => Promise<boolean>
  unpublish: () => Promise<boolean>
  resetToDefault: () => Promise<boolean>
  applyServer: (next: PageCustomization | null) => void
}

function initialConfig(
  initial: PageCustomization | null,
  entityType: PageEntityType,
  ownerId: string,
): PageCustomizationConfig {
  return resolvePageConfig(initial?.draft_config ?? initial?.published_config ?? null, entityType, { ownerId })
}

export function usePageEditor({ entityType, entityId, ownerId, initial }: UsePageEditorArgs): UsePageEditorResult {
  const saveMutation = useSavePageCustomization()

  const [draft, setDraft] = useState<PageCustomizationConfig>(() => initialConfig(initial, entityType, ownerId))
  const [draftVersion, setDraftVersion] = useState(initial?.draft_version ?? 0)
  const [publishedVersion, setPublishedVersion] = useState(initial?.published_version ?? 0)
  const [status, setStatus] = useState<'draft' | 'published'>(initial?.status ?? 'draft')
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(initial?.updated_at ?? null)
  const [dirty, setDirty] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)

  const baseline = useRef(serialize(initial?.draft_config ?? initialConfig(initial, entityType, ownerId)))
  const draftRef = useRef(draft)
  const versionsRef = useRef({ draftVersion, publishedVersion })
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  useEffect(() => {
    versionsRef.current = { draftVersion, publishedVersion }
  }, [draftVersion, publishedVersion])

  const markDirty = useCallback((next: PageCustomizationConfig) => {
    setDirty(serialize(next) !== baseline.current)
  }, [])

  const updateDraft = useCallback(
    (updater: (current: PageCustomizationConfig) => PageCustomizationConfig) => {
      setDraft((current) => {
        const next = updater(current)
        markDirty(next)
        return next
      })
      setSaveState((state) => (state === 'saving' ? state : 'idle'))
    },
    [markDirty],
  )

  const replaceDraft = useCallback(
    (next: PageCustomizationConfig) => {
      setDraft(next)
      markDirty(next)
      setSaveState('idle')
    },
    [markDirty],
  )

  const applyServer = useCallback(
    (next: PageCustomization | null) => {
      const resolved = initialConfig(next, entityType, ownerId)
      setDraft(resolved)
      baseline.current = serialize(next?.draft_config ?? resolved)
      setDraftVersion(next?.draft_version ?? 0)
      setPublishedVersion(next?.published_version ?? 0)
      setStatus(next?.status ?? 'draft')
      setLastSavedAt(next?.updated_at ?? null)
      setDirty(false)
      setConflict(false)
      setError(null)
      setSaveState('idle')
    },
    [entityType, ownerId],
  )

  const persist = useCallback(
    (action: 'draft' | 'publish' | 'unpublish' | 'reset'): Promise<boolean> => {
      // Capture the draft at call time so later edits never replace what we send.
      const sent = action === 'unpublish' || action === 'reset' ? null : draftRef.current
      const sentSerialized = sent ? serialize(sent) : null

      const run = async (): Promise<boolean> => {
        // Read the expected version when the request actually fires (after any
        // queued save), so concurrent saves can never send a stale version.
        const expectedVersion =
          action === 'publish'
            ? versionsRef.current.publishedVersion
            : versionsRef.current.draftVersion

        setSaveState('saving')
        setError(null)
        try {
          const result = await saveMutation.mutateAsync({
            action,
            entityType,
            entityId,
            config: sent ?? undefined,
            expectedVersion,
          })

          if (action === 'reset') {
            const def = defaultPageConfig(entityType)
            draftRef.current = def
            baseline.current = serialize(def)
            setDraft(def)
            if (result) {
              versionsRef.current = {
                draftVersion: result.draft_version,
                publishedVersion: result.published_version,
              }
              setDraftVersion(result.draft_version)
              setPublishedVersion(result.published_version)
              setStatus('draft')
              setLastSavedAt(result.updated_at)
            }
            setDirty(false)
            setConflict(false)
            setSaveState('saved')
            return true
          }

          if (result) {
            const resolved = resolvePageConfig(
              result.draft_config ?? result.published_config ?? null,
              entityType,
              { ownerId },
            )
            baseline.current = serialize(result.draft_config ?? resolved)
            versionsRef.current = {
              draftVersion: result.draft_version,
              publishedVersion: result.published_version,
            }
            setDraftVersion(result.draft_version)
            setPublishedVersion(result.published_version)
            setStatus(result.status)
            setLastSavedAt(result.updated_at)

            // Only adopt the server's draft when the user hasn't edited since we
            // sent it; otherwise keep the newer local edits and stay dirty.
            if (sentSerialized !== null && serialize(draftRef.current) === sentSerialized) {
              draftRef.current = resolved
              setDraft(resolved)
              setDirty(false)
            } else {
              setDirty(serialize(draftRef.current) !== baseline.current)
            }
          } else if (action === 'unpublish') {
            setStatus('draft')
          }

          setConflict(false)
          setSaveState('saved')
          return true
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : 'Could not save your changes.'
          if (/changed somewhere else|stale/i.test(message)) setConflict(true)
          setError(message)
          setSaveState('error')
          return false
        }
      }

      // Serialize writes: a queued save reads fresh versions and never overlaps.
      const next = queueRef.current.then(run, run)
      queueRef.current = next.then(
        () => undefined,
        () => undefined,
      )
      return next
    },
    [entityType, entityId, ownerId, saveMutation],
  )

  const saveDraft = useCallback(() => persist('draft'), [persist])

  const publish = useCallback(async () => {
    const validation = validatePageConfig(draftRef.current, entityType, { ownerId })
    if (!validation.ok) {
      setError(validation.errors[0] ?? 'This page is not ready to publish.')
      setSaveState('error')
      return false
    }
    if (!validation.config.sections.some((section) => section.visible)) {
      setError('Add at least one visible section before publishing.')
      setSaveState('error')
      return false
    }
    return persist('publish')
  }, [entityType, ownerId, persist])

  const unpublish = useCallback(() => persist('unpublish'), [persist])
  const resetToDefault = useCallback(() => persist('reset'), [persist])

  // Debounced autosave while the draft is dirty, idle, and not in conflict.
  useEffect(() => {
    if (!dirty || conflict || saveState === 'saving') return
    const timer = setTimeout(() => {
      void persist('draft')
    }, AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [draft, dirty, conflict, saveState, persist])

  return {
    draft,
    updateDraft,
    replaceDraft,
    dirty,
    saveState,
    error,
    conflict,
    lastSavedAt,
    status,
    draftVersion,
    publishedVersion,
    saveDraft,
    publish,
    unpublish,
    resetToDefault,
    applyServer,
  }
}
