import { useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { safeHref } from '../../../../lib/safeUrl'
import {
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Gavel,
  MapPin,
  Receipt,
  TriangleAlert,
  Video,
  Users,
} from 'lucide-react'
import { Button, Modal } from '@heroui/react'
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
  formatPaidAmount,
  formatPricingMode,
  toPricingConfig,
} from '../../../../lib/pricing'
import { useAdminBooking, useAdminCancelBooking, useAdminCompleteBooking, useAdminConfirmBooking } from '../hooks/useAdminCommerce'
import { bookingStatusMeta, verifyFeeSnapshot } from '../lib/commerceMeta'
import { TraceChain } from '../components/TraceChain'

type LifecycleAction = 'confirm' | 'complete'

export function BookingDetailPage() {
  const params = useParams<{ id: string }>()
  const bookingId = params.id ?? ''

  const query = useAdminBooking(bookingId)
  const confirmBooking = useAdminConfirmBooking()
  const cancelBooking = useAdminCancelBooking()
  const completeBooking = useAdminCompleteBooking()

  const [pendingAction, setPendingAction] = useState<LifecycleAction | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelError, setCancelError] = useState<string | null>(null)

  const busy = confirmBooking.isPending || cancelBooking.isPending || completeBooking.isPending
  const booking = query.data?.booking ?? null

  const confirmCopy = useMemo(() => {
    if (!booking || !pendingAction) return null
    const title = query.data?.session?.title || 'this session'
    if (pendingAction === 'confirm') {
      return {
        title: 'Confirm this booking?',
        description: `“${title}” will be confirmed and its reserved slot locked so it can never be double-booked. No money moves from this action alone.`,
        confirmLabel: 'Confirm booking',
      }
    }
    return {
      title: 'Complete this booking?',
      description: `“${title}” will be marked as completed (the session was delivered).`,
      confirmLabel: 'Complete booking',
    }
  }, [booking, pendingAction, query.data?.session?.title])

  function runPendingAction() {
    if (!booking || !pendingAction) return
    if (pendingAction === 'confirm') confirmBooking.run({ booking_id: booking.id })
    else completeBooking.run({ booking_id: booking.id })
    setPendingAction(null)
  }

  function runCancel() {
    if (!booking) return
    const reason = cancelReason.trim()
    if (!reason) {
      setCancelError('Please enter a reason — it is recorded with this booking and in the audit trail.')
      return
    }
    cancelBooking.run({ booking_id: booking.id, reason })
    setCancelOpen(false)
    setCancelReason('')
    setCancelError(null)
  }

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

  if (query.isError || !query.data || !booking) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn’t load this booking"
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

  const status = bookingStatusMeta(booking.status)
  const fee = verifyFeeSnapshot(booking)
  const platformTake = (booking.commission_amount ?? 0) + (booking.transaction_fee_amount ?? 0)
  const buyerLabel = booking.buyer_name || detail.buyer.email || 'Unknown buyer'
  const cancellable = booking.status === 'pending' || booking.status === 'confirmed'
  const confirmable = booking.status === 'pending'
  const completable = booking.status === 'confirmed'
  const refundRequired = detail.flags.refund_required
  const capturedPayment = detail.payments.find((payment) => payment.status === 'captured')

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <PageHeader
        title={detail.session?.title ?? '(deleted session)'}
        description={`Booking ${booking.id.slice(0, 8)} · purchased by ${buyerLabel}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={status.tone} label={status.label} />
            {detail.flags.slot_unavailable ? <StatusPill tone="red" label="Slot unavailable" /> : null}
            {refundRequired ? <StatusPill tone="red" label="Refund required" /> : null}
            {booking.session_id ? (
              <Link
                to={`/admin/sessions/${booking.session_id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-medium leading-4 text-foreground transition-colors hover:bg-surface-secondary"
              >
                <MapPin className="size-3.5 text-muted" aria-hidden="true" />
                View session
              </Link>
            ) : null}
          </div>
        }
      />
<PageMetaBar
        sources={[
          { label: 'Fees frozen at purchase — verified, not recomputed', kind: 'authoritative' },
          { label: booking.meeting_link ? 'Meeting link shown to admins only' : 'No meeting link on record', kind: 'authoritative' },
          { label: refundRequired ? 'Money captured — must be refunded' : 'No money pending refund', kind: refundRequired ? 'derived' : 'authoritative' },
        ]}
      />

      <section className="rounded-xl border border-border bg-surface p-4 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
          <Receipt className="size-4 text-muted" aria-hidden="true" />
          Pricing at purchase
        </h2>
        <dl className="mt-3 grid gap-2.5 sm:grid-cols-2 text-sm leading-5">
          <InfoRow label="Mode" value={formatPricingMode(toPricingConfig(booking))} />
          <InfoRow
            label={booking.pricing_type === 'fixed' ? 'Fixed price' : 'Minimum price'}
            value={
              booking.pricing_type === 'fixed'
                ? booking.priced_fixed_amount === 0
                  ? 'Free'
                  : formatInr(booking.priced_fixed_amount ?? 0)
                : booking.priced_minimum_amount === 0
                  ? 'Free minimum'
                  : formatInr(booking.priced_minimum_amount ?? 0)
            }
          />
          {booking.pricing_type === 'customer_decides' && booking.priced_suggested_amount !== null && (
            <InfoRow label="Suggested price" value={formatInr(booking.priced_suggested_amount ?? 0)} />
          )}
          {booking.pricing_type === 'customer_decides' && booking.customer_selected_amount !== null && (
            <InfoRow label="Customer paid" value={formatInr(booking.customer_selected_amount ?? 0)} />
          )}
          <InfoRow label="Total" value={formatPaidAmount(booking.gross_amount)} />
        </dl>
      </section>

      {refundRequired && capturedPayment ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4">
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold leading-5 text-foreground">
                A payment is captured — a refund must be issued
              </p>
              <p className="mt-0.5 text-xs leading-4 text-muted">
                This cancellation/reconciliation case doesn’t reverse the ledger itself. Head to the payment record to
                issue the refund — it reverses the exact net credit. Captured payment:{' '}
                <span className="tabular-nums text-foreground">{capturedPayment.id}</span>
              </p>
            </div>
          </div>
          <Link
            to={`/admin/payments/${capturedPayment.id}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-danger/40 bg-surface px-3.5 text-sm font-medium leading-5 text-danger transition-colors hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            aria-label={`Issue the refund for payment ${capturedPayment.id.slice(0, 8)}`}
          >
            Issue refund
          </Link>
        </div>
      ) : null}

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Receipt}
          label="Gross"
          value={<Amount value={booking.gross_amount} />}
          hint="Purchase-time gross"
          source={{ label: 'Fee snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={Gavel}
          label="Platform take"
          value={<Amount value={platformTake} />}
          hint={`${booking.commission_rate ?? 0}% commission · ${booking.transaction_fee_rate ?? 0}% fees`}
          source={{ label: 'Fee snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={BadgeCheck}
          label="Net to creator"
          value={<Amount value={booking.creator_net_amount ?? 0} />}
          hint={fee.consistent ? 'Verified snapshot' : 'Snapshot mismatch'}
          source={{ label: 'Fee snapshot', kind: 'authoritative' }}
        />
        <StatCard
          icon={Video}
          label="Payment"
          value={detail.flags.paid ? 'Captured' : 'Not captured'}
          hint={detail.slot ? `${formatDateTime(detail.slot.start_time) ?? ''}` : 'No slot'}
          source={{ label: detail.flags.paid ? 'Authoritative' : 'Derived', kind: detail.flags.paid ? 'authoritative' : 'derived' }}
        />
      </StatGrid>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Gavel className="size-4 text-muted" aria-hidden="true" />
              Lifecycle
            </h2>
            <p className="mt-1 text-xs leading-4 text-muted">
              PIN-protected and recorded in the audit trail. Money moves only through captured payments — these
              actions change the booking record and slot, never the ledger.
            </p>
          </div>
        </div>
        <ul className="mt-4 divide-y divide-separator">
          {confirmable ? (
            <LifecycleRow
              title="Confirm booking"
              description="Locks the reserved slot so it can never be double-booked. The buyer is expected to attend."
              buttonLabel="Confirm"
              buttonTone="primary"
              isPending={busy}
              onPress={() => setPendingAction('confirm')}
            />
          ) : null}
          {completable ? (
            <LifecycleRow
              title="Complete booking"
              description="Mark the session as delivered and show it completed in the ledger."
              buttonLabel="Complete"
              buttonTone="primary"
              isPending={busy}
              onPress={() => setPendingAction('complete')}
            />
          ) : null}
          {cancellable ? (
            <LifecycleRow
              title="Cancel booking"
              description={
                detail.flags.paid
                  ? 'Cancels the session and frees the slot. Because payment was captured, this flags the record for a refund (issued separately).'
                  : 'Cancels the session, frees the slot and records your reason.'
              }
              buttonLabel="Cancel"
              buttonTone="danger"
              isPending={busy}
              onPress={() => setCancelOpen(true)}
            />
          ) : null}
          {!confirmable && !completable && !cancellable ? (
            <li className="flex items-center gap-2 py-3 first:pt-1 last:pb-1 text-sm leading-5 text-muted">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              This booking is {booking.status} and can’t be changed from here.
            </li>
          ) : null}
          {booking.status === 'cancelled' ? (
            <li className="py-3 first:pt-1 last:pb-1 text-sm leading-5 text-muted">
              Cancelled {booking.cancelled_at ? formatDateTime(booking.cancelled_at) : ''}
              {booking.cancel_reason ? ` · reason: ${booking.cancel_reason}` : ''}
            </li>
          ) : null}
          {booking.completion_notes ? (
            <li className="py-3 first:pt-1 last:pb-1 text-sm leading-5 text-muted">
              Completion note: {booking.completion_notes}
            </li>
          ) : null}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="lg:col-span-3 rounded-xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
            <Receipt className="size-4 text-muted" aria-hidden="true" />
            Money trace
          </h2>
          <div className="mt-4">
            <TraceChain
              source={{
                label: 'Booking',
                title: detail.session?.title ?? '(deleted session)',
                detail: `Snapshot fees · v${booking.fee_config_version} · ${detail.session?.duration_minutes ? `${detail.session.duration_minutes} min` : '1:1 session'}`,
                statusLabel: status.label,
                createdAt: booking.created_at,
              }}
              payments={detail.payments}
              ledgerEntries={detail.ledger_entries}
              withdrawals={detail.withdrawals}
              endNode={
                booking.status === 'cancelled' || booking.status === 'failed'
                  ? null
                  : booking.meeting_link
                    ? {
                        title: 'Meeting',
                        detail: (
                          <a
                            href={safeHref(booking.meeting_link)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-foreground underline-offset-2 hover:underline"
                          >
                            Join link
                          </a>
                        ),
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
                label="Buyer"
                value={
                  <>
                    <p className="text-foreground">{detail.buyer.name || booking.buyer_name}</p>
                    <p className="font-normal text-muted">{booking.buyer_email}</p>
                  </>
                }
              />
              <InfoRow
                label="Seller"
                value={
                  <Link
                    to={`/admin/creators/${booking.seller_creator_id}`}
                    className="text-foreground underline-offset-2 hover:underline"
                  >
                    {detail.seller.name || detail.seller.username || 'Unknown creator'}
                  </Link>
                }
              />
              <InfoRow label="Created" value={formatDateTime(booking.created_at)} />
              <InfoRow label="Updated" value={formatDateTime(booking.updated_at)} />
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <CalendarClock className="size-4 text-muted" aria-hidden="true" />
              Slot & meeting
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow label="Session" value={detail.session?.title ?? '(deleted session)'} />
              <InfoRow
                label="Duration"
                value={detail.session?.duration_minutes ? `${detail.session.duration_minutes} min` : '—'}
              />
              <InfoRow
                label="Slot"
                value={
                  detail.slot?.start_time ? (
                    <>{formatDateTime(detail.slot.start_time)} → {detail.slot.end_time ? formatDateTime(detail.slot.end_time) : ''}</>
                  ) : (
                    'No slot on record'
                  )
                }
              />
              <InfoRow
                label="Slot state"
                value={detail.slot?.status ? <span className="capitalize">{detail.slot.status}</span> : '—'}
              />
              <InfoRow
                label="Meeting link"
                value={
                  booking.meeting_link ? (
                    <a
                      href={safeHref(booking.meeting_link)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-foreground underline-offset-2 hover:underline"
                    >
                      Open link
                    </a>
                  ) : (
                    <span className="font-normal text-muted">—</span>
                  )
                }
              />
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <BadgeCheck className="size-4 text-muted" aria-hidden="true" />
              Fee breakdown
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow label="Gross" value={formatInr(booking.gross_amount)} />
              <InfoRow label={`Commission @ ${booking.commission_rate ?? 0}%`} value={formatInr(booking.commission_amount ?? 0)} />
              <InfoRow label={`Transaction fees @ ${booking.transaction_fee_rate ?? 0}%`} value={formatInr(booking.transaction_fee_amount ?? 0)} />
              <InfoRow label="Net to creator" value={formatInr(booking.creator_net_amount ?? 0)} />
              <InfoRow label="Fee config version" value={String(booking.fee_config_version)} />
            </dl>
          </section>
        </div>
      </div>

      <ConfirmDialog
        isOpen={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null)
        }}
        title={confirmCopy?.title ?? 'Confirm action'}
        description={confirmCopy?.description}
        confirmLabel={confirmCopy?.confirmLabel}
        cancelLabel="Cancel"
        isPending={busy}
        onConfirm={runPendingAction}
      />

      <CancelBookingModal
        isOpen={cancelOpen}
        isPending={busy}
        reason={cancelReason}
        error={cancelError}
        onReasonChange={(value) => {
          setCancelReason(value)
          if (cancelError) setCancelError(null)
        }}
        onClose={() => {
          setCancelOpen(false)
          setCancelReason('')
          setCancelError(null)
        }}
        onConfirm={runCancel}
      />
    </div>
  )
}

function CancelBookingModal({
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
          <Modal.Dialog aria-label="Cancel booking">
            <Modal.Header>
              <Modal.Icon className="bg-danger-soft text-danger">
                <TriangleAlert className="size-5" aria-hidden="true" />
              </Modal.Icon>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Cancel this booking?
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={isPending} />
            </Modal.Header>
            <Modal.Body className="space-y-3">
              <p className="text-sm leading-5 text-muted">
                The buyer is notified by the session becoming cancelled, the slot is freed, and your reason below is
                recorded with the booking and in the audit trail.
              </p>
              <TextareaField
                id="booking-cancel-reason"
                label="Cancellation reason"
                value={reason}
                onChange={onReasonChange}
                placeholder="e.g. buyer requested a refund, seller unavailable"
                error={error ?? undefined}
                required
              />
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={isPending} onPress={onClose}>
                Keep booking
              </Button>
              <Button variant="danger" className="min-h-11" isDisabled={!reason.trim()} isPending={isPending} onPress={onConfirm}>
                Cancel booking
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

function LifecycleRow({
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

function formatInr(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value)
}

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=bookings"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to bookings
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