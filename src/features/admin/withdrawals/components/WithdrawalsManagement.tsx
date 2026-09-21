import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Modal, Tabs } from '@heroui/react'
import { Banknote, CheckCircle2, Clock3, Search } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { FormField } from '../../../../components/ui/FormField'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { StatCard } from '../../../dashboard/components/StatCard'
import { Pagination } from '../../../finance/components/Pagination'
import { withdrawalStatusMeta } from '../../../finance/lib/status'
import { formatDateTime } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import type { AdminWithdrawal } from '../../../../lib/types'
import {
  useAdminWithdrawals,
  useAdminWithdrawalStats,
  useCompleteWithdrawal,
  useReviewWithdrawal,
  type AdminWithdrawalFilter,
} from '../hooks/useAdminWithdrawals'

const FILTERS: { key: AdminWithdrawalFilter; label: string }[] = [
  { key: 'pending', label: 'Pending review' },
  { key: 'approved', label: 'Approved' },
  { key: 'completed', label: 'Completed' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
]

function isFilter(value: string | null): value is AdminWithdrawalFilter {
  return FILTERS.some((filter) => filter.key === value)
}

function CreatorLabel({ row }: { row: AdminWithdrawal }) {
  const name = row.creator_username ? `@${row.creator_username}` : row.creator_email || 'Creator'
  return (
    <span className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground" title={name}>
      {name}
    </span>
  )
}

export function WithdrawalsManagement() {
  const [searchParams, setSearchParams] = useSearchParams()
  const statusParam = searchParams.get('status')
  const status: AdminWithdrawalFilter = isFilter(statusParam) ? statusParam : 'pending'
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)

  const list = useAdminWithdrawals(status, page)
  const stats = useAdminWithdrawalStats()
  const review = useReviewWithdrawal()
  const complete = useCompleteWithdrawal()

  const [selected, setSelected] = useState<AdminWithdrawal | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [referenceId, setReferenceId] = useState('')
  const [referenceError, setReferenceError] = useState<string | null>(null)

  useEffect(() => {
    setRejectReason('')
    setRejectError(null)
    setReferenceId('')
    setReferenceError(null)
  }, [selected?.id])

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const busy = review.isPending || complete.isPending

  function handleApprove() {
    if (!selected || busy) return
    review.mutate(
      { withdrawal_id: selected.id, action: 'approve' },
      { onSuccess: () => setSelected(null) },
    )
  }

  function handleReject() {
    if (!selected || busy) return
    const reason = rejectReason.trim()
    if (!reason) {
      setRejectError('Please enter a reason — the creator will see it.')
      return
    }
    review.mutate(
      { withdrawal_id: selected.id, action: 'reject', reason },
      { onSuccess: () => setSelected(null) },
    )
  }

  function handleComplete() {
    if (!selected || busy) return
    const reference = referenceId.trim()
    if (reference.length < 4 || reference.length > 64) {
      setReferenceError('Enter the transaction / UTR reference (4–64 characters).')
      return
    }
    complete.mutate(
      { withdrawal_id: selected.id, reference_id: reference },
      { onSuccess: () => setSelected(null) },
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawals"
        description="Review creator requests, send the money manually outside PayPage, then record completion with the transaction reference."
      />

      {stats.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2" aria-live="polite">
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
      ) : stats.isError || !stats.data ? (
        <ErrorState
          title="We couldn’t load withdrawal stats"
          description="Something went wrong while fetching the queue summary. Please try again."
          isRetrying={stats.isFetching}
          onRetry={() => void stats.refetch()}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            icon={Clock3}
            label="Pending review"
            value={stats.data.pendingCount}
            hint={<Amount value={stats.data.pendingAmount} />}
          />
          <StatCard
            icon={CheckCircle2}
            label="Approved — awaiting payout"
            value={stats.data.approvedCount}
            hint={<Amount value={stats.data.approvedAmount} />}
          />
        </div>
      )}

      <Tabs selectedKey={status} onSelectionChange={(key) => updateParams({ status: String(key), page: null })}>
        <Tabs.ListContainer className="overflow-x-auto">
          <Tabs.List aria-label="Filter withdrawals by status">
            {FILTERS.map((filter) => (
              <Tabs.Tab key={filter.key} id={filter.key}>
                {filter.label}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>

      {list.isLoading ? (
        <ListSkeleton rows={4} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load withdrawals"
          description="Something went wrong while fetching withdrawal requests. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={status === 'all' ? Banknote : Search}
          title={status === 'all' ? 'No withdrawal requests yet' : `No ${status} withdrawals`}
          description={
            status === 'all'
              ? 'Creator withdrawal requests will appear here for review.'
              : 'Try a different status filter.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'request' : 'requests'}
          </p>
          <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
            {rows.map((row) => {
              const meta = withdrawalStatusMeta(row.status)
              return (
                <li key={row.id} className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-surface-secondary/50">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-muted">
                    <Banknote className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CreatorLabel row={row} />
                      <StatusPill tone={meta.tone} label={meta.label} />
                    </div>
                    <p className="mt-0.5 text-xs leading-4 text-muted">
                      Requested {formatDateTime(row.created_at)}
                      {row.reference_id ? ` · UTR Number: ${row.reference_id}` : null}
                    </p>
                    {row.status === 'rejected' && row.failure_reason ? (
                      <p className="mt-0.5 line-clamp-1 text-xs leading-4 text-danger">{row.failure_reason}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Amount value={row.amount} className="text-sm font-semibold leading-5" />
                    <Button size="md" variant="secondary" className="min-h-11" onPress={() => setSelected(row)}>
                      {row.status === 'pending' ? 'Review' : row.status === 'approved' ? 'Complete' : 'Details'}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next: number) => updateParams({ page: String(next) })}
            itemLabel="requests"
          />
        </>
      )}

      <WithdrawalDetailDialog
        row={selected}
        onClose={() => setSelected(null)}
        busy={busy}
        rejectReason={rejectReason}
        rejectError={rejectError}
        onRejectReasonChange={(value) => {
          setRejectReason(value)
          if (rejectError) setRejectError(null)
        }}
        referenceId={referenceId}
        referenceError={referenceError}
        onReferenceChange={(value) => {
          setReferenceId(value)
          if (referenceError) setReferenceError(null)
        }}
        onApprove={handleApprove}
        onReject={handleReject}
        onComplete={handleComplete}
      />
    </div>
  )
}

interface DetailDialogProps {
  row: AdminWithdrawal | null
  onClose: () => void
  busy: boolean
  rejectReason: string
  rejectError: string | null
  onRejectReasonChange: (value: string) => void
  referenceId: string
  referenceError: string | null
  onReferenceChange: (value: string) => void
  onApprove: () => void
  onReject: () => void
  onComplete: () => void
}

function WithdrawalDetailDialog({
  row,
  onClose,
  busy,
  rejectReason,
  rejectError,
  onRejectReasonChange,
  referenceId,
  referenceError,
  onReferenceChange,
  onApprove,
  onReject,
  onComplete,
}: DetailDialogProps) {
  const meta = row ? withdrawalStatusMeta(row.status) : null

  return (
    <Modal isOpen={row !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <Modal.Backdrop isDismissable={!busy}>
        <Modal.Container placement="center" size="md">
          <Modal.Dialog aria-label={row ? `Withdrawal request from ${row.creator_username ?? row.creator_email}` : 'Withdrawal details'}>
            <Modal.Header>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Withdrawal request
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" />
            </Modal.Header>
            {row && meta ? (
              <>
                <Modal.Body className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold leading-5 text-foreground">
                        {row.creator_username ? `@${row.creator_username}` : row.creator_email || 'Creator'}
                      </p>
                      {row.creator_email ? (
                        <p className="truncate text-xs leading-4 text-muted">{row.creator_email}</p>
                      ) : null}
                    </div>
                    <StatusPill tone={meta.tone} label={meta.label} />
                  </div>

                  <dl className="space-y-2 rounded-xl border border-border bg-surface-secondary p-4 text-sm leading-5">
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted">Amount</dt>
                      <dd className="font-semibold text-foreground">
                        <Amount value={row.amount} />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted">Requested</dt>
                      <dd className="text-foreground">{formatDateTime(row.created_at)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted">Account holder</dt>
                      <dd className="text-foreground">{row.account_holder_name || '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted">Account number</dt>
                      <dd className="font-medium tabular-nums text-foreground">{row.account_number || '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted">IFSC</dt>
                      <dd className="font-medium tabular-nums text-foreground">{row.ifsc_code || '—'}</dd>
                    </div>
                    {row.reference_id ? (
                      <div className="flex items-center justify-between gap-4">
                        <dt className="text-muted">UTR Number</dt>
                        <dd className="font-medium tabular-nums text-foreground">{row.reference_id}</dd>
                      </div>
                    ) : null}
                    {row.failure_reason ? (
                      <div className="flex flex-col gap-1 border-t border-separator pt-2">
                        <dt className="text-muted">Reason</dt>
                        <dd className="text-foreground">{row.failure_reason}</dd>
                      </div>
                    ) : null}
                    {row.reviewed_at ? (
                      <div className="flex items-center justify-between gap-4">
                        <dt className="text-muted">Reviewed</dt>
                        <dd className="text-foreground">{formatDateTime(row.reviewed_at)}</dd>
                      </div>
                    ) : null}
                  </dl>

                  {row.status === 'pending' ? (
                    <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
                      <p className="text-xs leading-4 text-muted">
                        Approve only after verifying the request. To reject, enter the reason the creator will see.
                      </p>
                      <TextareaField
                        id="withdrawal-reject-reason"
                        label="Rejection reason"
                        value={rejectReason}
                        onChange={onRejectReasonChange}
                        error={rejectError}
                        placeholder="e.g. Bank details could not be verified — please update them in Settings."
                        rows={3}
                        maxLength={500}
                        isDisabled={busy}
                      />
                    </div>
                  ) : null}

                  {row.status === 'approved' ? (
                    <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
                      <p className="text-xs leading-4 text-muted">
                        Send the money manually outside PayPage, then enter the transaction / UTR reference to complete.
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
                        isDisabled={busy}
                      />
                    </div>
                  ) : null}
                </Modal.Body>
                <Modal.Footer>
                  <Button variant="tertiary" className="min-h-11" isDisabled={busy} onPress={onClose}>
                    Close
                  </Button>
                  {row.status === 'pending' ? (
                    <>
                      <Button variant="danger" className="min-h-11" isPending={busy} onPress={onReject}>
                        Reject
                      </Button>
                      <Button variant="primary" className="min-h-11" isPending={busy} onPress={onApprove}>
                        Approve
                      </Button>
                    </>
                  ) : null}
                  {row.status === 'approved' ? (
                    <Button variant="primary" className="min-h-11" isPending={busy} onPress={onComplete}>
                      Mark completed
                    </Button>
                  ) : null}
                </Modal.Footer>
              </>
            ) : null}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}
