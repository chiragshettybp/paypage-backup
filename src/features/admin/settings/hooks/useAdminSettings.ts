import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import type { PlatformSettings } from '../../../../lib/types'
import { usePlatformSettings } from '../../../../hooks/usePlatformSettings'
import { adminUpdateSettings } from '../../lib/api'
import { invalidateSettings } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type { AdminSettingsDraft, SettingsWriteResult } from '../../lib/types'

function draftFromSettings(settings: PlatformSettings): AdminSettingsDraft {
  return {
    commission_rate: settings.commission_rate,
    transaction_fee_rate: settings.transaction_fee_rate,
    minimum_withdrawal_amount: settings.minimum_withdrawal_amount,
    admin_pin_expiry_minutes: settings.admin_pin_expiry_minutes,
    audit_retention_days: settings.audit_retention_days,
    operational_captured_age_hours: settings.operational_captured_age_hours,
    operational_approved_age_days: settings.operational_approved_age_days,
    profit_margin_rate: settings.profit_margin_rate,
    razorpay_fee_rate: settings.razorpay_fee_rate,
    clip_default_rate_per_1k_views: settings.clip_default_rate_per_1k_views,
  }
}

/**
 * Form driver for the Settings page. Reads the live row via the shared
 * `settings` query key, tracks a local draft + dirty state, and writes the
 * whole snapshot through `update_platform_settings` (PIN + optimistic lock).
 * A stale-version write surfaces the live row as a conflict so the page can
 * offer an explicit "review latest values" refresh instead of silently
 * clobbering another admin's change.
 */
export function useAdminSettings() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const settingsQuery = usePlatformSettings()

  const server = settingsQuery.data
  const [draft, setDraft] = useState<AdminSettingsDraft | null>(null)
  const [conflict, setConflict] = useState<PlatformSettings | null>(null)

  useEffect(() => {
    if (server) setDraft((current) => current ?? draftFromSettings(server))
  }, [server])

  const dirty = useMemo(() => {
    if (!server || !draft) return false
    const base = draftFromSettings(server)
    return (
      draft.commission_rate !== base.commission_rate ||
      draft.transaction_fee_rate !== base.transaction_fee_rate ||
      draft.minimum_withdrawal_amount !== base.minimum_withdrawal_amount ||
      draft.admin_pin_expiry_minutes !== base.admin_pin_expiry_minutes ||
      draft.audit_retention_days !== base.audit_retention_days ||
      draft.operational_captured_age_hours !== base.operational_captured_age_hours ||
      draft.operational_approved_age_days !== base.operational_approved_age_days ||
      draft.profit_margin_rate !== base.profit_margin_rate ||
      draft.razorpay_fee_rate !== base.razorpay_fee_rate ||
      draft.clip_default_rate_per_1k_views !== base.clip_default_rate_per_1k_views
    )
  }, [server, draft])

  const mutation = useMutation({
    mutationFn: (input: { draft: AdminSettingsDraft; version: number; pin_token: string | null }) =>
      adminUpdateSettings(input),
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  const updateField = <K extends keyof AdminSettingsDraft>(field: K, value: AdminSettingsDraft[K]) => {
    setDraft((current) => (current ? { ...current, [field]: value } : current))
  }

  const resetDraft = () => {
    if (server) setDraft(draftFromSettings(server))
  }

  /** PIN-gated save of the full snapshot against the loaded version. */
  const save = async (): Promise<SettingsWriteResult | null> => {
    if (!server || !draft) return null
    try {
      await pin.waitForUnlock()
    } catch {
      return null // dismissed — silent cancel
    }
    try {
      const result = await mutation.mutateAsync({ draft, version: server.version, pin_token: null })
      if (!result.ok) {
        if (result.error === 'version_conflict' && result.settings) {
          setConflict(result.settings)
          toast.danger('Another admin saved changes while you were editing. Review the latest values to continue.')
        } else if (result.error) {
          toast.danger(result.error)
        }
        return result
      }
      toast.success('Settings saved — new fee rates apply to future purchases only.')
      await invalidateSettings(client)
      return result
    } catch {
      return null
    }
  }

  const acceptConflict = () => {
    if (conflict) {
      setDraft(draftFromSettings(conflict))
      setConflict(null)
    }
    void invalidateSettings(client)
  }

  return {
    settingsQuery,
    draft,
    dirty,
    isSaving: mutation.isPending,
    updateField,
    resetDraft,
    save,
    conflict,
    acceptConflict,
    pinVerified: pin.sessionVerified,
  }
}