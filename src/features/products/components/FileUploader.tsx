import { useRef, useState } from 'react'
import { Button } from '@heroui/react'
import { FileText, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { PRODUCT_FILE_EXTENSIONS, PRODUCT_FILE_MAX_BYTES } from '../../../lib/constants'

interface FileUploaderProps {
  currentPath: string | null
  file: File | null
  onChange: (next: { file: File | null; path: string | null }) => void
  error?: string | null
  isDisabled?: boolean
}

const ACCEPT = PRODUCT_FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',')

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function baseName(path: string | null): string | null {
  if (!path) return null
  const segment = path.split('/').pop() ?? path
  const dashIndex = segment.indexOf('-')
  return dashIndex >= 0 && dashIndex < segment.length - 1 ? segment.slice(dashIndex + 1) : segment
}

export function FileUploader({ currentPath, file, onChange, error, isDisabled }: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  function handleSelect(selected: File | null) {
    setLocalError(null)
    if (!selected) return
    const ext = selected.name.split('.').pop()?.toLowerCase() ?? ''
    if (!PRODUCT_FILE_EXTENSIONS.includes(ext as (typeof PRODUCT_FILE_EXTENSIONS)[number])) {
      setLocalError('That file type isn’t supported.')
      return
    }
    if (selected.size > PRODUCT_FILE_MAX_BYTES) {
      setLocalError('Files must be 100 MB or smaller.')
      return
    }
    onChange({ file: selected, path: null })
  }

  const shownError = error ?? localError
  const displayName = file ? file.name : baseName(currentPath)
  const displaySize = file ? humanSize(file.size) : null

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">Digital file</p>
      <div className="rounded-xl border border-border bg-surface p-4">
        {displayName ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
              <FileText className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
              <p className="text-xs text-muted">
                {displaySize ? `${displaySize} · ready to upload` : 'Stored privately — buyers get access after purchase.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="md"
                variant="secondary"
                type="button"
                className="min-h-11"
                isDisabled={isDisabled}
                onPress={() => inputRef.current?.click()}
              >
                <Upload className="size-4" aria-hidden="true" />
                Replace
              </Button>
              <Button
                size="md"
                variant="tertiary"
                type="button"
                isDisabled={isDisabled}
                className="min-h-11 text-danger"
                onPress={() => {
                  setLocalError(null)
                  onChange({ file: null, path: null })
                }}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-surface-secondary text-muted">
              <Upload className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Upload the file buyers receive</p>
              <p className="text-xs text-muted">PDF, ZIP, Office docs, images, audio, video and more — up to 100 MB.</p>
            </div>
            <Button
              size="md"
              type="button"
              className="min-h-11"
              isDisabled={isDisabled}
              onPress={() => inputRef.current?.click()}
            >
              <Upload className="size-4" aria-hidden="true" />
              Choose file
            </Button>
          </div>
        )}

        <input
          ref={inputRef}
          id="product-file-input"
          type="file"
          accept={ACCEPT}
          className="sr-only"
          aria-label="Digital product file"
          disabled={isDisabled}
          onChange={(event) => {
            handleSelect(event.target.files?.[0] ?? null)
            event.target.value = ''
          }}
        />

        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          Files are stored privately and never shown publicly.
        </p>
      </div>
      {shownError ? (
        <p role="alert" className="text-xs text-danger">
          {shownError}
        </p>
      ) : null}
    </div>
  )
}
