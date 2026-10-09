import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Banknote,
  CalendarCheck,
  Layers,
  Lock,
  ScrollText,
  Shield,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  UserCog,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { TabPanel, type TabPanelTab } from '../../../../components/admin/TabPanel'
import { AuditStampChip } from '../../../../components/admin/AuditStampChip'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatCard } from '../../../dashboard/components/StatCard'
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate, formatDateTime } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { useAuth } from '../../../../hooks/useAuth'
import { useAdminCreator, useAdminCreatorAudit, useSetCreatorRole, useSetCreatorStatus, useSetStorefrontVisible } from '../hooks/useAdminCreators'
import {
  auditActionMeta,
  creatorRoleMeta,
  creatorSuspensionMeta,
  describeCreatorChange,
  storefrontVisibilityMeta,
} from '../lib/creatorMeta'
import { useAdminPin } from '../../pin/context/AdminPinProvider'

type ModerationAction =
  | 'suspend'
  | 'restore'
  | 'promote'
  | 'demote'
  | 'hide-storefront'
  | 'show-storefront'

function isTab(value: string | null): value is 'overview' | 'activity' | 'audit' {
  return value === 'overview' || value === 'activity' || value === 'audit'
}

interface ConferenceRowProps {
  icon: LucideIcon
  title: string
  description: string
  phase: number
}

function PhaseNote({ icon: Icon, title, description, phase }: ConferenceRowProps) {
  return (
    <li className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
          {title}
          <span className="rounded-full border border-separator/70 bg-surface-secondary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
            Phase {phase}
          </span>
        </p>
        <p className="mt-0.5 text-xs leading-4 text-muted">{description}</p>
      </div>
    </li>
  )
}

export function CreatorDetailPage() {
  const params = useParams<{ id: string }>()
  const creatorId = params.id ?? ''
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const pin = useAdminPin()

  const tab = isTab(searchParams.get('tab')) ? searchParams.get('tab') : 'overview'
  const auditPage = Math.max(0, Number(searchParams.get('audit') ?? '0') || 0)

  const detail = useAdminCreator(creatorId)
  const audit = useAdminCreatorAudit(creatorId, auditPage)
  const setStatus = useSetCreatorStatus()
  const setRole = useSetCreatorRole()
  const setVisible = useSetStorefrontVisible()

  const [confirm, setConfirm] = useState<ModerationAction | null>(null)
  const busy = setStatus.isPending || setRole.isPending || setVisible.isPending

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const profile = detail.data?.profile ?? null
  const balance = detail.data?.balance ?? null
  const lockedClips = detail.data?.locked_clips ?? 0
  const counts = detail.data?.counts ?? null
  const storefront = detail.data?.storefront ?? null

  const confirmCopy = useMemo(() => {
    if (!profile || !confirm) return null
    const name = profile.name || `@${profile.username ?? 'unknown'}`
    switch (confirm) {
      case 'suspend':
        return {
          title: 'Suspend this creator?',
          description: `${name} will be blocked from publishing, selling and withdrawing. Their storefront, products and sessions become hidden from the platform, and public pages show that they are unavailable. Their balance and data are preserved.`,
          confirmLabel: 'Suspend',
          tone: 'danger' as const,
        }
      case 'restore':
        return {
          title: 'Restore this creator?',
          description: `${name} will be allowed to publish, sell and withdraw again. Their storefront becomes visible once more.`,
          confirmLabel: 'Restore',
          tone: 'default' as const,
        }
      case 'promote':
        return {
          title: 'Promote to Admin?',
          description: `${name} will gain full platform management access, including creator moderation, withdrawal reviews and this console.`,
          confirmLabel: 'Promote',
          tone: 'default' as const,
        }
      case 'demote':
        return {
          title: 'Demote to Creator?',
          description: `${name} will lose platform management access and become a regular creator. PayPage never demotes the last remaining admin.`,
          confirmLabel: 'Demote',
          tone: 'default' as const,
        }
      case 'hide-storefront':
        return {
          title: 'Hide storefront?',
          description: `@${profile.username ?? 'unknown'}'s storefront will stop appearing across the platform immediately. The creator can no longer be reached through PayPage until it is shown again.`,
          confirmLabel: 'Hide storefront',
          tone: 'default' as const,
        }
      case 'show-storefront':
        return {
          title: 'Show storefront?',
          description: `@${profile.username ?? 'unknown'}'s storefront becomes visible across the platform again.`,
          confirmLabel: 'Show storefront',
          tone: 'default' as const,
        }
      default:
        return null
    }
  }, [confirm, profile])

  function runConfirm() {
    if (!confirm || !profile) return
    switch (confirm) {
      case 'suspend':
        setStatus.run({ user_id: profile.id, is_suspended: true })
        break
      case 'restore':
        setStatus.run({ user_id: profile.id, is_suspended: false })
        break
      case 'promote':
        setRole.run({ user_id: profile.id, role: 'admin' })
        break
      case 'demote':
        setRole.run({ user_id: profile.id, role: 'creator' })
        break
      case 'hide-storefront':
        setVisible.run({ user_id: profile.id, visible: false })
        break
      case 'show-storefront':
        setVisible.run({ user_id: profile.id, visible: true })
        break
    }
    setConfirm(null)
  }

  const overviewTabs: readonly TabPanelTab[] = [
    {
      key: 'overview',
      label: 'Overview',
      content: (
        <div className="space-y-6">
          <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              icon={Wallet}
              label="Available balance"
              value={<Amount value={balance?.available} />}
              hint="Spendable now"
              source={balance?.invariant_ok === false ? { label: 'Balance invariant check failed', kind: 'derived' } : { label: 'Ledger-derived', kind: 'derived' }}
            />
            <StatCard
              icon={Banknote}
              label="Total earned"
              value={<Amount value={balance?.total_earned} />}
              hint={`${balance?.pending ?? 0} pending in flight`}
              source={{ label: 'Ledger-derived', kind: 'derived' }}
            />
            <StatCard
              icon={Lock}
              label="Locked clip rewards"
              value={<Amount value={lockedClips} />}
              hint="Part of balance, held until campaign unlock"
              source={{ label: 'Clip approvals', kind: 'derived' }}
            />
            <StatCard
              icon={TrendingUp}
              label="Lifetime GTV"
              value={<Amount value={counts?.gtv} />}
              hint="Paid orders + confirmed bookings"
              source={{ label: 'Phase 3 definition', kind: 'derived' }}
            />
            <StatCard
              icon={ShoppingBag}
              label="Orders sold"
              value={counts?.orders_count ?? 0}
              hint="Across all statuses"
              source={{ label: 'Full seller history', kind: 'derived' }}
            />
          </StatGrid>

          {balance?.invariant_ok === false ? (
            <div className="rounded-xl border border-danger/30 bg-danger-soft/60 p-4 text-sm leading-5 text-danger">
              The ledger invariant check failed for this creator — while the numbers here are derived
              directly from the ledger, devs should inspect this account before any payout.
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Profile</h2>
              <dl className="mt-3 space-y-2.5 text-sm leading-5">
                <InfoRow label="Email" value={profile?.email} />
                <InfoRow label="Username" value={profile?.username ? `@${profile.username}` : undefined} />
                <InfoRow label="Bio" value={profile?.bio || '—'} />
                <InfoRow
                  label="Social links"
                  value={profile && profile.social_links && Object.keys(profile.social_links).length > 0
                    ? `${Object.keys(profile.social_links).length} connected`
                    : 'None'}
                />
                <InfoRow label="Joined" value={profile ? formatDate(profile.created_at) : undefined} />
                <InfoRow label="Last updated" value={profile ? formatDateTime(profile.updated_at) : undefined} />
              </dl>
            </section>

            <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
                <Layers className="size-4 text-muted" aria-hidden="true" />
                Storefront
              </h2>
              <dl className="mt-3 space-y-2.5 text-sm leading-5">
                <InfoRow
                  label="Visibility"
                  value={profile ? (profile.storefront_visible ? 'Visible on platform' : 'Hidden from platform') : undefined}
                />
                <InfoRow
                  label="Published"
                  value={storefront ? (storefront.is_published ? 'Published' : 'Draft') : 'No storefront built yet'}
                />
                <InfoRow
                  label="Published at"
                  value={storefront?.published_at ? formatDateTime(storefront.published_at) : '—'}
                />
              </dl>
            </section>
          </div>

          <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Catalogue & payouts</h2>
            <dl className="mt-3 grid gap-x-8 gap-y-2.5 text-sm leading-5 sm:grid-cols-2 lg:grid-cols-4">
              <InfoRow label="Products" value={counts ? String(counts.products_count) : undefined} />
              <InfoRow label="Sessions" value={counts ? String(counts.sessions_count) : undefined} />
              <InfoRow label="Bookings" value={counts ? String(counts.bookings_count) : undefined} />
              <InfoRow label="Withdrawals" value={counts ? `${counts.withdrawals_count} (${counts.pending_withdrawals_count} pending)` : undefined} />
            </dl>
          </section>
        </div>
      ),
    },
    {
      key: 'activity',
      label: 'Activity',
      content: (
        <div className="space-y-4">
          <ul className="grid gap-3 sm:grid-cols-2">
            <PhaseNote
              icon={ShoppingBag}
              phase={8}
              title="Orders"
              description="Full purchase ledger for this creator with refunds, commission and fee inspection."
            />
            <PhaseNote
              icon={CalendarCheck}
              phase={8}
              title="Bookings"
              description="Full booking ledger with cancellations, refunds and fee inspection."
            />
            <PhaseNote
              icon={Banknote}
              phase={10}
              title="Ledger & financials"
              description="Transactions, balance posture, hold status and creator_balance_summary reconciliation."
            />
            <PhaseNote
              icon={UserCog}
              phase={11}
              title="Withdrawals"
              description="Payout history, review actions and the request → approved → completed lifecycle."
            />
          </ul>
          <div className="rounded-xl border border-border bg-surface p-4 text-sm leading-5 text-muted">
            Per-module breakdown (orders, bookings, transactions, withdrawals) lands here in later phases.
            The summary above is already live and ledger-derived.
          </div>
        </div>
      ),
    },
    {
      key: 'audit',
      label: 'Audit',
      content: (
        <div className="space-y-4">
          {audit.isLoading ? (
            <ListSkeleton rows={4} />
          ) : audit.isError ? (
            <ErrorState
              title="We couldn’t load the audit trail"
              description="Something went wrong while fetching moderation history for this creator. Please try again."
              isRetrying={audit.isFetching}
              onRetry={() => void audit.refetch()}
            />
          ) : audit.data && audit.data.rows.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No audit activity yet"
              description="Suspensions, role changes and storefront visibility changes on this account will appear here with the acting admin."
            />
          ) : (
            <>
              <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
                {(audit.data?.rows ?? []).map((row) => {
                  const meta = auditActionMeta(row.action)
                  const change = describeCreatorChange(row.details)
                  const actorLabel =
                    row.actor_id === user?.id ? 'You' : row.actor_username ? `@${row.actor_username}` : 'Unknown admin'
                  return (
                    <li key={row.id} className="flex items-start gap-4 px-4 py-4">
                      <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted">
                        <ScrollText className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone={meta.tone} label={meta.label} />
                          {change ? (
                            <span className="text-xs leading-4 text-muted">{change}</span>
                          ) : null}
                        </div>
                        <AuditStampChip actor={actorLabel} timestamp={row.created_at} />
                      </div>
                    </li>
                  )
                })}
              </ul>
              <Pagination
                page={auditPage}
                pageSize={PAGE_SIZE}
                total={audit.data?.total ?? 0}
                onPageChange={(next) => updateParams({ audit: next === 0 ? null : String(next) })}
                itemLabel="audit events"
              />
            </>
          )}
        </div>
      ),
    },
  ]

  if (detail.isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2 text-sm leading-5 text-muted">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <Link to="/admin?view=creators" className="hover:text-foreground">
            Back to creators
          </Link>
        </div>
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

  if (detail.isError || !profile) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2 text-sm leading-5 text-muted">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <Link to="/admin?view=creators" className="hover:text-foreground">
            Back to creators
          </Link>
        </div>
        <ErrorState
          title="We couldn’t load this creator"
          description="They may no longer exist, or something went wrong while fetching the record. Please go back and try again."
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

  const suspension = creatorSuspensionMeta(profile.is_suspended)
  const role = creatorRoleMeta(profile.role)
  const visibility = storefrontVisibilityMeta(profile.storefront_visible)

  return (
    <div className="space-y-6">
      <Link
        to="/admin?view=creators"
        className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to creators
      </Link>

      <PageHeader
        title={`${profile.name || 'Unnamed creator'}${profile.username ? ` (@${profile.username})` : ''}`}
        description={profile.email}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={role.tone} label={role.label} />
            <StatusPill tone={suspension.tone} label={suspension.label} />
            <StatusPill tone={visibility.tone} label={`Storefront ${visibility.label.toLowerCase()}`} />
          </div>
        }
      />
      <PageMetaBar
        sources={[
          { label: 'Balance & total earned: ledger-derived', kind: 'derived' },
          { label: 'GTV = paid orders + confirmed bookings', kind: 'derived' },
          { label: 'Joined ' + formatDate(profile.created_at), kind: 'authoritative' },
        ]}
      />

      {profile.is_suspended ? (
        <div className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft/60 p-4 text-sm leading-5 text-danger">
          <Shield className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            This creator is suspended. They can’t publish, sell or withdraw, and their storefront is
            hidden from the platform. Their balance and history remain intact.
          </p>
        </div>
      ) : null}

      <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <ShieldCheck className="size-4 text-muted" aria-hidden="true" />
              Moderation & access
            </h2>
            <p className="mt-1 text-xs leading-4 text-muted">
              These actions are PIN-protected and recorded in the audit trail.
            </p>
          </div>
          {!pin.sessionVerified ? (
            <span className="text-xs leading-4 text-muted">Enter your PIN to unlock moderation actions.</span>
          ) : null}
        </div>
        <ul className="mt-4 divide-y divide-separator">
          <ModerationRow
            title={profile.is_suspended ? 'Restore creator' : 'Suspend creator'}
            description={
              profile.is_suspended
                ? 'Allow publishing, selling and withdrawing again; make their storefront visible.'
                : 'Block publishing, selling and withdrawing; hide their storefront from the platform.'
            }
            buttonLabel={profile.is_suspended ? 'Restore' : 'Suspend'}
            buttonTone={profile.is_suspended ? 'primary' : 'danger'}
            isPending={busy}
            onPress={() => setConfirm(profile.is_suspended ? 'restore' : 'suspend')}
          />
          <ModerationRow
            title={profile.role === 'admin' ? 'Demote to Creator' : 'Promote to Admin'}
            description={
              profile.role === 'admin'
                ? 'Remove platform management access and return this account to a regular creator.'
                : 'Grant platform management access: creator moderation, withdrawal reviews and this console.'
            }
            buttonLabel={profile.role === 'admin' ? 'Demote to creator' : 'Promote to admin'}
            buttonTone="secondary"
            isPending={busy}
            onPress={() => setConfirm(profile.role === 'admin' ? 'demote' : 'promote')}
          />
          <ModerationRow
            title={profile.storefront_visible ? 'Hide storefront' : 'Show storefront'}
            description={
              profile.storefront_visible
                ? 'Remove @' + (profile.username ?? 'unknown') + ' from the platform storefronts while keeping the account active.'
                : 'Make @' + (profile.username ?? 'unknown') + ' appear across the platform storefronts again.'
            }
            buttonLabel={profile.storefront_visible ? 'Hide' : 'Show'}
            buttonTone="secondary"
            isPending={busy}
            onPress={() => setConfirm(profile.storefront_visible ? 'hide-storefront' : 'show-storefront')}
          />
        </ul>
      </section>

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          icon={Wallet}
          label="Available balance"
          value={<Amount value={balance?.available} />}
          hint="Spendable now"
          source={{ label: 'Ledger-derived', kind: 'derived' }}
        />
        <StatCard
          icon={Banknote}
          label="Total earned"
          value={<Amount value={balance?.total_earned} />}
          hint={`${balance?.pending ?? 0} pending in flight`}
          source={{ label: 'Ledger-derived', kind: 'derived' }}
        />
        <StatCard
          icon={Lock}
          label="Locked clip rewards"
          value={<Amount value={lockedClips} />}
          hint="Part of balance, held until campaign unlock"
          source={{ label: 'Clip approvals', kind: 'derived' }}
        />
        <StatCard
          icon={TrendingUp}
          label="Lifetime GTV"
          value={<Amount value={counts?.gtv} />}
          hint="Paid orders + confirmed bookings"
          source={{ label: 'Phase 3 definition', kind: 'derived' }}
        />
        <StatCard
          icon={ShoppingBag}
          label="Orders sold"
          value={counts?.orders_count ?? 0}
            hint="Across all statuses"
            source={{ label: 'Full seller history', kind: 'derived' }}
          />
        </StatGrid>

      <TabPanel
        ariaLabel="Creator tabs"
        selectedKey={tab as string}
        onSelectionChange={(key) => updateParams({ tab: key === 'overview' ? null : key, audit: null })}
        tabs={overviewTabs}
      />

      <ModerationConfirmDialog
        isOpen={confirm !== null}
        copy={confirmCopy}
        isPending={busy}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        onConfirm={runConfirm}
      />
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string | undefined }) {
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

interface ModerationConfirmProps {
  isOpen: boolean
  copy: { title: string; description: string; confirmLabel: string; tone: 'default' | 'danger' } | null
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

function ModerationConfirmDialog({ isOpen, copy, isPending, onOpenChange, onConfirm }: ModerationConfirmProps) {
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={copy?.title ?? 'Confirm action'}
      description={copy?.description}
      confirmLabel={copy?.confirmLabel}
      cancelLabel="Cancel"
      tone={copy?.tone}
      isPending={isPending}
      onConfirm={onConfirm}
    />
  )
}