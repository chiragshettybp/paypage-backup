import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { emitRealtimeNotice } from '../../finance/realtime'

const NOTICE_BY_TABLE: Record<string, string> = {
  products: 'Your products just updated.',
  sessions: 'Your sessions just updated.',
}

/**
 * Keeps every surface that reads creator content live: the products/sessions
 * lists, their edit pages, the builder preview and the live storefront graph
 * (storefront, header, public items). Mounted once in CreatorLayout next to
 * useCreatorRealtime, so tag flips and status changes reflect instantly
 * across the app and on the public page.
 */
export function useStorefrontContentRealtime(): void {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  useEffect(() => {
    if (!userId) return

    const channel = supabase.channel(`creator-content-${userId}`)

    const invalidate = () => {
      client.invalidateQueries({ queryKey: ['products'] })
      client.invalidateQueries({ queryKey: ['product'] })
      client.invalidateQueries({ queryKey: ['sessions'] })
      client.invalidateQueries({ queryKey: ['session'] })
      client.invalidateQueries({ queryKey: ['slots'] })
      client.invalidateQueries({ queryKey: ['overview'] })
      client.invalidateQueries({ queryKey: ['storefront'] })
      client.invalidateQueries({ queryKey: ['storefront-header'] })
      client.invalidateQueries({ queryKey: ['public-product'] })
      client.invalidateQueries({ queryKey: ['public-session'] })
      client.invalidateQueries({ queryKey: ['slots'] })
    }

    const listen = (table: string) => {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `creator_id=eq.${userId}` },
        () => {
          invalidate()
          emitRealtimeNotice(NOTICE_BY_TABLE[table] ?? 'Your storefront just updated.')
        },
      )
    }

    listen('products')
    listen('sessions')

    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userId, client])
}

/**
 * Public subscriber for visitors looking at a creator's page. Subscribes to
 * that creator's products/sessions only, then silently refetches the
 * storefront graph so tag flips, status changes or edits appear without a
 * reload. No notices are shown — only the owner gets the toasts via
 * useStorefrontContentRealtime.
 */
export function usePublicStorefrontRealtime(
  username: string | null,
  creatorId: string | null,
): void {
  const client = useQueryClient()

  useEffect(() => {
    if (!username || !creatorId) return

    const channel = supabase.channel(`public-storefront-${creatorId}`)

    const invalidate = () => {
      client.invalidateQueries({ queryKey: ['storefront', username] })
      client.invalidateQueries({ queryKey: ['storefront-header', username] })
      client.invalidateQueries({ queryKey: ['public-product'] })
      client.invalidateQueries({ queryKey: ['public-session'] })
      client.invalidateQueries({ queryKey: ['slots'] })
      client.invalidateQueries({ queryKey: ['storefront-stats'] })
    }

    const listen = (table: string) => {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `creator_id=eq.${creatorId}` },
        () => invalidate(),
      )
    }

    listen('products')
    listen('sessions')

    channel.subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [username, creatorId, client])
}