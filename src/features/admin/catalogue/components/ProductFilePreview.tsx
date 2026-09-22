import { useEffect, useState } from 'react'
import { FileQuestion, Loader2 } from 'lucide-react'
import { Button } from '@heroui/react'
import { getProductFileSignedUrl } from '../../../../lib/api'

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif)$/i

interface ProductFilePreviewProps {
  filePath: string | null
}

export function ProductFilePreview({ filePath }: ProductFilePreviewProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let alive = true
    setStatus('loading')
    setSignedUrl(null)
    if (!filePath) {
      setStatus('error')
      return
    }
    void getProductFileSignedUrl(filePath)
      .then((url) => {
        if (!alive) return
        if (url) setSignedUrl(url)
        setStatus(url ? 'ready' : 'error')
      })
      .catch(() => {
        if (alive) setStatus('error')
      })
    return () => {
      alive = false
    }
  }, [filePath])

  if (status === 'loading') {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-separator bg-surface-secondary/60 text-muted">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
        <p className="text-sm leading-5">Preparing preview…</p>
      </div>
    )
  }

  if (status === 'error' || !filePath || !signedUrl) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-separator bg-surface-secondary/60 px-6 text-center">
        <FileQuestion className="size-6 text-muted" aria-hidden="true" />
        <p className="text-sm leading-5 text-foreground">No preview available</p>
        <p className="max-w-sm text-xs leading-4 text-muted">
          {filePath
            ? 'This file type can’t be previewed here, or the file is missing from storage.'
            : 'This product has no digital file attached.'}
        </p>
      </div>
    )
  }

  const isImage = IMAGE_EXT.test(filePath)

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      {isImage ? (
        <img src={signedUrl} alt={filePath} className="max-h-96 w-full object-contain" />
      ) : (
        <div className="flex h-96 w-full flex-col">
          <div className="flex-1 overflow-auto p-4">
            <iframe
              title="Product file preview"
              src={signedUrl}
              className="h-full min-h-80 w-full rounded-lg border border-separator bg-white"
            />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-separator bg-surface-secondary/60 px-4 py-3">
            <p className="truncate text-xs leading-4 text-muted">Preview may be limited for non-PDF files.</p>
            <Button
              variant="secondary"
              size="md"
              className="min-h-10 shrink-0"
              onPress={() => window.open(signedUrl, '_blank', 'noopener,noreferrer')}
            >
              Open in new tab
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}