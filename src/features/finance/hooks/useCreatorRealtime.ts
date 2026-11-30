import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { createRealtimeInvalidateBatcher, REALTIME_INVALIDATE_DEDUPE_MS } from '../../../lib/realtimeInvalidate'
import { emitRealtimeNotice } from '../realtime'

const NOTICE_BY_TABLE: Record<string, string> = {
  orders: 'An order just updated.',
  bookings: 'A booking just updated.',
  payments: 'A payment just updated.',
  ledger_entries: 'Your balance just updated.',
  withdrawals: 'A withdrawal just updated.',
  clips: 'One of your clips just updated.',
  clip_rewards: 'Your clipping earnings just updated.',
  clip_campaign_participants: 'Your campaign participation just updated.',
  clip_campaigns: 'A clipping campaign just updated.',
  clip_reviews: 'One of your clip reviews just updated.',
}

/**
 * Single source of realtime truth for a signed-in creator. Mounted once in
 * CreatorLayout so every finance surface (overview, orders, bookings, earnings,
 * withdrawals) stays live without any manual refresh.
 *
 * One captured payment writes several rows (orders + payments + ledger_entries
 * + possibly bookings) and therefore fires several postgres_changes events on
 * different tables within a few hundred ms. Two things keep that burst calm:
 *   - invalidations are queued into the shared trailing batcher, keyed by the
 *     task function reference, so each surface refetches at most once per burst;
 *   - notices are coalesced by `emitRealtimeNotice` (see ../realtime.ts).
 */
export function useCreatorRealtime(): void {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  useEffect(() => {
    if (!userId) return

    const channel = supabase.channel(`creator-finance-${userId}`)
    const batcher = createRealtimeInvalidateBatcher(REALTIME_INVALIDATE_DEDUPE_MS, {
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (handle) => window.clearTimeout(handle as number),
    })

    // Stable references: the batcher dedupes by task identity, so a burst of
    // events must queue the SAME function, not a fresh closure per event.
    const invalidateFinance = () => {
      client.invalidateQueries({ queryKey: ['overview'] })
      client.invalidateQueries({ queryKey: ['balance', userId] })
      client.invalidateQueries({ queryKey: ['transactions', userId] })
      client.invalidateQueries({ queryKey: ['orders'] })
      client.invalidateQueries({ queryKey: ['bookings'] })
      client.invalidateQueries({ queryKey: ['withdrawals', userId] })
      client.invalidateQueries({ queryKey: ['earnings'] })
    }

    // Clipping surfaces: an admin correcting valid views, deciding a clip or
    // changing a campaign must reach the creator's submission detail, campaign
    // detail and earnings header without a manual refresh.
    const invalidateClips = () => {
      client.invalidateQueries({ queryKey: ['clips-mine'] })
      client.invalidateQueries({ queryKey: ['clips-summary'] })
      client.invalidateQueries({ queryKey: ['clip-campaigns-mine'] })
      client.invalidateQueries({ queryKey: ['clip-campaigns-browse'] })
      client.invalidateQueries({ queryKey: ['clip-history'] })
      client.invalidateQueries({ queryKey: ['balance', userId] })
      client.invalidateQueries({ queryKey: ['earnings'] })
      client.invalidateQueries({ queryKey: ['transactions', userId] })
    }

    const listen = (table: string, filter: string | undefined, task: () => void) => {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) },
        () => {
          batcher.queue(task)
          emitRealtimeNotice(NOTICE_BY_TABLE[table] ?? 'Something just updated.')
        },
      )
    }

    listen('orders', `seller_creator_id=eq.${userId}`, invalidateFinance)
    listen('orders', `buyer_creator_id=eq.${userId}`, invalidateFinance)
    listen('bookings', `seller_creator_id=eq.${userId}`, invalidateFinance)
    listen('bookings', `buyer_creator_id=eq.${userId}`, invalidateFinance)
    listen('payments', `seller_creator_id=eq.${userId}`, invalidateFinance)
    listen('ledger_entries', `creator_id=eq.${userId}`, invalidateFinance)
    listen('withdrawals', `creator_id=eq.${userId}`, invalidateFinance)
    // Clipping tables joined the realtime publication with the views-recalc
    // migration. Delivery is RLS-filtered, so a creator only receives their
    // own rows; campaigns arrive for published or joined campaigns only.
    listen('clips', `creator_id=eq.${userId}`, invalidateClips)
    listen('clip_rewards', `creator_id=eq.${userId}`, invalidateClips)
    listen('clip_campaign_participants', `creator_id=eq.${userId}`, invalidateClips)
    listen('clip_reviews', `creator_id=eq.${userId}`, invalidateClips)
    listen('clip_campaigns', undefined, invalidateClips)

    channel.subscribe()

    return () => {
      batcher.cancel()
      void supabase.removeChannel(channel)
    }
  }, [userId, client])
}
