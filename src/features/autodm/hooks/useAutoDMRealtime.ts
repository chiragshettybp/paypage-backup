import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { emitRealtimeNotice } from '../../finance/realtime'

/**
 * Keeps a creator's AutoDM page live.
 *
 * Only the INSERT (their own submission) and UPDATE (an admin decision) can
 * touch their rows. We invalidate the cached snapshot and history on either,
 * but only *announce* an UPDATE: a creator who just submitted already gets a
 * confirmation toast, and announcing our own write back at them would be
 * noise. The UPDATE notice is the whole point — it is how someone sitting on
 * the page learns an admin approved them.
 */
export function useAutoDMRealtime(): void {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  useEffect(() => {
    if (!userId) return

    const channel = supabase.channel(`autodm-${userId}`)

    const invalidate = (announce: boolean) => {
      client.invalidateQueries({ queryKey: ['autodm-access', userId] })
      client.invalidateQueries({ queryKey: ['autodm-history', userId] })
      if (announce) emitRealtimeNotice('Your AutoDM access just updated.')
    }

    channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'autodm_requests', filter: `creator_id=eq.${userId}` },
      () => invalidate(false),
    )

    channel.on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'autodm_requests', filter: `creator_id=eq.${userId}` },
      () => invalidate(true),
    )

    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userId, client])
}