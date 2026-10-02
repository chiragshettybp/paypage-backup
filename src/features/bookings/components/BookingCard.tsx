import { Button, toast } from '@heroui/react'
import { CalendarClock, Check, User } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { StatusPill } from '../../../components/ui/StatusPill'
import { InlineLoader } from '../../../components/ui/LoadingState'
import { formatDateTime, formatTime } from '../../../lib/format'
import { formatPaidAmount, formatPricingMode, toPricingConfig } from '../../../lib/pricing'
import { bookingStatusMeta } from '../../finance/lib/status'
import { useCompleteBooking } from '../hooks/useBookings'
import type { EnrichedBooking } from '../../../lib/types'
import type { OrderRole } from '../../../lib/api'

interface BookingCardProps {
  booking: EnrichedBooking
  role: OrderRole
}

export function BookingCard({ booking, role }: BookingCardProps) {
  const complete = useCompleteBooking()
  const status = bookingStatusMeta(booking.status)

  const counterparty =
    role === 'seller'
      ? booking.buyer_username
        ? `@${booking.buyer_username}`
        : booking.buyer_name || booking.buyer_email
      : booking.seller_username
        ? `@${booking.seller_username}`
        : 'Creator'

  const startTime = booking.slot_start_time ? new Date(booking.slot_start_time) : null
  const canComplete = role === 'seller' && booking.status === 'confirmed'
  const hasStarted = startTime ? startTime.getTime() <= Date.now() : true
  const isCompleting = complete.isPending && complete.variables === booking.id

  return (
    <li className="px-4 py-4 transition-colors hover:bg-surface-secondary/50">
      <article
        className="flex flex-col gap-3"
        aria-label={`Booking for ${booking.session_title ?? 'a session'}`}
      >
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-muted">
            <CalendarClock className="size-5" aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
                {booking.session_title ?? 'Session'}
              </h3>
              <StatusPill tone={status.tone} label={status.label} />
            </div>
            <p className="mt-0.5 flex items-center gap-1 text-xs leading-4 text-muted">
              <User className="size-3.5" aria-hidden="true" />
              {role === 'seller' ? 'Client' : 'Creator'}: {counterparty}
            </p>
            {startTime ? (
              <p className="text-xs leading-4 text-muted">
                {formatDateTime(booking.slot_start_time)}
                {booking.slot_end_time ? ` – ${formatTime(booking.slot_end_time)}` : ''}
                {booking.duration_minutes ? ` · ${booking.duration_minutes} min` : ''}
              </p>
            ) : (
              <p className="text-xs leading-4 text-muted">Schedule to be confirmed</p>
            )}
          </div>

          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <span className="text-sm font-semibold text-foreground">
              {formatPaidAmount(booking.gross_amount)}
            </span>
            {booking.pricing_type === 'customer_decides' ? (
              <span className="text-xs text-muted">{formatPricingMode(toPricingConfig(booking))}</span>
            ) : null}
            {role === 'seller' && booking.creator_net_amount != null ? (
              <span className="text-xs text-success">
                +<Amount value={booking.creator_net_amount} />
              </span>
            ) : (
              <span className="text-xs text-muted">{role === 'seller' ? 'Earning' : 'Paid'}</span>
            )}
          </div>
        </div>

        {canComplete ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="md"
              variant="secondary"
              className="min-h-11"
              isDisabled={!hasStarted || isCompleting}
              onPress={() =>
                complete.mutate(booking.id, {
                  onSuccess: () => toast.success('Booking marked as completed.'),
                  onError: (error: unknown) => toast.danger((error as Error).message),
                })
              }
            >
              {isCompleting ? <InlineLoader /> : <Check className="size-4" aria-hidden="true" />}
              Mark completed
            </Button>
            {!hasStarted ? (
              <p className="text-xs text-muted">Available once the session time has started.</p>
            ) : null}
          </div>
        ) : null}
      </article>
    </li>
  )
}
