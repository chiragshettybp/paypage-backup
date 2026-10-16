import { CalendarDays, Clock, Mail } from 'lucide-react'
import { Skeleton } from '@heroui/react'
import { StatusPill } from '../../../components/ui/StatusPill'
import { formatDateTime } from '../../../lib/format'
import { bookingStatusMeta } from '../../finance/lib/status'
import type { BookingStatus, DeliveryInfo } from '../../../lib/types'

interface BookingConfirmationCardProps {
  delivery: DeliveryInfo | undefined
  isLoading: boolean
}

export function BookingConfirmationCard({ delivery, isLoading }: BookingConfirmationCardProps) {
  if (isLoading || !delivery) {
    return (
      <div className="skeleton-crossfade space-y-3 rounded-xl border border-border bg-surface p-5 shadow-sm">
        <Skeleton className="skeleton-wash h-5 w-44 rounded-lg" />
        <Skeleton className="skeleton-wash h-4 w-64 max-w-full rounded-lg" />
      </div>
    )
  }

  const statusMeta = bookingStatusMeta((delivery.booking_status ?? 'pending') as BookingStatus)

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Your session</h2>
        <StatusPill tone={statusMeta.tone} label={statusMeta.label} />
      </div>

      <div className="space-y-3 text-sm leading-5">
        {delivery.item_title ? (
          <p className="font-medium leading-5 text-foreground">{delivery.item_title}</p>
        ) : null}
        {delivery.booking?.start_time ? (
          <div className="flex items-start gap-3">
            <CalendarDays className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
            <div>
              <p className="text-foreground">{formatDateTime(delivery.booking.start_time)}</p>
              {delivery.duration_minutes ? (
                <p className="mt-0.5 text-xs leading-4 text-muted">{delivery.duration_minutes} minutes</p>
              ) : null}
            </div>
          </div>
        ) : null}
        {delivery.duration_minutes ? (
          <div className="flex items-center gap-3 text-muted">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            <span>{delivery.duration_minutes}-min session</span>
          </div>
        ) : null}
      </div>

      <p className="rounded-xl bg-surface-secondary p-3 text-xs leading-5 text-muted">
        {delivery.buyer_email ? (
          <>
            The creator will email{' '}
            <span className="font-medium text-foreground">{delivery.buyer_email}</span> with meeting
            details.
          </>
        ) : (
          'The creator will email you with meeting details.'
        )}
      </p>

      <p className="inline-flex items-center gap-2 text-xs leading-4 text-muted">
        <Mail className="size-3.5" aria-hidden="true" />
        Sent to your email
      </p>
    </div>
  )
}
