import { Lock, Megaphone, Video, Wallet } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { StatCard } from '../../dashboard/components/StatCard'
import { StatGrid } from '../../../components/ui/StatGrid'
import { useClippedSummary } from '../hooks/useBrowseClipCampaigns'
import { clipEarningsTotals, clipHasClippingHistory } from '../lib/clippedSummary'

/**
 * Clips earnings header (docs §10§9), the top of ?view=clips once the creator
 * has joined anything.
 *
 * Every figure is a value the server produced in `creator_clipped_summary`:
 * this component formats, it never totals. The locked tile renders the lock
 * glyph and a muted style because it is money that cannot move yet; the
 * available tile is the figure a withdrawal would test in Phase 9.
 *
 * It renders nothing for a brand-new creator (the My campaigns tab already owns
 * that empty state) and nothing while loading, so a joining creator who has
 * never made money sees an uncluttered page rather than a wall of zeros.
 */
export function ClipEarningsHeader() {
  const summary = useClippedSummary()
  if (summary.isLoading || summary.isError || !summary.data) return null
  if (!clipHasClippingHistory(summary.data)) return null

  const totals = clipEarningsTotals(summary.data)

  return (
    <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
      <StatCard
        icon={Megaphone}
        label="Campaigns joined"
        value={totals.campaignsJoined}
        hint={`${totals.campaignsJoined === 1 ? 'participation' : 'participations'} in clipping campaigns`}
      />
      <StatCard
        icon={Video}
        label="Clips submitted"
        value={totals.clipsSubmitted}
        hint={`${totals.clipsApproved} approved · ${totals.clipsRejected} rejected`}
      />
      <StatCard
        icon={Wallet}
        label="Total earned"
        value={<Amount value={totals.earned} />}
        hint="Credited from approved clips"
      />
      <StatCard
        icon={Lock}
        label="Locked"
        value={<Amount value={totals.locked} tone="muted" />}
        hint="Unlocks when you stop, or the campaign closes"
      />
      <StatCard
        icon={Wallet}
        label="Available to withdraw"
        value={<Amount value={totals.available} />}
        hint="Ledger balance minus locked clipping rewards"
      />
    </StatGrid>
  )
}