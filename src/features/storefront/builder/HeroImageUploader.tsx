import { useEffect, useRef, useState } from 'react'
import { Button } from '@heroui/react'
import { ImagePlus, Trash2 } from 'lucide-react'
import {
  STOREFRONT_IMAGE_MAX_BYTES,
  THUMBNAIL_ACCEPTED_TYPES,
} from '../../../lib/constants'

interface HeroImageUploaderProps {
  currentUrl: string | null
  file: File | null
  onChange: (next: { file: File | null; url: string | null }) => void
  error?: string | null
  isDisabled?: boolean
}

const ACCEPT = THUMBNAIL_ACCEPTED_TYPES.join(',')

export function HeroImageUploader({
  currentUrl,
  file,
  onChange,
  error,
  isDisabled,
}: HeroImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(currentUrl)

  useEffect(() => {
    if (!file) {
      setPreview(currentUrl)
      return
    }
    const objectUrl = URL.createObjectURL(file)
    setPreview(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, currentUrl])

  function handleSelect(selected: File | null) {
    setLocalError(null)
    if (!selected) return
    if (!THUMBNAIL_ACCEPTED_TYPES.includes(selected.type as (typeof THUMBNAIL_ACCEPTED_TYPES)[number])) {
      setLocalError('Use a PNG, JPG, WEBP or GIF image.')
      return
    }
    if (selected.size > STOREFRONT_IMAGE_MAX_BYTES) {
      setLocalError('Images must be 5 MB or smaller.')
      return
    }
    onChange({ file: selected, url: currentUrl })
  }

  const shownError = error ?? localError

  return (
    <div className="space-y-2">
      <span className="text-sm font-medium text-foreground">Background image</span>
      <div className="space-y-3">
        <div className="relative aspect-[16/7] w-full overflow-hidden rounded-xl border border-border bg-surface-secondary">
          {preview ? (
            <img src={preview} alt="Storefront background preview" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-muted">
              <ImagePlus className="size-6" aria-hidden="true" />
            </span>
          )}
        </div>
        <p className="text-xs text-muted">
          Optional. A wide image works best. PNG, JPG, WEBP or GIF up to 5 MB. Without one, your
          accent colour creates the background.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            type="button"
            isDisabled={isDisabled}
            onPress={() => inputRef.current?.click()}
          >
            <ImagePlus className="size-4" aria-hidden="true" />
            {preview ? 'Replace image' : 'Upload image'}
          </Button>
          {preview ? (
            <Button
              size="sm"
              variant="tertiary"
              type="button"
              isDisabled={isDisabled}
              className="text-danger"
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
          id="storefront-background-input"
          type="file"
          accept={ACCEPT}
          className="sr-only"
          aria-label="Storefront background image"
          disabled={isDisabled}
          onChange={(event) => {
            handleSelect(event.target.files?.[0] ?? null)
            event.target.value = ''
          }}
        />
      </div>
      {shownError ? (
        <p role="alert" className="text-xs text-danger">
          {shownError}
        </p>
      ) : null}
    </div>
  )
}
