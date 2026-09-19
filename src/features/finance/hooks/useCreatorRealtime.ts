import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { emitRealtimeNotice } from '../realtime'

const NOTICE_BY_TABLE: Record<string, string> = {
  orders: 'An order just updated.',
  bookings: 'A booking just updated.',
  payments: 'A payment just updated.',
  ledger_entries: 'Your balance just updated.',
  withdrawals: 'A withdrawal just updated.',
}

/**
 * Single source of realtime truth for a signed-in creator. Mounted once in
 * CreatorLayout so every finance surface (overview, orders, bookings, earnings,
 * withdrawals) stays live without any manual refresh.
 */
export function useCreatorRealtime(): void {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  useEffect(() => {
    if (!userId) return

    const channel = supabase.channel(`creator-finance-${userId}`)

    const invalidate = () => {
      client.invalidateQueries({ queryKey: ['overview'] })
      client.invalidateQueries({ queryKey: ['balance', userId] })
      client.invalidateQueries({ queryKey: ['transactions', userId] })
      client.invalidateQueries({ queryKey: ['orders'] })
      client.invalidateQueries({ queryKey: ['bookings'] })
      client.invalidateQueries({ queryKey: ['withdrawals', userId] })
    }

    const listen = (table: string, filter?: string) => {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) },
        () => {
          invalidate()
          emitRealtimeNotice(NOTICE_BY_TABLE[table] ?? 'Something just updated.')
        },
      )
    }

    listen('orders', `seller_creator_id=eq.${userId}`)
    listen('orders', `buyer_creator_id=eq.${userId}`)
    listen('bookings', `seller_creator_id=eq.${userId}`)
    listen('bookings', `buyer_creator_id=eq.${userId}`)
    listen('payments', `seller_creator_id=eq.${userId}`)
    listen('ledger_entries', `creator_id=eq.${userId}`)
    listen('withdrawals', `creator_id=eq.${userId}`)

    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userId, client])
}
