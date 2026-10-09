import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, AtSign, History, Inbox, ScrollText, ShieldCheck } from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { Card } from '../../../../components/ui/Card'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatCard } from '../../../dashboard/components/StatCard'
import { formatDateTime } from '../../../../lib/format'
import { AUTODM_REJECTION_NOTE_MIN } from '../../../../features/autodm/lib/constants'
import { autodmStatusMeta } from '../../../../features/autodm/lib/status'
import { validateRejectionNote } from '../../../../features/autodm/lib/validation'
import {
  useAdminAutoDMRequest,
  useAdminAutoDMRequestAudit,
  useAdminReviewAutoDMRequest,
} from '../hooks/useAdminAutoDMRequests'

const AUDIT_LABELS: Record<string, string> = {
  'admin.autodm.approve': 'Approved access',
  'admin.autodm.reject': 'Rejected request',
}

function DetailBackLink() {
  return (
    <Link
      to="/admin/autodm"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to AutoDM requests
    </Link>
  )
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-foreground">{value ?? '-'}</dd>
    </div>
  )
}

/**
 * Admin detail for a single AutoDM request: the request, the creator, every
 * prior attempt, and the review actions.
 *
 * Approve and reject are guarded by a typed confirmation rather than the admin
 * PIN — this grants a product login, not a payout. The server still requires
 * is_admin(), and the row is locked FOR UPDATE so two admins cannot both decide
 * the same request.
 */
export function AutoDMRequestDetailPage() {
  const params = useParams<{ id: string }>()
  const requestId = params.id ?? ''

  const query = useAdminAutoDMRequest(requestId)
  const audit = useAdminAutoDMRequestAudit(requestId)
  const review = useAdminReviewAutoDMRequest()

  const [approveOpen, setApproveOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectNote, setRejectNote] = useState('')
  const [rejectError, setRejectError] = useState<string | null>(null)

  if (query.isLoading) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatGrid>
        <ListSkeleton rows={3} />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn’t load this AutoDM request"
          description="It may no longer exist, or something went wrong while fetching it. Please go back and try again."
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      </div>
    )
  }

  if (!query.data) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <EmptyState
          icon={Inbox}
          title="That request no longer exists"
          description="It was probably removed along with the creator’s account. Head back to the queue to review the rest."
          action={
            <Link
              to="/admin/autodm"
              className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Back to AutoDM requests
            </Link>
          }
        />
      </div>
    )
  }

  const { request, creator, history } = query.data
  const meta = autodmStatusMeta(request.status)
  const isPending = request.status === 'pending'
  const busy = review.isPending
  const confirmValue = request.instagram_handle

  function runApprove() {
    review.run({
      request_id: request.id,
      creator_id: request.creator_id,
      action: 'approve',
      instagram_handle: request.instagram_handle,
      admin_note: null,
    })
    setApproveOpen(false)
  }

  function runReject() {
    const error = validateRejectionNote(rejectNote)
    if (error) {
      setRejectError(error)
      return
    }
    review.run({
      request_id: request.id,
      creator_id: request.creator_id,
      action: 'reject',
      instagram_handle: request.instagram_handle,
      admin_note: rejectNote.trim(),
    })
    setRejectNote('')
    setRejectError(null)
    setRejectOpen(false)
  }

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <div className="space-y-2">
        <PageHeader
          title={request.instagram_handle ? `@${request.instagram_handle}` : 'AutoDM request'}
          description="Review this creator’s AutoDM access request. Approving unlocks the external AutoDM link on their own AutoDM page."
          actions={<StatusPill tone={meta.tone} label={meta.label} size="md" />}
        />
        <PageMetaBar
          sources={[{ label: 'Attempt numbers derive from the creator’s full request history', kind: 'derived' }]}
          updatedAt={request.updated_at}
        />
      </div>

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={AtSign}
          label="Instagram"
          value={`@${request.instagram_handle}`}
          hint="The account AutoDM will run from"
        />
        <StatCard
          icon={History}
          label="Attempt"
          value={`${request.attempt_no} of ${request.attempts}`}
          hint="Rejections are kept, so this can be a re-request"
        />
        <StatCard
          icon={ScrollText}
          label="Submitted"
          value={formatDateTime(request.created_at)}
          hint={request.reviewed_at ? `Decided ${formatDateTime(request.reviewed_at)}` : 'Not decided yet'}
        />
        <StatCard
          icon={ShieldCheck}
          label="Reviewer"
          value={request.reviewer_username ? `@${request.reviewer_username}` : '—'}
          hint={request.reviewer_username ? 'Decided this request' : 'Awaiting a decision'}
        />
      </StatGrid>

      {isPending ? (
        <Card padding="lg">
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Decide this request</h2>
              <p className="text-sm leading-5 text-muted">
                Rejections need a reason — the creator reads it and can request again with a fresh
                attempt. Approving cannot be undone from here.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="md" className="min-h-11" onPress={() => setApproveOpen(true)}>
                Approve access
              </Button>
              <Button variant="danger" size="md" className="min-h-11" onPress={() => setRejectOpen(true)}>
                Reject with a reason
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card padding="lg">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill tone={meta.tone} label={meta.label} size="md" />
              <p className="text-sm leading-5 text-muted">
                This request was already decided
                {request.reviewed_at ? ` on ${formatDateTime(request.reviewed_at)}` : ''}
                {request.reviewer_username ? ` by @${request.reviewer_username}` : ''}.
              </p>
            </div>
            {request.admin_note ? (
              <div className="rounded-xl border border-border bg-surface-secondary p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Reason given</p>
                <p className="mt-1.5 text-sm leading-6 text-foreground">{request.admin_note}</p>
              </div>
            ) : null}
            <p className="text-xs leading-5 text-muted">
              Attempts are append-only. To change this decision, the creator has to submit a new
              request — approvals are terminal.
            </p>
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card padding="lg">
          <div className="space-y-4">
            <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Creator</h2>
            <dl className="space-y-3 text-sm leading-5">
              <InfoRow label="Name" value={creator.name || 'Unnamed creator'} />
              <InfoRow
                label="Username"
                value={
                  creator.username ? (
                    <Link
                      to={`/admin/creators/${creator.id}`}
                      className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      @{creator.username}
                    </Link>
                  ) : (
                    '—'
                  )
                }
              />
              <InfoRow label="Email" value={creator.email} />
              <InfoRow label="Joined" value={formatDateTime(creator.created_at)} />
              <InfoRow label="Account" value={creator.is_suspended ? 'Suspended' : 'Active'} />
            </dl>
          </div>
        </Card>

        <Card padding="lg">
          <div className="space-y-4">
            <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Request</h2>
            <dl className="space-y-3 text-sm leading-5">
              <InfoRow label="Instagram" value={`@${request.instagram_handle}`} />
              <InfoRow label="Submitted" value={formatDateTime(request.created_at)} />
              <InfoRow label="Decided" value={request.reviewed_at ? formatDateTime(request.reviewed_at) : '—'} />
            </dl>
            <div className="border-t border-separator pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Creator’s note</p>
              <p className="mt-1.5 text-sm leading-6 text-foreground">
                {request.note || (
                  <span className="text-muted">No note was included with this request.</span>
                )}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card padding="lg">
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Attempt history</h2>
            <p className="text-sm leading-5 text-muted">
              Every request this creator has made, newest first. Nothing is ever erased.
            </p>
          </div>
          {history.length === 0 ? (
            <p className="text-sm leading-5 text-muted">No other attempts on record.</p>
          ) : (
            <ul className="space-y-2">
              {history.map((entry) => (
                <li
                  key={entry.id}
                  className={
                    entry.id === request.id
                      ? 'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft/40 px-4 py-3'
                      : 'flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-secondary px-4 py-3'
                  }
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-5 text-foreground">
                      Attempt {entry.attempt_no} · @{entry.instagram_handle}
                      {entry.id === request.id ? (
                        <span className="ml-2 text-xs font-normal text-muted">(this request)</span>
                      ) : null}
                    </p>
                    <p className="text-xs leading-4 text-muted">{formatDateTime(entry.created_at)}</p>
                    {entry.admin_note ? (
                      <p className="mt-1 text-xs leading-5 text-muted">“{entry.admin_note}”</p>
                    ) : null}
                  </div>
                  <StatusPill
                    tone={autodmStatusMeta(entry.status).tone}
                    label={autodmStatusMeta(entry.status).label}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card padding="lg">
        <div className="space-y-4">
          <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Audit trail</h2>
          {audit.isError ? (
            <ErrorState
              title="We couldn’t load the audit trail"
              description="Please try again."
              isRetrying={audit.isFetching}
              onRetry={() => void audit.refetch()}
              className="py-8"
            />
          ) : audit.isLoading ? (
            <ListSkeleton rows={2} />
          ) : !audit.data || audit.data.length === 0 ? (
            <p className="text-sm leading-5 text-muted">
              Nothing recorded yet. Every approval and rejection is written here with the admin who made it.
            </p>
          ) : (
            <ul className="space-y-2">
              {audit.data.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-secondary px-4 py-3">
                  <p className="text-sm leading-5 text-foreground">
                    {AUDIT_LABELS[row.action] ?? row.action}
                    {row.actor_username ? (
                      <span className="text-muted"> · @{row.actor_username}</span>
                    ) : null}
                  </p>
                  <p className="text-xs leading-4 text-muted">{formatDateTime(row.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <ConfirmDialog
        isOpen={approveOpen}
        onOpenChange={setApproveOpen}
        title="Approve AutoDM access?"
        description={
          <div className="space-y-2">
            <p>
              <span className="font-medium text-foreground">@{request.instagram_handle}</span> gets the AutoDM
              link on their AutoDM page immediately. Approval is terminal — they cannot request again.
            </p>
            <p>This decision is recorded against your admin account.</p>
          </div>
        }
        confirmLabel="Approve access"
        confirmType={{ label: `Type ${confirmValue} to confirm`, value: confirmValue }}
        tone="default"
        isPending={busy}
        onConfirm={runApprove}
      />

      <ConfirmDialog
        isOpen={rejectOpen}
        onOpenChange={(open) => {
          setRejectOpen(open)
          if (!open) {
            setRejectNote('')
            setRejectError(null)
          }
        }}
        title="Reject this request?"
        description={
          <div className="space-y-4">
            <p>
              The creator reads your reason on their AutoDM page and can submit a fresh request. Their
              existing history stays on record.
            </p>
            <TextareaField
              id="autodm-reject-note"
              label="Reason shown to the creator"
              value={rejectNote}
              onChange={(value) => {
                setRejectNote(value)
                if (rejectError) setRejectError(null)
              }}
              error={rejectError}
              required
              placeholder={`e.g. We couldn’t verify this account is yours — connect it in PayPage settings and try again.`}
              maxLength={1000}
              rows={4}
              description={`At least ${AUTODM_REJECTION_NOTE_MIN} characters, so the creator knows what to fix.`}
            />
          </div>
        }
        confirmLabel="Reject request"
        confirmType={{ label: `Type ${confirmValue} to confirm`, value: confirmValue }}
        tone="danger"
        isPending={busy}
        onConfirm={runReject}
      />
    </div>
  )
}