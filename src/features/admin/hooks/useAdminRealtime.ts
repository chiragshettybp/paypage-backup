import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { emitRealtimeNotice } from '../../finance/realtime'

/**
 * Realtime truth for platform admins. Mounted once in AdminLayout so
 * Withdrawal Management stays live: a creator request, approval, rejection
 * or completion anywhere instantly refreshes the queue without refresh.
 * Admin RLS grants full-table reads, so channels are unfiltered.
 */
export function useAdminRealtime(): void {
  const { user, isAdmin } = useAuth()
  const client = useQueryClient()

  useEffect(() => {
    if (!user || !isAdmin) return

    const channel = supabase.channel('admin-finance')

    const invalidate = () => {
      client.invalidateQueries({ queryKey: ['admin-withdrawals'] })
      client.invalidateQueries({ queryKey: ['admin-withdrawal-stats'] })
    }

    const listen = (table: string, message: string) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        invalidate()
        emitRealtimeNotice(message)
      })
    }

    listen('withdrawals', 'A withdrawal request just updated.')
    listen('ledger_entries', 'Ledger activity just updated.')
    listen('payments', 'A payment just updated.')
    listen('orders', 'An order just updated.')
    listen('bookings', 'A booking just updated.')

    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [user, isAdmin, client])
}
