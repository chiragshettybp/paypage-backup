import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dropdown, toast } from '@heroui/react'
import {
  Archive,
  ArrowUpRight,
  Download,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { useAuth } from '../../../hooks/useAuth'
import type { Product } from '../../../lib/types'
import { useDeleteProduct, useProductStatus } from '../hooks/useProductMutations'

interface ProductStatusActionsProps {
  product: Product
}

export function ProductStatusActions({ product }: ProductStatusActionsProps) {
  const navigate = useNavigate()
  const { profile, canPublish } = useAuth()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const statusMutation = useProductStatus()
  const deleteMutation = useDeleteProduct()

  const publicHref = profile?.username ? `/@${profile.username}/product/${product.id}` : null

  function setStatus(status: Product['status'], successMessage: string) {
    if (status === 'published') {
      if (!canPublish) {
        toast.danger('Verify your email address before publishing.')
        return
      }
      if (!product.file_path) {
        toast.danger('Upload the file before publishing.')
        return
      }
    }
    statusMutation.mutate(
      { product, status },
      {
        onSuccess: () => toast.success(successMessage),
        onError: (error: unknown) =>
          toast.danger(error instanceof Error ? error.message : 'Something went wrong.'),
      },
    )
  }

  function handleDelete() {
    deleteMutation.mutate(product, {
      onSuccess: () => {
        setConfirmOpen(false)
        toast.success('Product deleted.')
      },
      onError: (error: unknown) => toast.danger(error instanceof Error ? error.message : 'Something went wrong.'),
    })
  }

  return (
    <>
      <Dropdown>
        <Dropdown.Trigger
          aria-label={`Actions for ${product.title}`}
          className="press-strong transition-standard inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Dropdown.Trigger>
        <Dropdown.Popover>
          <Dropdown.Menu
            // Remount on status change: the item set swaps with status, and a
            // mutation resolving while the menu is open would otherwise change
            // item ids mid-collection (React Aria throws "Cannot change the id
            // of an item" and the page hits the error boundary). See D-004.
            key={product.status}
            aria-label={`Product actions for ${product.title}`}
            onAction={(key) => {
              switch (key) {
                case 'edit':
                  navigate(`/dashboard/products/${product.id}`)
                  break
                case 'view':
                  if (publicHref) window.open(publicHref, '_blank', 'noopener,noreferrer')
                  break
                case 'publish':
                  setStatus('published', 'Published.')
                  break
                case 'unpublish':
                  setStatus('draft', 'Moved to drafts.')
                  break
                case 'archive':
                  setStatus('archived', 'Archived.')
                  break
                case 'restore':
                  setStatus('draft', 'Restored to drafts.')
                  break
                case 'delete':
                  setConfirmOpen(true)
                  break
              }
            }}
          >
            <Dropdown.Item id="edit" textValue="Edit">
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Dropdown.Item>
            {product.status === 'published' && publicHref ? (
              <Dropdown.Item id="view" textValue="View public page">
                <ArrowUpRight className="size-4" aria-hidden="true" />
                View public page
              </Dropdown.Item>
            ) : null}
            {product.status !== 'published' ? (
              <Dropdown.Item id="publish" textValue="Publish">
                <Upload className="size-4" aria-hidden="true" />
                Publish
              </Dropdown.Item>
            ) : (
              <Dropdown.Item id="unpublish" textValue="Move to draft">
                <Download className="size-4" aria-hidden="true" />
                Move to draft
              </Dropdown.Item>
            )}
            {product.status !== 'archived' ? (
              <Dropdown.Item id="archive" textValue="Archive">
                <Archive className="size-4" aria-hidden="true" />
                Archive
              </Dropdown.Item>
            ) : (
              <Dropdown.Item id="restore" textValue="Restore">
                <RotateCcw className="size-4" aria-hidden="true" />
                Restore to drafts
              </Dropdown.Item>
            )}
            <Dropdown.Item id="delete" textValue="Delete" className="text-danger">
              <Trash2 className="size-4" aria-hidden="true" />
              Delete
            </Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>

      <ConfirmDialog
        isOpen={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this product?"
        description={
          <>
            <strong className="font-medium text-foreground">{product.title}</strong> and its file will be
            deleted permanently.
          </>
        }
        confirmLabel="Delete"
        tone="danger"
        isPending={deleteMutation.isPending}
        onConfirm={handleDelete}
      />
    </>
  )
}
