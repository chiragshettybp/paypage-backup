import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { invalidateAdmin, invalidateSettings } from '../lib/invalidation'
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

    const invalidate = () => invalidateAdmin(client)

    const listen = (table: string, message: string) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        invalidate()
        emitRealtimeNotice(message)
      })
    }

    // Settings changes refresh the shared settings query key (pricing surfaces
    // + the Settings page) — no toast, it's a quiet config write.
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'platform_settings' }, () => {
      invalidateSettings(client)
    })

    listen('withdrawals', 'A withdrawal request just updated.')
    listen('ledger_entries', 'Ledger activity just updated.')
    listen('payments', 'A payment just updated.')
    listen('orders', 'An order just updated.')
    listen('bookings', 'A booking just updated.')
    listen('products', 'A product just updated.')
    listen('sessions', 'A session just updated.')
    listen('session_slots', 'A session slot just updated.')
    listen('reconciliation_findings', 'A reconciliation finding just updated.')
    listen('reconciliation_sweeps', 'A reconciliation sweep just ran.')

    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [user, isAdmin, client])
}
