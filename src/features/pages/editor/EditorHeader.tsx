import { Button, Dropdown } from '@heroui/react'
import { ChevronLeft, EyeOff, Monitor, MoreHorizontal, RotateCcw, Save, Send, Smartphone } from 'lucide-react'
import { cn } from '../../../lib/utils'
import type { SaveState } from './usePageEditor'

export type PreviewDevice = 'desktop' | 'mobile'
export type EditorPane = 'sections' | 'preview' | 'design'

interface EditorHeaderProps {
  entityTitle: string
  entityTypeLabel: string
  status: 'draft' | 'published'
  dirty: boolean
  saveState: SaveState
  saveDetail: string | null
  canPublish: boolean
  isBusy: boolean
  device: PreviewDevice
  pane: EditorPane
  onDeviceChange: (device: PreviewDevice) => void
  onPaneChange: (pane: EditorPane) => void
  onBack: () => void
  onSaveDraft: () => void
  onPrimary: () => void
  onUnpublish: () => void
  onReset: () => void
}

const DEVICES: { id: PreviewDevice; label: string; icon: typeof Monitor }[] = [
  { id: 'desktop', label: 'Desktop', icon: Monitor },
  { id: 'mobile', label: 'Mobile', icon: Smartphone },
]

const PANES: { id: EditorPane; label: string }[] = [
  { id: 'sections', label: 'Sections' },
  { id: 'preview', label: 'Preview' },
  { id: 'design', label: 'Design' },
]

function statusLabel({ status, dirty, saveState, saveDetail }: Pick<EditorHeaderProps, 'status' | 'dirty' | 'saveState' | 'saveDetail'>) {
  if (saveState === 'saving') return 'Saving…'
  if (saveState === 'error') return 'Save failed'
  if (dirty) return 'Unsaved changes'
  if (saveDetail) return saveDetail
  return status === 'published' ? 'Published' : 'Draft saved'
}

export function EditorHeader({
  entityTitle,
  entityTypeLabel,
  status,
  dirty,
  saveState,
  saveDetail,
  canPublish,
  isBusy,
  device,
  pane,
  onDeviceChange,
  onPaneChange,
  onBack,
  onSaveDraft,
  onPrimary,
  onUnpublish,
  onReset,
}: EditorHeaderProps) {
  const label = statusLabel({ status, dirty, saveState, saveDetail })
  const dot =
    saveState === 'saving'
      ? 'bg-warning'
      : saveState === 'error'
        ? 'bg-danger'
        : dirty
          ? 'bg-warning'
          : status === 'published'
            ? 'bg-success'
            : 'bg-muted'

  const primaryDisabled = isBusy || (status === 'published' ? !dirty : !canPublish)

  return (
    <div className="shrink-0 border-b border-separator bg-surface">
      <header className="flex h-14 items-center gap-2 px-2 sm:px-3" aria-label="Page editor toolbar">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Page Studio"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>

        <div className="hidden min-w-0 flex-col leading-none sm:flex">
          <span className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">{entityTitle}</span>
          <span className="truncate text-xs leading-4 text-muted">{entityTypeLabel} · Page Studio</span>
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-center">
          <div
            role="group"
            aria-label="Preview device"
            className="hidden items-center gap-0.5 rounded-full border border-border bg-surface-secondary p-0.5 lg:inline-flex"
          >
            {DEVICES.map((option) => {
              const Icon = option.icon
              const active = device === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${option.label} preview`}
                  title={`${option.label} preview`}
                  onClick={() => onDeviceChange(option.id)}
                  className={cn(
                    'inline-flex size-9 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    active ? 'bg-surface text-foreground shadow-xs' : 'text-muted hover:text-foreground',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </div>

        <p className="hidden min-w-0 items-center gap-1.5 text-xs leading-4 text-muted md:inline-flex" role="status" title={label}>
          <span className={cn('size-1.5 shrink-0 rounded-full', dot)} aria-hidden="true" />
          <span className="truncate">{label}</span>
        </p>

        <Button
          variant="secondary"
          size="md"
          className="hidden min-h-11 shrink-0 sm:inline-flex"
          isDisabled={isBusy || !dirty}
          onPress={onSaveDraft}
        >
          <Save className="size-4" aria-hidden="true" />
          Save draft
        </Button>

        <Button
          variant="primary"
          size="md"
          className="min-h-11 shrink-0"
          isPending={isBusy}
          isDisabled={primaryDisabled}
          onPress={onPrimary}
        >
          {!isBusy && <Send className="size-4" aria-hidden="true" />}
          {status === 'published' ? 'Save' : 'Publish'}
        </Button>

        <Dropdown>
          <Dropdown.Trigger
            aria-label="More editor actions"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </Dropdown.Trigger>
          <Dropdown.Popover>
            <Dropdown.Menu
              aria-label="More editor actions"
              onAction={(key) => {
                if (key === 'save') onSaveDraft()
                if (key === 'unpublish') onUnpublish()
                if (key === 'reset') onReset()
              }}
            >
              <Dropdown.Item id="save" textValue="Save draft">
                <Save className="size-4" aria-hidden="true" />
                Save draft
              </Dropdown.Item>
              {status === 'published' ? (
                <Dropdown.Item id="unpublish" textValue="Unpublish" className="text-danger">
                  <EyeOff className="size-4" aria-hidden="true" />
                  Unpublish
                </Dropdown.Item>
              ) : null}
              <Dropdown.Item id="reset" textValue="Reset to default" className="text-danger">
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset to default
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </header>

      <nav aria-label="Editor views" className="border-t border-separator px-3 py-1.5 xl:hidden">
        <div role="group" aria-label="Switch editor view" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-secondary p-1">
          {PANES.map((option) => {
            const active = pane === option.id
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => onPaneChange(option.id)}
                className={cn(
                  'inline-flex min-h-10 items-center justify-center rounded-lg text-xs font-semibold leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                  active ? 'bg-surface text-foreground shadow-xs' : 'text-muted hover:text-foreground',
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
