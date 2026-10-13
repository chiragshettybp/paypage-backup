import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Modal } from '@heroui/react'
import { ImagePlus, RotateCcw, Trash2, ZoomIn } from 'lucide-react'
import { PAGE_ASSET_ACCEPTED_TYPES, PAGE_ASSET_MAX_BYTES, PAGE_COVER_ASPECT } from '../../../lib/constants'

const OUTPUT_WIDTH = 1920
const OUTPUT_HEIGHT = Math.round(OUTPUT_WIDTH / (16 / 9))

interface CropState {
  zoom: number
  x: number
  y: number
}

interface CoverCropDialogProps {
  isOpen: boolean
  sourceUrl: string | null
  onCancel: () => void
  onSave: (blob: Blob) => void
  isSaving: boolean
}

function CoverCropDialog({ isOpen, sourceUrl, onCancel, onSave, isSaving }: CoverCropDialogProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)

  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [viewport, setViewport] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [crop, setCrop] = useState<CropState>({ zoom: 1, x: 0, y: 0 })

  useEffect(() => {
    if (!isOpen) {
      setNatural(null)
      setCrop({ zoom: 1, x: 0, y: 0 })
    }
  }, [isOpen])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const measure = () => setViewport({ w: el.clientWidth, h: el.clientHeight })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [isOpen])

  const baseScale = natural && viewport.w > 0 ? Math.max(viewport.w / natural.w, viewport.h / natural.h) : 0
  const scale = baseScale * crop.zoom

  const clampCrop = useCallback(
    (next: CropState): CropState => {
      if (!natural || baseScale === 0) return next
      const s = baseScale * next.zoom
      const minX = viewport.w - natural.w * s
      const minY = viewport.h - natural.h * s
      return {
        zoom: next.zoom,
        x: Math.min(0, Math.max(minX, next.x)),
        y: Math.min(0, Math.max(minY, next.y)),
      }
    },
    [natural, baseScale, viewport.w, viewport.h],
  )

  const centerAtZoom = useCallback(
    (zoom: number) => {
      if (!natural || baseScale === 0) return { zoom, x: 0, y: 0 }
      const s = baseScale * zoom
      return { zoom, x: (viewport.w - natural.w * s) / 2, y: (viewport.h - natural.h * s) / 2 }
    },
    [natural, baseScale, viewport.w, viewport.h],
  )

  function handleImageLoad() {
    const img = imageRef.current
    if (!img) return
    setNatural({ w: img.naturalWidth, h: img.naturalHeight })
    setCrop(centerAtZoom(1))
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!natural) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: crop.x,
      originY: crop.y,
    }
    ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    setCrop((current) =>
      clampCrop({ ...current, x: drag.originX + (event.clientX - drag.startX), y: drag.originY + (event.clientY - drag.startY) }),
    )
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null
  }

  function handleZoom(zoom: number) {
    if (!natural || baseScale === 0) return
    const prevScale = baseScale * crop.zoom
    const centerX = (viewport.w / 2 - crop.x) / prevScale
    const centerY = (viewport.h / 2 - crop.y) / prevScale
    const nextScale = baseScale * zoom
    setCrop(
      clampCrop({
        zoom,
        x: viewport.w / 2 - centerX * nextScale,
        y: viewport.h / 2 - centerY * nextScale,
      }),
    )
  }

  async function handleSave() {
    const img = imageRef.current
    if (!img || !natural || scale === 0) return
    const canvas = document.createElement('canvas')
    canvas.width = OUTPUT_WIDTH
    canvas.height = OUTPUT_HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const sx = -crop.x / scale
    const sy = -crop.y / scale
    const sw = viewport.w / scale
    const sh = viewport.h / scale
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (blob) onSave(blob)
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => { if (!open && !isSaving) onCancel() }}>
      <Modal.Backdrop isDismissable={!isSaving}>
        <Modal.Container placement="center" size="lg">
          <Modal.Dialog className="max-h-[90vh]">
            <Modal.Header>
              <Modal.Icon className="bg-accent-soft text-accent-soft-foreground">
                <ImagePlus className="size-5" aria-hidden="true" />
              </Modal.Icon>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">Crop cover image</Modal.Heading>
              <Modal.CloseTrigger aria-label="Close crop editor" isDisabled={isSaving} />
            </Modal.Header>
            <Modal.Body>
              <div className="space-y-4">
                <div
                  ref={viewportRef}
                  className="relative w-full touch-none select-none overflow-hidden rounded-xl border border-border bg-surface-secondary"
                  style={{ aspectRatio: `${PAGE_COVER_ASPECT}`, cursor: 'grab' }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  role="application"
                  aria-label="Drag to reposition the image"
                >
                  {sourceUrl ? (
                    <img
                      ref={imageRef}
                      src={sourceUrl}
                      alt=""
                      draggable={false}
                      onLoad={handleImageLoad}
                      className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
                      style={{
                        width: natural ? natural.w * scale : undefined,
                        height: natural ? natural.h * scale : undefined,
                        transform: natural ? `translate(${crop.x}px, ${crop.y}px)` : undefined,
                      }}
                    />
                  ) : null}
                </div>

                <label className="flex items-center gap-3">
                  <ZoomIn className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="sr-only">Zoom</span>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.01}
                    value={crop.zoom}
                    onChange={(event) => handleZoom(Number(event.target.value))}
                    className="min-h-6 w-full"
                    aria-label="Zoom image"
                  />
                </label>
                <p className="text-xs leading-4 text-muted">
                  Drag to reposition, zoom to fill the 16:9 frame. The full image stays sharp.
                </p>
              </div>
            </Modal.Body>
            <Modal.Footer className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="secondary"
                className="min-h-11"
                onPress={() => setCrop(centerAtZoom(1))}
                isDisabled={isSaving}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="secondary" className="min-h-11" onPress={onCancel} isDisabled={isSaving}>
                  Cancel
                </Button>
                <Button className="min-h-11" onPress={() => void handleSave()} isPending={isSaving} isDisabled={!natural}>
                  Save cover
                </Button>
              </div>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

interface CoverEditorProps {
  coverUrl: string | null
  fallbackUrl: string | null
  onCoverChange: (url: string | null) => void
  onUpload: (file: File) => Promise<string>
  disabled?: boolean
}

export function CoverEditor({ coverUrl, fallbackUrl, onCoverChange, onUpload, disabled }: CoverEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [sourceUrl, setSourceUrl] = useState<string | null>(null)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl) }, [sourceUrl])

  const effectiveUrl = coverUrl ?? fallbackUrl

  function pickFile(file: File | null) {
    setError(null)
    if (!file) return
    if (!(PAGE_ASSET_ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
      setError('Use a PNG, JPEG or WebP image.')
      return
    }
    if (file.size > PAGE_ASSET_MAX_BYTES) {
      setError('That image is too large. Keep it under 5 MB.')
      return
    }
    if (sourceUrl) URL.revokeObjectURL(sourceUrl)
    setPendingFile(file)
    setSourceUrl(URL.createObjectURL(file))
  }

  async function saveCropped(blob: Blob) {
    if (!pendingFile) return
    setIsSaving(true)
    setError(null)
    try {
      const ext = pendingFile.type === 'image/png' ? 'png' : pendingFile.type === 'image/webp' ? 'webp' : 'jpg'
      const file = new File([blob], `cover-${Date.now()}.${ext}`, { type: blob.type || 'image/jpeg' })
      const url = await onUpload(file)
      onCoverChange(url)
      closeCrop()
    } catch {
      setError('Upload failed. Your previous cover is unchanged.')
    } finally {
      setIsSaving(false)
    }
  }

  function closeCrop() {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl)
    setSourceUrl(null)
    setPendingFile(null)
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-border bg-surface-secondary">
        <div style={{ aspectRatio: `${PAGE_COVER_ASPECT}` }} className="w-full">
          {effectiveUrl ? (
            <img src={effectiveUrl} alt="" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-xs text-muted">No cover image</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={PAGE_ASSET_ACCEPTED_TYPES.join(',')}
          className="sr-only"
          onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
        />
        <Button
          variant="secondary"
          size="sm"
          className="min-h-10"
          isDisabled={disabled}
          onPress={() => inputRef.current?.click()}
        >
          <ImagePlus className="size-4" aria-hidden="true" />
          {coverUrl ? 'Replace cover' : 'Upload cover'}
        </Button>
        {coverUrl ? (
          <Button
            variant="secondary"
            size="sm"
            className="min-h-10"
            isDisabled={disabled}
            onPress={() => onCoverChange(null)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Remove
          </Button>
        ) : null}
      </div>

      {error ? (
        <p className="text-xs leading-4 text-danger" role="alert">
          {error}
        </p>
      ) : !coverUrl && fallbackUrl ? (
        <p className="text-xs leading-4 text-muted">Using the product thumbnail. Upload a 16:9 cover to override it.</p>
      ) : null}

      <CoverCropDialog
        isOpen={Boolean(sourceUrl)}
        sourceUrl={sourceUrl}
        isSaving={isSaving}
        onCancel={closeCrop}
        onSave={(blob) => void saveCropped(blob)}
      />
    </div>
  )
}
