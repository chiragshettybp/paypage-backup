import { Button, Dropdown } from '@heroui/react'
import {
  Check,
  ChevronLeft,
  Copy,
  ExternalLink,
  EyeOff,
  Monitor,
  MoreHorizontal,
  Palette,
  Rows3,
  Send,
  Smartphone,
  Tablet,
  WandSparkles,
} from 'lucide-react'
import { cn } from '../../../lib/utils'
import type { CanvasDevice } from '../lib/sections'

export type EditorMobileView = 'structure' | 'canvas' | 'inspector'

export type SaveStatus = 'saving' | 'unsaved' | 'published' | 'draft' | 'new'

interface EditorToolbarProps {
  username: string | null
  isPublished: boolean
  dirty: boolean
  isBusy: boolean
  canPublish: boolean
  saveStatus: SaveStatus
  saveDetail?: string | null
  copied: boolean
  device: CanvasDevice
  onDeviceChange: (device: CanvasDevice) => void
  mobileView: EditorMobileView
  onMobileViewChange: (view: EditorMobileView) => void
  onBack: () => void
  onCopyLink: () => void
  onPrimary: () => void
  onUnpublish: () => void
  /** Opens the Prebuilt Themes picker (only shown in the creator builder). */
  onPrebuiltThemes?: () => void
}

const DEVICE_OPTIONS: { id: CanvasDevice; label: string; icon: typeof Smartphone }[] = [
  { id: 'mobile', label: 'Mobile', icon: Smartphone },
  { id: 'tablet', label: 'Tablet', icon: Tablet },
  { id: 'desktop', label: 'Desktop', icon: Monitor },
]

const VIEW_OPTIONS: { id: EditorMobileView; label: string; icon: typeof Rows3 }[] = [
  { id: 'structure', label: 'Sections', icon: Rows3 },
  { id: 'canvas', label: 'Preview', icon: Smartphone },
  { id: 'inspector', label: 'Design', icon: WandSparkles },
]

const STATUS_META: Record<SaveStatus, { label: string; dot: string }> = {
  saving: { label: 'Saving…', dot: 'bg-warning editor-saving-dot' },
  unsaved: { label: 'Unsaved changes', dot: 'bg-warning' },
  published: { label: 'Published', dot: 'bg-success' },
  draft: { label: 'Draft saved', dot: 'bg-muted' },
  new: { label: 'Not published', dot: 'bg-muted' },
}

/**
 * Compact editor toolbar: context + back on the left, view/device
 * switchers centered, save state and publish actions on the right.
 * Nothing here mutates data directly — all actions delegate to the view,
 * which owns the existing save/publish flow.
 */
export function EditorToolbar({
  username,
  isPublished,
  dirty,
  isBusy,
  canPublish,
  saveStatus,
  saveDetail,
  copied,
  device,
  onDeviceChange,
  mobileView,
  onMobileViewChange,
  onBack,
  onCopyLink,
  onPrimary,
  onUnpublish,
  onPrebuiltThemes,
}: EditorToolbarProps) {
  const status = STATUS_META[saveStatus]
  const primaryDisabled = isPublished ? !dirty || isBusy : !canPublish || isBusy

  return (
    <div className="shrink-0 border-b border-separator bg-surface">
      <header className="flex h-14 items-center gap-1 px-2 sm:gap-2 sm:px-3" aria-label="Link In Bio editor toolbar">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to dashboard"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="hidden min-w-0 flex-col leading-none min-[420px]:flex" aria-current="page">
          <span className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">Link In Bio</span>
          <span className="truncate text-xs leading-4 text-muted">
            {username ? `@${username}` : 'Visual builder'}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <div
            role="group"
            aria-label="Preview device"
            className="hidden items-center gap-0.5 rounded-full border border-border bg-surface-secondary p-0.5 lg:inline-flex"
          >
            {DEVICE_OPTIONS.map((option) => {
              const Icon = option.icon
              const active = device === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  title={`${option.label} preview`}
                  aria-label={`${option.label} preview`}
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

        <p
          className="hidden min-w-0 items-center gap-1.5 text-xs leading-4 text-muted md:inline-flex"
          role="status"
          title={saveDetail ?? status.label}
        >
          <span className={cn('size-1.5 shrink-0 rounded-full', status.dot)} aria-hidden="true" />
          <span className="truncate">{status.label}</span>
        </p>

        {onPrebuiltThemes ? (
          <>
            <Button
              variant="secondary"
              size="md"
              className="hidden min-h-11 shrink-0 min-[420px]:inline-flex"
              onPress={onPrebuiltThemes}
            >
              <Palette className="size-4" aria-hidden="true" />
              Themes
            </Button>
            <Button
              variant="secondary"
              size="md"
              isIconOnly
              className="min-h-11 min-w-11 shrink-0 min-[420px]:hidden"
              aria-label="Browse prebuilt themes"
              onPress={onPrebuiltThemes}
            >
              <Palette className="size-4" aria-hidden="true" />
            </Button>
          </>
        ) : null}

        {username ? (
          <a
            href={`/@${username}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View live storefront (opens in a new tab)"
            title="View live"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:h-11 sm:w-auto sm:gap-1.5 sm:rounded-xl sm:border sm:border-border sm:px-3 sm:text-sm sm:font-semibold sm:leading-5"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">View live</span>
          </a>
        ) : null}

        <Button
          variant="primary"
          size="md"
          className="hidden min-h-11 shrink-0 min-[420px]:inline-flex"
          isPending={isBusy}
          isDisabled={primaryDisabled}
          onPress={onPrimary}
        >
          {!isBusy && <Send className="size-4" aria-hidden="true" />}
          {isPublished ? 'Save' : 'Publish'}
        </Button>
        <Button
          variant="primary"
          size="md"
          isIconOnly
          className="min-h-11 min-w-11 shrink-0 min-[420px]:hidden"
          aria-label={isPublished ? 'Save changes' : 'Publish storefront'}
          isPending={isBusy}
          isDisabled={primaryDisabled}
          onPress={onPrimary}
        >
          {!isBusy && <Send className="size-4" aria-hidden="true" />}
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
                if (key === 'copy') onCopyLink()
                if (key === 'unpublish') onUnpublish()
              }}
            >
              <Dropdown.Item id="copy" textValue="Copy storefront link">
                {copied ? (
                  <Check className="size-4 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
                {copied ? 'Link copied' : 'Copy storefront link'}
              </Dropdown.Item>
              {isPublished ? (
                <Dropdown.Item id="unpublish" textValue="Unpublish" className="text-danger">
                  <EyeOff className="size-4" aria-hidden="true" />
                  Unpublish
                </Dropdown.Item>
              ) : null}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </header>

      <nav aria-label="Editor views" className="border-t border-separator px-3 py-1.5 xl:hidden">
        <div role="group" aria-label="Switch editor view" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-secondary p-1">
          {VIEW_OPTIONS.map((option) => {
            const Icon = option.icon
            const active = mobileView === option.id
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => onMobileViewChange(option.id)}
                className={cn(
                  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                  active ? 'bg-surface text-foreground shadow-xs' : 'text-muted hover:text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {option.label}
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
