import { useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  Banknote,
  Clock3,
  Eye,
  EyeOff,
  Landmark,
  RefreshCw,
  TriangleAlert,
  Users,
} from 'lucide-react'
import { Button, Modal } from '@heroui/react'
import { cn } from '../../../../lib/utils'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { FormField } from '../../../../components/ui/FormField'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatCard } from '../../../dashboard/components/StatCard'
import { formatDateTime } from '../../../../lib/format'
import { ledgerTypeMeta, withdrawalStatusMeta } from '../../../finance/lib/status'
import {
  useAdminCompleteWithdrawal,
  useAdminReviewWithdrawal,
  useAdminWithdrawal,
} from '../hooks/useAdminWithdrawals'
import type { AdminWithdrawalAuditRow } from '../../lib/types'

const AUDIT_LABELS: Record<string, string> = {
  'admin.withdrawal.approve': 'Approved payout',
  'admin.withdrawal.reject': 'Rejected request',
  'admin.withdrawal.complete': 'Completed payout',
}

function auditLabel(action: string): string {
  return AUDIT_LABELS[action] ?? action
}

function maskBankNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, '')
  if (digits.length <= 4) return digits
  return `•••• ${digits.slice(-4)}`
}

export function WithdrawalDetailPage() {
  const params = useParams<{ id: string }>()
  const withdrawalId = params.id ?? ''

  const query = useAdminWithdrawal(withdrawalId)
  const review = useAdminReviewWithdrawal()
  const complete = useAdminCompleteWithdrawal()

  const [approveOpen, setApproveOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [completeOpen, setCompleteOpen] = useState(false)
  const [referenceId, setReferenceId] = useState('')
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [revealAccount, setRevealAccount] = useState(false)

  const confirmValue = useMemo(() => {
    if (!query.data) return ''
    return String(Math.round(query.data.withdrawal.amount))
  }, [query.data])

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

  if (query.isError || !query.data) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn’t load this withdrawal"
          description="It may no longer exist, or something went wrong while fetching the record. Please go back and try again."
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
          action={
            <Button variant="secondary" size="md" className="min-h-11" onPress={() => void query.refetch()}>
              Reload
            </Button>
          }
        />
      </div>
    )
  }

  const detail = query.data
  const withdrawal = detail.withdrawal
  const creator = detail.creator
  const statusMeta = withdrawalStatusMeta(withdrawal.status)
  const summary = detail.ledger_summary
  const creatorLabel = creator.name ?? (creator.username ? `@${creator.username}` : creator.email ?? 'Creator')

  const busy = review.isPending || complete.isPending

  function runApprove() {
    review.run({ withdrawal_id: withdrawal.id, action: 'approve' })
    setApproveOpen(false)
  }

  function runReject() {
    const reason = rejectReason.trim()
    if (!reason) {
      setRejectError('Enter a reason — the creator will see it.')
      return
    }
    review.run({ withdrawal_id: withdrawal.id, action: 'reject', reason })
    setRejectOpen(false)
    setRejectReason('')
    setRejectError(null)
  }

  function runComplete() {
    const reference = referenceId.trim()
    if (reference.length < 8 || reference.length > 64) {
      setReferenceError('Enter the transaction / UTR reference (8–64 characters).')
      return
    }
    complete.run({ withdrawal_id: withdrawal.id, reference_id: reference })
    setCompleteOpen(false)
    setReferenceId('')
    setReferenceError(null)
  }

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <PageHeader
        title={`Withdrawal ${withdrawal.id.slice(0, 8)}`}
        description={`${creatorLabel} · manual bank payout`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={statusMeta.tone} label={statusMeta.label} />
            <Link
              to={`/admin/creators/${creator.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium leading-4 text-foreground transition-colors hover:bg-surface-secondary"
            >
              <Users className="size-3.5 text-muted" aria-hidden="true" />
              View creator
            </Link>
          </div>
        }
      />
      <PageMetaBar
        sources={[
          { label: 'Amounts are stored snapshots & append-only ledger rows', kind: 'authoritative' },
          { label: 'Rejection restores the reserved amount via a ledger reversal', kind: 'authoritative' },
          { label: 'Every admin review/completion is audit-trailed', kind: 'authoritative' },
        ]}
      />

      <div
        className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-xs leading-4 text-muted"
        role="status"
      >
        <RefreshCwIcon spinning={query.isFetching} />
        This money screen updates every 15 seconds.
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Refresh now
        </button>
      </div>

      {withdrawal.status === 'rejected' && withdrawal.failure_reason ? (
        <div className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold leading-5 text-foreground">This request was rejected</p>
            <p className="mt-0.5 text-xs leading-4 text-muted">{withdrawal.failure_reason}</p>
          </div>
        </div>
      ) : null}

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Banknote}
          label="Payout amount"
          value={<Amount value={withdrawal.amount} />}
          hint="Requested, reserved, to be paid out"
          source={{ label: 'Withdrawal snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={Activity}
          label="Ledger impact"
          value={
            <Amount value={summary.net} signed tone={summary.net < 0 ? 'negative' : 'default'} />
          }
          hint={`${summary.debit} debited · +${summary.reversal} reversed`}
          source={{ label: 'Append-only ledger sum', kind: 'authoritative' }}
        />
        <StatCard
          icon={Landmark}
          label="Available balance"
          value={<Amount value={creator.balance} />}
          hint="Creator’s available balance"
          source={{ label: 'Live balance', kind: 'authoritative' }}
        />
        <StatCard
          icon={Clock3}
          label="Reserved (in-flight)"
          value={creator.pending_debits}
          hint="Approved but not yet completed"
          source={{ label: 'Live ledger', kind: 'authoritative' }}
        />
      </StatGrid>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Banknote className="size-4 text-muted" aria-hidden="true" />
              Operations
            </h2>
            <p className="mt-1 text-xs leading-4 text-muted">
              PIN-protected changes, written in the same transaction as the audit record. Legal transitions only —
              anything else is locked below.
            </p>
          </div>
        </div>
        <ul className="mt-4 divide-y divide-separator">
          {withdrawal.status === 'pending' ? (
            <>
              <OpsRow
                title="Approve payout"
                description="Reserves the amount against the creator’s balance so it can be paid out. Sending money happens manually outside PayPage — approve only after verifying the request."
                buttonLabel="Approve"
                buttonTone="primary"
                isPending={busy}
                onPress={() => setApproveOpen(true)}
              />
              <OpsRow
                title="Reject request"
                description="Restores the reserved amount to the creator’s balance with a ledger reversal. Enter the reason the creator will see."
                buttonLabel="Reject"
                buttonTone="danger"
                isPending={busy}
                onPress={() => setRejectOpen(true)}
              />
            </>
          ) : null}
          {withdrawal.status === 'approved' ? (
            <OpsRow
              title="Mark completed"
              description="Record the payout as sent with the bank transaction / UTR reference (8–64 characters). The reservation stays in the ledger — this only finalizes the record."
              buttonLabel="Mark completed"
              buttonTone="primary"
              isPending={busy}
              onPress={() => setCompleteOpen(true)}
            />
          ) : null}
          {withdrawal.status !== 'pending' && withdrawal.status !== 'approved' ? (
            <li className="flex items-center gap-2 py-3 first:pt-1 last:pb-1 text-sm leading-5 text-muted">
              <BadgeCheck className="size-4" aria-hidden="true" />
              This request is {withdrawal.status} and can’t be changed from here.
            </li>
          ) : null}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Landmark className="size-4 text-muted" aria-hidden="true" />
              Request details
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow
                label="Amount"
                value={<Amount value={withdrawal.amount} className="font-semibold" />}
              />
              <InfoRow label="Requested" value={formatDateTime(withdrawal.created_at)} />
              <InfoRow label="Account holder" value={withdrawal.account_holder_name ?? '—'} />
              <InfoRow
                label="Account number"
                value={
                  <span className="inline-flex items-center gap-2">
                    <span className="font-medium tabular-nums">
                      {revealAccount ? withdrawal.account_number : maskBankNumber(withdrawal.account_number ?? '')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRevealAccount((value) => !value)}
                      className="rounded-md p-1 text-muted transition-colors hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      aria-label={revealAccount ? 'Hide account number' : 'Reveal account number'}
                    >
                      {revealAccount ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  </span>
                }
              />
              <InfoRow label="IFSC" value={withdrawal.ifsc_code ?? '—'} />
              {withdrawal.reference_id ? (
                <InfoRow label="UTR Number" value={<span className="tabular-nums">{withdrawal.reference_id}</span>} />
              ) : (
                <InfoRow label="UTR Number" value="Not recorded yet" />
              )}
              {withdrawal.reviewed_by ? <InfoRow label="Reviewed by" value={withdrawal.reviewed_by} /> : null}
              {withdrawal.reviewed_at ? (
                <InfoRow label="Reviewed" value={formatDateTime(withdrawal.reviewed_at)} />
              ) : null}
              {withdrawal.completed_at ? (
                <InfoRow label="Completed" value={formatDateTime(withdrawal.completed_at)} />
              ) : null}
              <InfoRow label="Updated" value={formatDateTime(withdrawal.updated_at)} />
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Activity className="size-4 text-muted" aria-hidden="true" />
              Ledger impact
            </h2>
            <dl className="mt-3 space-y-2.5 rounded-xl border border-border bg-surface-secondary/40 p-4 text-sm leading-5">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Reservation debit</dt>
                <dd className="font-semibold text-danger tabular-nums">
                  <Amount value={summary.debit} signed />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Reversal (on rejection)</dt>
                <dd className="font-semibold tabular-nums">
                  <Amount value={summary.reversal} signed tone="positive" />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-separator pt-2">
                <dt className="text-muted">Net balance impact</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  <Amount value={summary.net} signed tone={summary.net < 0 ? 'negative' : 'positive'} />
                </dd>
              </div>
            </dl>
            {detail.ledger_entries.length === 0 ? (
              <p className="mt-4 text-xs leading-4 text-muted">
                No ledger movement yet — approving the request creates the reservation debit.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-separator">
                {detail.ledger_entries.map((entry) => {
                  const meta = ledgerTypeMeta(entry.type)
                  return (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium leading-5 text-foreground">{meta.label}</p>
                        <p className="text-[11px] leading-3 text-muted tabular-nums">{entry.id.slice(0, 8)}</p>
                      </div>
                      <div className="text-right">
                        <Amount value={entry.amount} signed tone={entry.amount < 0 ? 'negative' : 'positive'} />
                        <p className="text-[11px] leading-3 text-muted tabular-nums">
                          {entry.balance_before} → {entry.balance_after} · {formatDateTime(entry.created_at)}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Users className="size-4 text-muted" aria-hidden="true" />
              Creator
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow
                label="Name"
                value={
                  <Link
                    to={`/admin/creators/${creator.id}`}
                    className="text-foreground underline-offset-2 hover:underline"
                  >
                    {creatorLabel}
                  </Link>
                }
              />
              <InfoRow label="Username" value={creator.username ? `@${creator.username}` : '—'} />
              <InfoRow label="Email" value={creator.email ?? '—'} />
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Clock3 className="size-4 text-muted" aria-hidden="true" />
              Audit trail
            </h2>
            {detail.audit.length === 0 ? (
              <p className="mt-3 text-xs leading-4 text-muted">
                No admin actions recorded — this request is still pending review.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-separator">
                {detail.audit.map((entry) => (
                  <AuditRow key={entry.id} entry={entry} />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        isOpen={approveOpen}
        onOpenChange={setApproveOpen}
        title="Approve this payout?"
        description="Approve only after verifying the request. The amount is reserved against the creator’s balance so it can be sent manually outside PayPage. Safe to retry — replays report unchanged."
        confirmLabel="Approve payout"
        confirmType={{ label: `Type ${confirmValue} to confirm`, value: confirmValue }}
        tone="default"
        isPending={busy}
        onConfirm={runApprove}
      />

      <ConfirmDialog
        isOpen={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject this request?"
        description={
          <div className="space-y-4">
            <p>
              The reserved amount is restored to the creator’s balance with one append-only ledger reversal. The reason
              below is recorded with the audit trail and shown to the creator.
            </p>
            <TextareaField
              id="withdrawal-reject-reason"
              label="Rejection reason"
              value={rejectReason}
              onChange={(value) => {
                setRejectReason(value)
                if (rejectError) setRejectError(null)
              }}
              error={rejectError}
              required
              placeholder="e.g. Bank details could not be verified — please update them in Settings."
              maxLength={500}
              rows={3}
            />
          </div>
        }
        confirmLabel="Reject request"
        confirmType={{ label: `Type ${confirmValue} to confirm`, value: confirmValue }}
        tone="danger"
        isPending={busy}
        onConfirm={runReject}
      />

      <CompleteWithdrawalModal
        isOpen={completeOpen}
        isPending={busy}
        referenceId={referenceId}
        referenceError={referenceError}
        onReferenceChange={(value) => {
          setReferenceId(value)
          if (referenceError) setReferenceError(null)
        }}
        onClose={() => {
          setCompleteOpen(false)
          setReferenceId('')
          setReferenceError(null)
        }}
        onConfirm={runComplete}
      />
    </div>
  )
}

function RefreshCwIcon({ spinning }: { spinning: boolean }) {
  return (
    <RefreshCw
      className={cn('size-3.5', spinning && 'animate-spin')}
      aria-hidden="true"
    />
  )
}

function OpsRow({
  title,
  description,
  buttonLabel,
  buttonTone,
  isPending,
  onPress,
}: {
  title: string
  description: ReactNode
  buttonLabel: string
  buttonTone: 'primary' | 'secondary' | 'danger'
  isPending: boolean
  onPress: () => void
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1">
      <div className="min-w-0">
        <p className="text-sm font-medium leading-5 text-foreground">{title}</p>
        <p className="mt-0.5 text-xs leading-4 text-muted">{description}</p>
      </div>
      <Button
        variant={buttonTone}
        size="md"
        className="min-h-11"
        isDisabled={isPending}
        isPending={isPending}
        onPress={onPress}
      >
        {buttonLabel}
      </Button>
    </li>
  )
}

function CompleteWithdrawalModal({
  isOpen,
  isPending,
  referenceId,
  referenceError,
  onReferenceChange,
  onClose,
  onConfirm,
}: {
  isOpen: boolean
  isPending: boolean
  referenceId: string
  referenceError: string | null
  onReferenceChange: (value: string) => void
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop isDismissable={!isPending}>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog aria-label="Mark withdrawal completed">
            <Modal.Header>
              <Modal.Icon className="bg-success-soft text-success">
                <BadgeCheck className="size-5" aria-hidden="true" />
              </Modal.Icon>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Mark this payout as completed?
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={isPending} />
            </Modal.Header>
            <Modal.Body className="space-y-3">
              <p className="text-sm leading-5 text-muted">
                The money was sent manually outside PayPage. Record the bank transaction / UTR reference (8–64
                characters) to finalize the record — the reservation stays in the creator’s ledger.
              </p>
              <FormField
                id="withdrawal-reference"
                label="Transaction reference"
                value={referenceId}
                onChange={onReferenceChange}
                error={referenceError}
                placeholder="e.g. UTR / NEFT / IMPS reference"
                maxLength={64}
                required
                isDisabled={isPending}
              />
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={isPending} onPress={onClose}>
                Keep pending
              </Button>
              <Button
                variant="primary"
                className="min-h-11"
                isDisabled={isPending}
                isPending={isPending}
                onPress={onConfirm}
              >
                Mark completed
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

function AuditRow({ entry }: { entry: AdminWithdrawalAuditRow }) {
  const actor = entry.actor_name ?? (entry.actor_username ? `@${entry.actor_username}` : 'Admin')
  const detailText =
    typeof entry.details.reason === 'string'
      ? entry.details.reason
      : typeof entry.details.reference_id === 'string'
        ? `UTR ${entry.details.reference_id}`
        : null
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm font-medium leading-5 text-foreground">{auditLabel(entry.action)}</p>
        <p className="truncate text-[11px] leading-3 text-muted">
          {actor}
          {detailText ? ` · ${detailText}` : ''}
        </p>
      </div>
      <span className="text-xs leading-4 text-muted">{formatDateTime(entry.created_at)}</span>
    </li>
  )
}

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=withdrawals"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to withdrawals
    </Link>
  )
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-foreground">{value ?? '—'}</dd>
    </div>
  )
}