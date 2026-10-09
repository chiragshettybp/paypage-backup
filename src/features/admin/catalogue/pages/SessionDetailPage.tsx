import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  CalendarX,
  Clock,
  Gavel,
  Star,
  TrendingUp,
} from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatCard } from '../../../dashboard/components/StatCard'
import { formatDateTime, formatInr } from '../../../../lib/format'
import {
  formatPricingLabel,
  formatPricingMode,
  getDisplayPrice,
  toPricingConfig,
} from '../../../../lib/pricing'
import type { AdminSessionDetail } from '../../lib/types'
import { useAdminSession, useModerateSession } from '../hooks/useAdminCatalogue'
import { merchandisingMeta, sessionStatusMeta } from '../lib/catalogueMeta'
import { useAdminPin } from '../../pin/context/AdminPinProvider'

type ModerationAction =
  | 'archive'
  | 'activate'
  | 'restore'
  | 'toggle-featured'
  | 'toggle-bestseller'

function isModerationAction(value: string | null): value is ModerationAction {
  return (
    value === 'archive' ||
    value === 'activate' ||
    value === 'restore' ||
    value === 'toggle-featured' ||
    value === 'toggle-bestseller'
  )
}

const OCCUPANCY: ReadonlyArray<{ key: keyof NonNullable<AdminSessionDetail['occupancy']>; label: string }> = [
  { key: 'available', label: 'Available' },
  { key: 'reserved', label: 'Reserved' },
  { key: 'booked', label: 'Booked' },
  { key: 'cancelled', label: 'Cancelled' },
]

export function SessionDetailPage() {
  const params = useParams<{ id: string }>()
  const sessionId = params.id ?? ''
  const pin = useAdminPin()

  const detail = useAdminSession(sessionId)
  const moderate = useModerateSession()

  const [confirm, setConfirm] = useState<string | null>(null)
  const busy = moderate.isPending

  const session = detail.data?.session ?? null
  const creator = detail.data?.creator ?? null
  const occupancy = detail.data?.occupancy ?? null
  const bookings = detail.data?.bookings ?? null
  const pricingConfig = useMemo(() => toPricingConfig(session ?? {}), [session])

  const confirmCopy = useMemo(() => {
    if (!session || !confirm || !isModerationAction(confirm)) return null
    const title = session.title || 'this session'
    switch (confirm) {
      case 'archive':
        return {
          title: 'Archive this session?',
          description: (
            <>
              “{title}” will stop accepting new bookings and disappear from storefronts immediately.
              Booking history and revenue are preserved. Type the session title to confirm.
            </>
          ),
          confirmLabel: 'Archive session',
          tone: 'danger' as const,
          confirmType: { label: 'Type the session title to confirm', value: title },
        }
      case 'activate':
        return {
          title: 'Activate this session?',
          description: (
            <>“{title}” becomes available for booking on the creator’s storefront.</>
          ),
          confirmLabel: 'Activate session',
          tone: 'default' as const,
        }
      case 'restore':
        return {
          title: 'Restore this session?',
          description: (
            <>“{title}” becomes available for booking on the creator’s storefront again.</>
          ),
          confirmLabel: 'Restore session',
          tone: 'default' as const,
        }
      case 'toggle-featured':
        return {
          title: session.is_featured ? 'Remove “Featured”?' : 'Mark as “Featured”?',
          description: session.is_featured
            ? 'The session will no longer be surfaced as featured on storefronts.'
            : 'The session will be surfaced as featured on storefronts.',
          confirmLabel: session.is_featured ? 'Remove featured' : 'Mark featured',
          tone: 'default' as const,
        }
      case 'toggle-bestseller':
        return {
          title: session.is_bestseller ? 'Remove “Bestseller”?' : 'Mark as “Bestseller”?',
          description: session.is_bestseller
            ? 'The session will no longer be surfaced as a bestseller.'
            : 'The session will be surfaced as a bestseller on storefronts.',
          confirmLabel: session.is_bestseller ? 'Remove bestseller' : 'Mark bestseller',
          tone: 'default' as const,
        }
      default:
        return null
    }
  }, [confirm, session])

  function runConfirm() {
    if (!session || !confirm || !isModerationAction(confirm)) return
    const id = { session_id: session.id }
    switch (confirm) {
      case 'archive':
        moderate.run({ ...id, status: 'archived' })
        break
      case 'activate':
        moderate.run({ ...id, status: 'active' })
        break
      case 'restore':
        moderate.run({ ...id, status: 'active' })
        break
      case 'toggle-featured':
        moderate.run({ ...id, is_featured: !session.is_featured })
        break
      case 'toggle-bestseller':
        moderate.run({ ...id, is_bestseller: !session.is_bestseller })
        break
    }
    setConfirm(null)
  }

  if (detail.isLoading) {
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

  if (detail.isError || !session || !creator) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn’t load this session"
          description="It may no longer exist, or something went wrong while fetching the record. Please go back and try again."
          isRetrying={detail.isFetching}
          onRetry={() => void detail.refetch()}
          action={
            <Button variant="secondary" size="md" className="min-h-11" onPress={() => void detail.refetch()}>
              Reload
            </Button>
          }
        />
      </div>
    )
  }

  const status = sessionStatusMeta(session.status)
  const merch = merchandisingMeta(session.is_featured, session.is_bestseller)

  const statusActions: ReadonlyArray<{
    key: ModerationAction
    title: string
    description: string
    buttonLabel: string
    buttonTone: 'primary' | 'secondary' | 'danger'
  }> =
    session.status === 'archived'
      ? [
          {
            key: 'restore',
            title: 'Restore to active',
            description: 'Make this session bookable again and visible across the platform.',
            buttonLabel: 'Restore',
            buttonTone: 'primary',
          },
        ]
      : session.status === 'inactive'
        ? [
            {
              key: 'activate',
              title: 'Activate session',
              description: 'Make this session bookable and visible on the creator’s storefront.',
              buttonLabel: 'Activate',
              buttonTone: 'primary',
            },
          ]
        : [
            {
              key: 'archive',
              title: 'Archive session',
              description: 'Stop new bookings and hide this session from storefronts immediately. History is preserved.',
              buttonLabel: 'Archive',
              buttonTone: 'danger',
            },
          ]

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <PageHeader
        title={session.title}
        description={
          creator.name || (creator.username ? `@${creator.username}` : 'Unknown creator')
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={status.tone} label={status.label} />
            <StatusPill tone={merch.tone} label={merch.label} />
          </div>
        }
      />
      <PageMetaBar
        sources={[
          { label: 'Revenue = confirmed-booking fee snapshots', kind: 'derived' },
          { label: 'Occupancy = per-slot status counts', kind: 'derived' },
          { label: `Pricing ${formatPricingLabel(pricingConfig)}`, kind: 'authoritative' },
          { label: 'Updated ' + formatDateTime(session.updated_at), kind: 'authoritative' },
        ]}
      />

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={TrendingUp}
          label="Confirmed gross"
          value={<Amount value={bookings?.confirmed_gross} />}
          hint={`${bookings?.confirmed_count ?? 0} confirmed`}
          source={{ label: 'Booking-derived', kind: 'derived' }}
        />
        <StatCard
          icon={CalendarDays}
          label="Total bookings"
          value={bookings?.count ?? 0}
          hint="Across all statuses"
          source={{ label: 'Full booking ledger', kind: 'derived' }}
        />
        <StatCard
          icon={CalendarClock}
          label="Available slots"
          value={occupancy?.available ?? 0}
          hint={`${occupancy?.total ?? 0} total`}
          source={{ label: 'Slot status counts', kind: 'derived' }}
        />
        <StatCard
          icon={Clock}
          label="Duration"
          value={`${session.duration_minutes} min`}
          hint="Per session"
          source={{ label: 'Listing field', kind: 'authoritative' }}
        />
      </StatGrid>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <CalendarDays className="size-4 text-muted" aria-hidden="true" />
              Slot occupancy
            </h2>
            <p className="mt-1 text-xs leading-4 text-muted">
              Live breakdown of every time slot on this session.
            </p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {OCCUPANCY.map(({ key, label }, index) => {
            const value = occupancy?.[key] ?? 0
            const icons = [CalendarPlus, CalendarClock, CalendarDays, CalendarX]
            const Icon = icons[index] ?? CalendarClock
            return (
              <div
                key={key}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface-secondary/60 p-3"
              >
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-muted">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-lg font-semibold leading-6 tabular-nums tracking-tight text-foreground">
                    {value}
                  </p>
                  <p className="text-xs leading-4 text-muted">{label}</p>
                </div>
              </div>
            )
          })}
        </dl>
        <p className="mt-4 text-xs leading-4 text-muted">
          {(occupancy?.reserved ?? 0) > 0
            ? 'Reserved slots are temporarily held for checkout in progress.'
            : 'No slots are currently reserved for checkout.'}
        </p>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Gavel className="size-4 text-muted" aria-hidden="true" />
              Moderation & merchandising
            </h2>
            <p className="mt-1 text-xs leading-4 text-muted">
              PIN-protected and recorded in the audit trail. Price, duration and description are never modified.
            </p>
          </div>
          {!pin.sessionVerified ? (
            <span className="text-xs leading-4 text-muted">Enter your PIN to unlock moderation actions.</span>
          ) : null}
        </div>
        <ul className="mt-4 divide-y divide-separator">
          {statusActions.map((action) => (
            <ModerationRow
              key={action.key}
              title={action.title}
              description={action.description}
              buttonLabel={action.buttonLabel}
              buttonTone={action.buttonTone}
              isPending={busy}
              onPress={() => setConfirm(action.key)}
            />
          ))}
          <ModerationRow
            title={session.is_featured ? 'Remove “Featured” flag' : 'Mark as “Featured”'}
            description="Featured sessions are surfaced by the storefront merchandising sort."
            buttonLabel={session.is_featured ? 'Remove featured' : 'Mark featured'}
            buttonTone="secondary"
            isPending={busy}
            onPress={() => setConfirm('toggle-featured')}
          />
          <ModerationRow
            title={session.is_bestseller ? 'Remove “Bestseller” flag' : 'Mark as “Bestseller”'}
            description="Bestsellers rank higher in the storefront merchandising sort."
            buttonLabel={session.is_bestseller ? 'Remove bestseller' : 'Mark bestseller'}
            buttonTone="secondary"
            isPending={busy}
            onPress={() => setConfirm('toggle-bestseller')}
          />
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
            <CalendarOff className="size-4 text-muted" aria-hidden="true" />
            Listing
          </h2>
          <dl className="mt-3 space-y-2.5 text-sm leading-5">
            <InfoRow label="Status" value={status.label} />
            <InfoRow label="Pricing" value={formatPricingMode(pricingConfig)} />
            <InfoRow
              label={pricingConfig.type === 'fixed' ? 'Fixed price' : 'Minimum price'}
              value={
                pricingConfig.type === 'fixed'
                  ? pricingConfig.fixedPrice === 0
                    ? 'Free'
                    : formatInr(pricingConfig.fixedPrice)
                  : pricingConfig.minimumPrice === 0
                    ? 'Free minimum'
                    : formatInr(pricingConfig.minimumPrice)
              }
            />
            {pricingConfig.type === 'customer_decides' ? (
              <InfoRow
                label="Suggested price"
                value={
                  pricingConfig.suggestedPrice === null
                    ? 'Not set'
                    : formatInr(pricingConfig.suggestedPrice)
                }
              />
            ) : null}
            <InfoRow label="Public price" value={getDisplayPrice(pricingConfig)} />
            <InfoRow label="Duration" value={`${session.duration_minutes} minutes`} />
            <InfoRow label="Created" value={formatDateTime(session.created_at)} />
            <InfoRow label="Updated" value={formatDateTime(session.updated_at)} />
            <InfoRow
              label="Owner"
              value={
                creator ? (
                  <Link
                    to={`/admin/creators/${creator.id}`}
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                  >
                    {creator.name || creator.username || 'Unknown creator'}
                  </Link>
                ) : undefined
              }
            />
            <InfoRow label="Description" value={session.description || 'No description'} />
          </dl>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
            <Star className="size-4 text-muted" aria-hidden="true" />
            Bookings {bookings ? `· ${bookings.count} total` : ''}
          </h2>
          {bookings && bookings.count > 0 ? (
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow label="Confirmed" value={String(bookings.confirmed_count)} />
              <InfoRow label="Gross (confirmed)" value={formatInr(bookings.confirmed_gross)} />
              <InfoRow label="Platform commission" value={formatInr(bookings.commission)} />
              <InfoRow label="Transaction fees" value={formatInr(bookings.transaction_fees)} />
              <InfoRow label="Net to creator" value={formatInr(bookings.net)} />
            </dl>
          ) : (
            <p className="mt-3 text-sm leading-5 text-muted">No bookings yet for this session.</p>
          )}
        </section>
      </div>

      <ConfirmDialog
        isOpen={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        title={confirmCopy?.title ?? 'Confirm action'}
        description={confirmCopy?.description}
        confirmLabel={confirmCopy?.confirmLabel}
        cancelLabel="Cancel"
        tone={confirmCopy?.tone}
        confirmType={confirmCopy?.confirmType}
        isPending={busy}
        onConfirm={runConfirm}
      />
    </div>
  )
}

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=sessions"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to sessions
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

interface ModerationRowProps {
  title: string
  description: string
  buttonLabel: string
  buttonTone: 'primary' | 'secondary' | 'danger'
  isPending: boolean
  onPress: () => void
}

function ModerationRow({ title, description, buttonLabel, buttonTone, isPending, onPress }: ModerationRowProps) {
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