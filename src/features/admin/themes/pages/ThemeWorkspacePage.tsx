import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from '@heroui/react'
import { ChevronLeft } from 'lucide-react'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { PageSkeleton } from '../../../../components/ui/LoadingState'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { deepTrim, resolveStorefrontConfig } from '../../../storefront/lib/storefront'
import { useAdminTheme, useSaveTheme } from '../hooks/useAdminThemes'
import { validateThemeConfig } from '../lib/validateThemeConfig'
import { errorMessage } from '../../../../lib/validators'
import { AdminUnlockCancelled } from '../../lib/pin'
import type { StorefrontConfig } from '../../../../lib/types'
import { ThemeWorkspaceView } from '../components/ThemeWorkspaceView'

/**
 * Route entry for /admin/themes/new (create) and /admin/themes/:id (edit).
 * Owns the draft config + name, computes dirty vs the last-saved snapshot, and
 * drives the PIN-gated save/publish mutations. The presentational workspace
 * view stays a pure shell over the same builder components.
 */
export function ThemeWorkspacePage() {
  const { id } = useParams()
  const themeId = id ?? null
  const isNew = themeId === null
  const navigate = useNavigate()

  const themeQuery = useAdminTheme(themeId ?? '')
  const save = useSaveTheme()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [draft, setDraft] = useState<StorefrontConfig>(() => resolveStorefrontConfig(null))
  const [initialized, setInitialized] = useState(isNew)
  const [savedId, setSavedId] = useState<string | null>(themeId)
  const [savedConfig, setSavedConfig] = useState<StorefrontConfig | null>(null)
  const [status, setStatus] = useState<'new' | 'draft' | 'published'>(isNew ? 'new' : 'draft')
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)

  useEffect(() => {
    if (!isNew && themeQuery.isSuccess && !initialized) {
      const loaded = themeQuery.data
      setDraft(resolveStorefrontConfig(loaded.theme_config))
      setTitle(loaded.name)
      setDescription(loaded.description ?? '')
      setSavedId(loaded.id)
      setSavedConfig(deepTrim(resolveStorefrontConfig(loaded.theme_config)) as StorefrontConfig)
      setStatus(loaded.status === 'published' ? 'published' : 'draft')
      setInitialized(true)
    }
  }, [isNew, themeQuery.isSuccess, themeQuery.data, initialized])

  const dirty = useMemo(
    () => (isNew && savedId === null) || (initialized && JSON.stringify(deepTrim(draft)) !== JSON.stringify(savedConfig)),
    [draft, savedConfig, isNew, savedId, initialized],
  )

  const applyWrite = useCallback(
    async (publishP: boolean) => {
      if (!title.trim()) {
        toast.danger('Give the theme a name before saving.')
        return
      }
      const result = await save.mutateAsync({
        id: savedId,
        name: title,
        description,
        theme_config: draft,
        status: publishP ? 'published' : status === 'published' ? 'published' : 'draft',
      })
      setSavedId(result.id ?? savedId)
      setSavedConfig(deepTrim(draft) as StorefrontConfig)
      setStatus(publishP ? 'published' : 'draft')
      if (result.id && savedId !== result.id) {
        navigate(`/admin/themes/${result.id}`, { replace: true })
      }
    },
    [title, description, draft, savedId, status, save, navigate],
  )

  const handleSave = useCallback(() => {
    applyWrite(false).catch((error: unknown) => {
      if (error instanceof AdminUnlockCancelled) return
      toast.danger(errorMessage(error))
    })
  }, [applyWrite])

  const handlePublish = useCallback(() => {
    applyWrite(true).catch((error: unknown) => {
      if (error instanceof AdminUnlockCancelled) return
      toast.danger(errorMessage(error))
    })
  }, [applyWrite])

  const handleUnpublish = useCallback(() => {
    if (!title.trim()) {
      toast.danger('Give the theme a name before saving.')
      return
    }
    if (savedId === null) {
      toast.danger('Save the theme before unpublishing it.')
      return
    }
    void save
      .mutateAsync({ id: savedId, name: title, description, theme_config: draft, status: 'draft' })
      .then((result) => {
        setSavedId(result.id ?? savedId)
        setSavedConfig(deepTrim(draft) as StorefrontConfig)
        setStatus('draft')
        setConfirmUnpublish(false)
        if (result.id && savedId !== result.id) {
          navigate(`/admin/themes/${result.id}`, { replace: true })
        }
        toast.success('Theme unpublished.')
      })
      .catch((error: unknown) => {
        setConfirmUnpublish(false)
        if (error instanceof AdminUnlockCancelled) return
        toast.danger(errorMessage(error))
      })
  }, [title, description, draft, savedId, save, navigate])

  const handleValidate = useCallback(() => {
    const result = validateThemeConfig(deepTrim(draft))
    if (result.ok) {
      toast.success('Theme config is valid and save-ready.')
    } else {
      toast.danger(`Theme config has ${result.errors.length} ${result.errors.length === 1 ? 'issue' : 'issues'}: ${result.errors.join(' · ')}`)
    }
  }, [draft])

  if (isNew ? false : themeQuery.isLoading) {
    return (
      <div className="editor-shell fixed inset-0 z-50 flex flex-col overflow-hidden bg-background" role="region" aria-label="Theme visual workspace">
        <div className="flex h-14 shrink-0 items-center gap-1 border-b border-separator bg-surface px-2 sm:px-3">
          <button
            type="button"
            onClick={() => navigate('/admin?view=themes')}
            aria-label="Back to theme library"
            className="inline-flex size-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-secondary"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <span className="text-sm font-semibold text-foreground">Theme workspace</span>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md">
            <PageSkeleton />
          </div>
        </div>
      </div>
    )
  }

  if (!isNew && themeQuery.isError) {
    return (
      <div className="editor-shell fixed inset-0 z-50 flex flex-col overflow-hidden bg-background" role="region" aria-label="Theme visual workspace">
        <div className="flex h-14 shrink-0 items-center gap-1 border-b border-separator bg-surface px-2 sm:px-3">
          <button
            type="button"
            onClick={() => navigate('/admin?view=themes')}
            aria-label="Back to theme library"
            className="inline-flex size-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-secondary"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <span className="text-sm font-semibold text-foreground">Theme workspace</span>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md">
            <ErrorState
              title="We couldn’t load this theme"
              description="Something went wrong while fetching the theme. Please go back and try again."
              isRetrying={themeQuery.isFetching}
              onRetry={() => void themeQuery.refetch()}
            />
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <ThemeWorkspaceView
        title={title}
        onTitleChange={setTitle}
        description={description}
        onDescriptionChange={setDescription}
        draft={draft}
        onDraftChange={setDraft}
        saved={savedId !== null}
        status={status}
        dirty={dirty}
        isBusy={save.isPending}
        isPublishing={false}
        saveDetail={null}
        onBack={() => navigate('/admin?view=themes')}
        onValidate={handleValidate}
        onSave={handleSave}
        onPublish={handlePublish}
        onUnpublish={() => {
          if (status !== 'published') {
            toast.info('This theme is not published.')
            return
          }
          setConfirmUnpublish(true)
        }}
      />
      <ConfirmDialog
        isOpen={confirmUnpublish}
        onOpenChange={setConfirmUnpublish}
        title="Unpublish this theme?"
        description="Creators will no longer be able to apply it from the Theme Library. You can publish it again later."
        confirmLabel="Unpublish"
        tone="danger"
        isPending={save.isPending}
        onConfirm={handleUnpublish}
      />
    </>
  )
}