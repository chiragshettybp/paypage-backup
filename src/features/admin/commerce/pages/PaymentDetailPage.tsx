import { useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  Gavel,
  Landmark,
  Receipt,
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
import { TextareaField } from '../../../../components/ui/TextareaField'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatCard } from '../../../dashboard/components/StatCard'
import { formatDateTime } from '../../../../lib/format'
import {
  paymentStatusMeta,
} from '../lib/commerceMeta'
import {
  paymentActions,
  paymentReferenceTypeMeta,
  paymentSurfaceMeta,
  refundPreview,
} from '../lib/paymentsMeta'
import {
  useAdminCapturePayment,
  useAdminFailPayment,
  useAdminPayment,
  useAdminRefundPayment,
} from '../hooks/useAdminPayments'
import { TraceChain } from '../components/TraceChain'
import type { AdminTracePayment } from '../../lib/types'

const EVENT_LABELS: Record<string, string> = {
  'order.paid': 'Order paid',
  'payment.authorized': 'Payment authorized',
  'payment.captured': 'Payment captured',
  'payment.failed': 'Payment failed',
  'refund.created': 'Refund created',
  'refund.processed': 'Refund processed',
  'payout.processed': 'Payout processed',
}

function eventLabel(type: string): string {
  return EVENT_LABELS[type] ?? type
}

export function PaymentDetailPage() {
  const params = useParams<{ id: string }>()
  const paymentId = params.id ?? ''

  const query = useAdminPayment(paymentId)
  const capturePayment = useAdminCapturePayment()
  const failPayment = useAdminFailPayment()
  const refundPayment = useAdminRefundPayment()

  const [captureOpen, setCaptureOpen] = useState(false)
  const [failOpen, setFailOpen] = useState(false)
  const [failReason, setFailReason] = useState('')
  const [failError, setFailError] = useState<string | null>(null)
  const [refundOpen, setRefundOpen] = useState(false)
  const [refundReason, setRefundReason] = useState('')
  const [refundError, setRefundError] = useState<string | null>(null)

  const captureCopy = useMemo(
    () => ({
      title: 'Capture this payment?',
      description:
        'The gateway amount is authorized. Capturing finalizes it in a single atomic step: the order is paid (or the booking confirmed with its slot locked), the buyer gains access, and the exact net credit is written to the creator ledger. Safe to retry — replays return unchanged.',
      confirmLabel: 'Capture payment',
    }),
    [],
  )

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
          title="We couldn’t load this payment"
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
  const payment = detail.payment
  const reference = detail.reference
  const statusMeta = paymentStatusMeta(payment.status)
  const typeMeta = paymentReferenceTypeMeta(payment.reference_type)
  const surfaceMeta = paymentSurfaceMeta(detail)
  const actions = paymentActions(payment.status)
  const preview = refundPreview(payment, reference, detail.flags)
  const platformTake = (reference?.commission_amount ?? 0) + (reference?.transaction_fee_amount ?? 0)
  const sellerLabel = detail.seller.name || detail.seller.username || 'Unknown creator'

  const busy =
    capturePayment.isPending || failPayment.isPending || refundPayment.isPending

  const referenceHref =
    payment.reference_type === 'order' ? `/admin/orders/${payment.reference_id}` : `/admin/bookings/${payment.reference_id}`

  function runCapture() {
    capturePayment.run({ payment_id: payment.id })
    setCaptureOpen(false)
  }

  function runFail() {
    failPayment.run({ payment_id: payment.id, reason: failReason.trim() || null })
    setFailOpen(false)
    setFailReason('')
    setFailError(null)
  }

  function runRefund() {
    const reason = refundReason.trim()
    if (reason.length < 10) {
      setRefundError('Enter a reason of at least 10 characters — it is recorded with the audit trail.')
      return
    }
    refundPayment.run({ payment_id: payment.id, reason })
    setRefundOpen(false)
    setRefundReason('')
    setRefundError(null)
  }

  const tracePayment: AdminTracePayment = {
    id: payment.id,
    razorpay_order_id: payment.razorpay_order_id,
    razorpay_payment_id: payment.razorpay_payment_id,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    verified_at: payment.verified_at,
    created_at: payment.created_at,
    updated_at: payment.updated_at,
  }

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <PageHeader
        title={`Payment ${payment.id.slice(0, 8)}`}
        description={`${typeMeta.label} purchase · ${sellerLabel}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={statusMeta.tone} label={statusMeta.label} />
            {surfaceMeta ? <StatusPill tone={surfaceMeta.tone} label={surfaceMeta.label} /> : null}
            {reference ? (
              <Link
                to={referenceHref}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium leading-4 text-foreground transition-colors hover:bg-surface-secondary"
              >
                <Receipt className="size-3.5 text-muted" aria-hidden="true" />
                View {payment.reference_type}
              </Link>
            ) : null}
          </div>
        }
      />
      <PageMetaBar
        sources={[
          { label: 'Amounts are stored snapshots & append-only ledger rows', kind: 'authoritative' },
          { label: 'Flags derived from payment + reference state', kind: 'derived' },
        ]}
      />

      <div
        className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-xs leading-4 text-muted"
        role="status"
      >
        <RefreshCw
          className={cn('size-3.5', query.isFetching && 'animate-spin')}
          aria-hidden="true"
        />
        This money screen updates every 15 seconds.
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Refresh now
        </button>
      </div>

      {surfaceMeta && (surfaceMeta.label === 'Refund pending' || surfaceMeta.label === 'Slot unavailable') ? (
        <div className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold leading-5 text-foreground">
              {surfaceMeta.label === 'Slot unavailable'
                ? 'The buyer paid for a slot that is already gone'
                : 'Money is captured against a failed reference'}
            </p>
            <p className="mt-0.5 text-xs leading-4 text-muted">
              {surfaceMeta.label === 'Slot unavailable'
                ? 'This payment should be refunded to the buyer — the exact net credit will be reversed from the creator ledger.'
                : 'This payment should be refunded to the buyer — the exact net credit will be reversed from the creator ledger.'}
            </p>
          </div>
        </div>
      ) : null}

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Receipt}
          label="Gross"
          value={<Amount value={payment.amount} />}
          hint="Payment amount"
          source={{ label: 'Gateway record', kind: 'authoritative' }}
        />
        <StatCard
          icon={Gavel}
          label="Platform take"
          value={<Amount value={platformTake} />}
          hint="Commission + transaction fees frozen at purchase"
          source={{ label: reference ? 'Fee snapshot' : 'Not captured', kind: reference ? 'authoritative' : 'derived' }}
        />
        <StatCard
          icon={BadgeCheck}
          label="Net to creator"
          value={<Amount value={reference?.creator_net_amount ?? 0} />}
          hint={detail.flags.sale_credited ? 'Written to the ledger' : 'Not credited to the ledger'}
          source={{ label: 'Fee snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={Activity}
          label="Verified"
          value={payment.verified_at ? 'Verified' : 'Not verified'}
          hint={payment.verified_at ? formatDateTime(payment.verified_at) : 'Awaiting gateway confirmation'}
          source={{ label: 'Gateway record', kind: 'authoritative' }}
        />
      </StatGrid>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Gavel className="size-4 text-muted" aria-hidden="true" />
              Operations
            </h2>
            <p className="mt-1 text-xs leading-4 text-muted">
              PIN-protected changes, written in the same transaction as the audit record. Legal transitions only —
              anything else is locked below.
            </p>
          </div>
        </div>
        <ul className="mt-4 divide-y divide-separator">
          {actions.capture ? (
            <OpsRow
              title="Capture payment"
              description="Fully captures the authorized amount, pays the order (or confirms the booking and locks its slot), grants buyer access and credits the exact net to the creator ledger."
              buttonLabel="Capture"
              buttonTone="primary"
              isPending={busy}
              onPress={() => setCaptureOpen(true)}
            />
          ) : null}
          {actions.fail ? (
            <OpsRow
              title="Fail payment"
              description="Marks this in-flight payment as failed so the buyer is not charged. Choose this only if the gateway will not or did not capture it."
              buttonLabel="Fail"
              buttonTone="danger"
              isPending={busy}
              onPress={() => setFailOpen(true)}
            />
          ) : null}
          {actions.refund ? (
            <OpsRow
              title="Refund payment"
              description="Returns the full gross to the buyer and reverses the exact net credit with one append-only ledger adjustment. The order is marked refunded (or the booking cancelled and its slot freed)."
              buttonLabel="Refund"
              buttonTone="danger"
              isPending={busy}
              onPress={() => setRefundOpen(true)}
            />
          ) : null}
          {!actions.capture && !actions.fail && !actions.refund ? (
            <li className="flex items-center gap-2 py-3 first:pt-1 last:pb-1 text-sm leading-5 text-muted">
              <BadgeCheck className="size-4" aria-hidden="true" />
              This payment is {payment.status} and can’t be changed from here.
            </li>
          ) : null}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="lg:col-span-3 rounded-xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
            <Landmark className="size-4 text-muted" aria-hidden="true" />
            Money trace
          </h2>
          <div className="mt-4">
            <TraceChain
              source={{
                label: 'Payment',
                title: reference?.item_title ?? '(deleted item)',
                detail: `${payment.reference_type} · ${sellerLabel}`,
                statusLabel: statusMeta.label,
                createdAt: payment.created_at,
              }}
              payments={[tracePayment]}
              ledgerEntries={detail.ledger_entries}
              withdrawals={detail.withdrawals}
              endNode={
                payment.verified_at
                  ? {
                      title: 'Verified',
                      detail: `Gateway confirmed on ${formatDateTime(payment.verified_at)}`,
                    }
                  : null
              }
            />
          </div>
        </section>

        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Users className="size-4 text-muted" aria-hidden="true" />
              Parties
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow
                label="Seller"
                value={
                  <Link
                    to={`/admin/creators/${payment.seller_creator_id}`}
                    className="text-foreground underline-offset-2 hover:underline"
                  >
                    {sellerLabel}
                  </Link>
                }
              />
              <InfoRow label="Buyer" value={reference ? `${reference.buyer_name} · ${reference.buyer_email}` : '—'} />
              <InfoRow label="Reference" value={reference?.item_title ?? '(deleted item)'} />
              <InfoRow label="Created" value={formatDateTime(payment.created_at)} />
              <InfoRow label="Updated" value={formatDateTime(payment.updated_at)} />
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Activity className="size-4 text-muted" aria-hidden="true" />
              Gateway record
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow label="Payment id" value={<span className="tabular-nums">{payment.id}</span>} />
              <InfoRow
                label="Razorpay order"
                value={<span className="tabular-nums">{payment.razorpay_order_id ?? '—'}</span>}
              />
              <InfoRow
                label="Razorpay payment"
                value={<span className="tabular-nums">{payment.razorpay_payment_id ?? '—'}</span>}
              />
              <InfoRow label="Reference status" value={reference?.status ?? '—'} />
              <InfoRow label="Sale credited" value={detail.flags.sale_credited ? 'Yes' : 'No'} />
              <InfoRow
                label="Net credited"
                value={<Amount value={detail.flags.sale_net_amount ?? 0} />}
              />
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Activity className="size-4 text-muted" aria-hidden="true" />
              Webhook event feed
            </h2>
            {detail.events.length === 0 ? (
              <p className="mt-3 text-xs leading-4 text-muted">
                No gateway events matched this payment yet. The webhook records each event exactly once, in time order.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-separator">
                {detail.events.map((event) => (
                  <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium leading-5 text-foreground">{eventLabel(event.event_type)}</p>
                      <p className="truncate text-[11px] leading-3 text-muted tabular-nums">{event.id}</p>
                    </div>
                    <span className="text-xs leading-4 text-muted">{formatDateTime(event.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        isOpen={captureOpen}
        onOpenChange={setCaptureOpen}
        title={captureCopy.title}
        description={captureCopy.description}
        confirmLabel={captureCopy.confirmLabel}
        tone="default"
        isPending={busy}
        onConfirm={runCapture}
      />

      <FailPaymentModal
        isOpen={failOpen}
        isPending={busy}
        reason={failReason}
        error={failError}
        onReasonChange={setFailReason}
        onClose={() => {
          setFailOpen(false)
          setFailReason('')
          setFailError(null)
        }}
        onConfirm={runFail}
      />

      <RefundPaymentModal
        isOpen={refundOpen}
        isPending={busy}
        reason={refundReason}
        error={refundError}
        preview={preview}
        referenceStatus={reference?.status ?? '—'}
        onReasonChange={setRefundReason}
        onClose={() => {
          setRefundOpen(false)
          setRefundReason('')
          setRefundError(null)
        }}
        onConfirm={runRefund}
      />
    </div>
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

function FailPaymentModal({
  isOpen,
  isPending,
  reason,
  error,
  onReasonChange,
  onClose,
  onConfirm,
}: {
  isOpen: boolean
  isPending: boolean
  reason: string
  error: string | null
  onReasonChange: (value: string) => void
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop isDismissable={!isPending}>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog aria-label="Fail payment">
            <Modal.Header>
              <Modal.Icon className="bg-danger-soft text-danger">
                <TriangleAlert className="size-5" aria-hidden="true" />
              </Modal.Icon>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Mark this payment as failed?
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={isPending} />
            </Modal.Header>
            <Modal.Body className="space-y-3">
              <p className="text-sm leading-5 text-muted">
                The buyer will not be charged. Only choose this for an in-flight payment the gateway will not
                capture — the webhook captures automatically otherwise. The optional reason below is recorded with
                the audit trail.
              </p>
              <TextareaField
                id="fail-reason"
                label="Reason (optional)"
                value={reason}
                onChange={onReasonChange}
                error={error}
                placeholder="e.g. buyer abandoned checkout"
                maxLength={280}
                rows={3}
              />
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={isPending} onPress={onClose}>
                Keep payment
              </Button>
              <Button
                variant="danger"
                className="min-h-11"
                isDisabled={isPending}
                isPending={isPending}
                onPress={onConfirm}
              >
                Fail payment
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

function RefundPaymentModal({
  isOpen,
  isPending,
  reason,
  error,
  preview,
  referenceStatus,
  onReasonChange,
  onClose,
  onConfirm,
}: {
  isOpen: boolean
  isPending: boolean
  reason: string
  error: string | null
  preview: ReturnType<typeof refundPreview>
  referenceStatus: string
  onReasonChange: (value: string) => void
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop isDismissable={!isPending}>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog aria-label="Refund payment">
            <Modal.Header>
              <Modal.Icon className="bg-danger-soft text-danger">
                <TriangleAlert className="size-5" aria-hidden="true" />
              </Modal.Icon>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Refund this payment?
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={isPending} />
            </Modal.Header>
            <Modal.Body className="space-y-3">
              <p className="text-sm leading-5 text-muted">
                The buyer receives the full gross from Razorpay, and the creator ledger is reversed by exactly the
                stored net credit — computed from the append-only ledger, never recomputed. The{' '}
                {preview.credited ? 'linked record' : ''} changes {referenceStatus} → {preview.targetStatus}.
              </p>
              <dl className="space-y-2 rounded-xl border border-border bg-surface-secondary/40 p-3 text-sm leading-5">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Buyer refund</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    <Amount value={preview.buyerRefund} />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Ledger reversal</dt>
                  <dd className="font-semibold text-danger tabular-nums">
                    <Amount value={preview.ledgerReversal} />
                  </dd>
                </div>
                <p className="text-xs leading-4 text-muted">{preview.reversalLabel}</p>
              </dl>
              <TextareaField
                id="refund-reason"
                label="Reason"
                value={reason}
                onChange={onReasonChange}
                error={error}
                required
                description="Required — recorded with the audit trail."
                placeholder="e.g. buyer requested cancellation, slot double-booked, refund approved by support"
                maxLength={280}
                rows={3}
              />
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={isPending} onPress={onClose}>
                Keep payment
              </Button>
              <Button
                variant="danger"
                className="min-h-11"
                isDisabled={isPending}
                isPending={isPending}
                onPress={onConfirm}
              >
                Refund payment
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=payments"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to payments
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