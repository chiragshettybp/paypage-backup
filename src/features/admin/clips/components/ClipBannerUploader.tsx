import { useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { uploadPublicFile } from '../../../../lib/api'
import { CLIP_BANNER_ACCEPTED_TYPES, CLIP_BANNER_MAX_BYTES, STORAGE_BUCKETS } from '../../../../lib/constants'

interface ClipBannerUploaderProps {
  value: string | null
  onChange: (url: string | null) => void
  isDisabled?: boolean
  error?: string | null
}

/** Banners live in the public `clip-banners` bucket and the DB only accepts a
 *  public URL from that bucket, so the banner is uploaded rather than pasted. */
const BANNER_FOLDER = 'campaigns'

/**
 * Upload, preview or clear a campaign banner. Type and size are checked here so
 * an oversized file never leaves the browser, and the accepted types are spelled
 * out in the control instead of hidden in a file dialog.
 */
export function ClipBannerUploader({ value, onChange, isDisabled = false, error }: ClipBannerUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  async function handleFile(file: File) {
    setLocalError(null)

    if (!(CLIP_BANNER_ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
      setLocalError('Banner must be a PNG, JPEG, WEBP or GIF image.')
      return
    }
    if (file.size > CLIP_BANNER_MAX_BYTES) {
      setLocalError('Banner must be 5 MB or smaller.')
      return
    }

    setIsUploading(true)
    try {
      const url = await uploadPublicFile(STORAGE_BUCKETS.clipBanners, BANNER_FOLDER, file)
      onChange(url)
    } catch (uploadError) {
      setLocalError(uploadError instanceof Error ? uploadError.message : 'That upload failed. Please try again.')
    } finally {
      setIsUploading(false)
      // Allow re-picking the same file after a failure.
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const message = localError ?? error ?? null
  const busy = isUploading || isDisabled

  return (
    <div>
      <p className="text-sm font-medium leading-5 text-foreground">Banner</p>
      <p className="mt-0.5 text-xs leading-4 text-muted">
        PNG, JPEG, WEBP or GIF, up to 5 MB. Shown on the campaign card creators see.
      </p>

      {value ? (
        <div className="mt-2 flex items-start gap-3">
          <img
            src={value}
            alt=""
            className="size-20 shrink-0 rounded-xl border border-border object-cover"
          />
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <ImagePlus className="size-4" aria-hidden="true" />
              Replace
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onChange(null)
                setLocalError(null)
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          aria-busy={isUploading}
          className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 text-sm font-medium text-foreground transition hover:border-muted hover:bg-surface-secondary disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <ImagePlus className="size-4" aria-hidden="true" />
          {isUploading ? 'Uploading banner…' : 'Upload a banner'}
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={CLIP_BANNER_ACCEPTED_TYPES.join(',')}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void handleFile(file)
        }}
      />

      {message ? (
        <p role="alert" className="mt-1.5 text-xs font-medium leading-4 text-danger">
          {message}
        </p>
      ) : null}
    </div>
  )
}
