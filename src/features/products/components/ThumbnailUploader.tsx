import { useEffect, useRef, useState } from 'react'
import { Button } from '@heroui/react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { THUMBNAIL_ACCEPTED_TYPES, THUMBNAIL_MAX_BYTES } from '../../../lib/constants'

interface ThumbnailUploaderProps {
  currentUrl: string | null
  file: File | null
  onChange: (next: { file: File | null; url: string | null }) => void
  error?: string | null
  isDisabled?: boolean
}

const ACCEPT = THUMBNAIL_ACCEPTED_TYPES.join(',')

export function ThumbnailUploader({ currentUrl, file, onChange, error, isDisabled }: ThumbnailUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(currentUrl)

  useEffect(() => {
    if (!file) {
      setPreview(currentUrl)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file, currentUrl])

  function handleSelect(selected: File | null) {
    setLocalError(null)
    if (!selected) return
    if (!THUMBNAIL_ACCEPTED_TYPES.includes(selected.type as (typeof THUMBNAIL_ACCEPTED_TYPES)[number])) {
      setLocalError('Use a PNG, JPG, WEBP or GIF image.')
      return
    }
    if (selected.size > THUMBNAIL_MAX_BYTES) {
      setLocalError('Images must be 5 MB or smaller.')
      return
    }
    onChange({ file: selected, url: null })
  }

  const shownError = error ?? localError

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">Thumbnail</p>
      <div className="flex items-start gap-4">
        <div className="relative size-24 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-secondary">
          {preview ? (
            <img src={preview} alt="Product thumbnail preview" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-muted">
              <ImagePlus className="size-6" aria-hidden="true" />
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-xs text-muted">
            Recommended 1:1, at least 400×400. PNG, JPG, WEBP or GIF up to 5 MB.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="md"
              variant="secondary"
              type="button"
              className="min-h-11"
              isDisabled={isDisabled}
              onPress={() => inputRef.current?.click()}
            >
              <ImagePlus className="size-4" aria-hidden="true" />
              {preview ? 'Replace image' : 'Upload image'}
            </Button>
            {preview ? (
              <Button
                size="md"
                variant="tertiary"
                type="button"
                isDisabled={isDisabled}
                className="min-h-11 text-danger"
                onPress={() => {
                  setLocalError(null)
                  onChange({ file: null, url: null })
                }}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </Button>
            ) : null}
          </div>
          <input
            ref={inputRef}
            id="product-thumbnail-input"
            type="file"
            accept={ACCEPT}
            className="sr-only"
            aria-label="Product thumbnail"
            disabled={isDisabled}
            onChange={(event) => {
              handleSelect(event.target.files?.[0] ?? null)
              event.target.value = ''
            }}
          />
        </div>
      </div>
      {shownError ? (
        <p role="alert" className="text-xs text-danger">
          {shownError}
        </p>
      ) : null}
    </div>
  )
}
