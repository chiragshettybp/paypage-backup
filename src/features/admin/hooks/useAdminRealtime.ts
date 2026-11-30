import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { emitRealtimeNotice } from '../../finance/realtime'
import {
  ADMIN_REALTIME_WATCHED_TABLES,
  REALTIME_INVALIDATE_DEDUPE_MS,
  adminRealtimeRegistry,
} from '../lib/invalidation'
import { createRealtimeInvalidateBatcher } from '../../../lib/realtimeInvalidate'

/**
 * Realtime truth for platform admins. Mounted once in AdminLayout so
 * Withdrawal Management stays live: a creator request, approval, rejection
 * or completion anywhere instantly refreshes the queue without refresh.
 * Admin RLS grants full-table reads, so channels are unfiltered.
 *
 * Registry-driven (Phase 16): every watched table maps 1:1 to a registration
 * in invalidation.ts, which refreshes exactly the surfaces that derive from
 * that table's rows. A burst of events inside REALTIME_INVALIDATE_DEDUPE_MS
 * coalesces into ONE flush per distinct table, so a rapid update storm fires
 * exactly one refetch per affected surface.
 */
export function useAdminRealtime(): void {
  const { user, isAdmin } = useAuth()
  const client = useQueryClient()

  useEffect(() => {
    if (!user || !isAdmin) return

    const channel = supabase.channel('admin-finance')
    const batcher = createRealtimeInvalidateBatcher(REALTIME_INVALIDATE_DEDUPE_MS, {
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (handle) => window.clearTimeout(handle as number),
    })

    for (const table of ADMIN_REALTIME_WATCHED_TABLES) {
      const registration = adminRealtimeRegistry[table]
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        batcher.queue(() => registration.invalidate(client))
        if (registration.notice) emitRealtimeNotice(registration.notice)
      })
    }

    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
      batcher.cancel()
    }
  }, [user, isAdmin, client])
}