import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dropdown, toast } from '@heroui/react'
import {
  Archive,
  ArrowUpRight,
  MoreHorizontal,
  Pencil,
  Power,
  PowerOff,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { useAuth } from '../../../hooks/useAuth'
import type { Session } from '../../../lib/types'
import { useDeleteSession, useSessionStatus } from '../hooks/useSessionMutations'

interface SessionStatusActionsProps {
  session: Session
}

export function SessionStatusActions({ session }: SessionStatusActionsProps) {
  const navigate = useNavigate()
  const { profile, canPublish } = useAuth()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const statusMutation = useSessionStatus()
  const deleteMutation = useDeleteSession()

  const publicHref = profile?.username ? `/@${profile.username}/session/${session.id}` : null

  function setStatus(status: Session['status'], successMessage: string) {
    if (status === 'active' && !canPublish) {
      toast.danger('Verify your email to activate sessions.')
      return
    }
    statusMutation.mutate(
      { session, status },
      {
        onSuccess: () => toast.success(successMessage),
        onError: (error: unknown) =>
          toast.danger(error instanceof Error ? error.message : 'Something went wrong.'),
      },
    )
  }

  function handleDelete() {
    deleteMutation.mutate(session, {
      onSuccess: () => {
        setConfirmOpen(false)
        toast.success('Session deleted.')
      },
      onError: (error: unknown) => toast.danger(error instanceof Error ? error.message : 'Something went wrong.'),
    })
  }

  return (
    <>
      <Dropdown>
        <Dropdown.Trigger
          aria-label={`Actions for ${session.title}`}
          className="inline-flex size-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Dropdown.Trigger>
        <Dropdown.Popover>
          <Dropdown.Menu
            // Same remount remedy as ProductStatusActions (D-004): items swap
            // with status, so a resolving mutation must not mutate ids mid-collection.
            key={session.status}
            aria-label={`Session actions for ${session.title}`}
            onAction={(key) => {
              switch (key) {
                case 'edit':
                  navigate(`/dashboard/sessions/${session.id}`)
                  break
                case 'view':
                  if (publicHref) window.open(publicHref, '_blank', 'noopener,noreferrer')
                  break
                case 'activate':
                  setStatus('active', 'Active.')
                  break
                case 'deactivate':
                  setStatus('inactive', 'Inactive.')
                  break
                case 'archive':
                  setStatus('archived', 'Archived.')
                  break
                case 'restore':
                  setStatus('inactive', 'Moved to inactive.')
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
            {session.status === 'active' && publicHref ? (
              <Dropdown.Item id="view" textValue="View public page">
                <ArrowUpRight className="size-4" aria-hidden="true" />
                View public page
              </Dropdown.Item>
            ) : null}
            {session.status !== 'active' ? (
              <Dropdown.Item id="activate" textValue="Activate">
                <Power className="size-4" aria-hidden="true" />
                Activate
              </Dropdown.Item>
            ) : (
              <Dropdown.Item id="deactivate" textValue="Deactivate">
                <PowerOff className="size-4" aria-hidden="true" />
                Deactivate
              </Dropdown.Item>
            )}
            {session.status !== 'archived' ? (
              <Dropdown.Item id="archive" textValue="Archive">
                <Archive className="size-4" aria-hidden="true" />
                Archive
              </Dropdown.Item>
            ) : (
              <Dropdown.Item id="restore" textValue="Restore">
                <RotateCcw className="size-4" aria-hidden="true" />
                Restore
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
        title="Delete this session?"
        description={
          <>
            <strong className="font-medium text-foreground">{session.title}</strong> and all of its availability
            slots will be permanently removed. This can’t be undone.
          </>
        }
        confirmLabel="Delete session"
        tone="danger"
        isPending={deleteMutation.isPending}
        onConfirm={handleDelete}
      />
    </>
  )
}

