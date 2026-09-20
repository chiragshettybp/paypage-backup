import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { useAuth } from '../../../hooks/useAuth'
import { errorMessage } from '../../../lib/validators'
import { FormField } from '../../../components/ui/FormField'
import {
  normalizePayoutDetails,
  parsePayoutDetails,
  validatePayoutDetails,
  type PayoutDetails,
  type PayoutErrors,
} from '../lib/payoutDetails'
import { useUpdateProfile } from '../hooks/useProfileMutations'
import { SettingsSection } from './SettingsSection'

export function PayoutDetailsSection() {
  const { profile } = useAuth()
  const update = useUpdateProfile()
  const stored = useMemo(
    () => normalizePayoutDetails(parsePayoutDetails(profile?.payout_details)),
    [profile?.payout_details],
  )
  const storedKey = JSON.stringify(stored)
  const [details, setDetails] = useState<PayoutDetails>(stored)
  const [errors, setErrors] = useState<PayoutErrors>({})

  useEffect(() => {
    setDetails(stored)
    setErrors({})
  }, [stored, storedKey])

  if (!profile) return null

  const dirty = JSON.stringify(normalizePayoutDetails(details)) !== storedKey

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const result = validatePayoutDetails(details)
    setErrors(result)
    if (Object.keys(result).length > 0) return

    try {
      await update.mutateAsync({ payout_details: { ...normalizePayoutDetails(details) } })
      toast.success('Payout details saved.')
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  return (
    <SettingsSection
      title="Payout details"
      description="Where your earnings are sent. Make sure this matches your bank account exactly."
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FormField
          id="settings-payout-holder"
          label="Account holder name"
          value={details.account_holder_name}
          onChange={(value) =>
            setDetails((current) => ({ ...current, account_holder_name: value }))
          }
          error={errors.account_holder_name}
          placeholder="As printed on your bank account"
          autoComplete="name"
          required
        />
        <FormField
          id="settings-payout-account"
          label="Account number"
          value={details.account_number}
          onChange={(value) =>
            setDetails((current) => ({ ...current, account_number: value.replace(/\D/g, '') }))
          }
          error={errors.account_number}
          placeholder="9–18 digits"
          inputMode="numeric"
          autoComplete="off"
          maxLength={18}
          required
        />
        <FormField
          id="settings-payout-ifsc"
          label="IFSC code"
          value={details.ifsc_code}
          onChange={(value) =>
            setDetails((current) => ({ ...current, ifsc_code: value.toUpperCase() }))
          }
          error={errors.ifsc_code}
          description="11 characters, e.g. HDFC0001234."
          placeholder="HDFC0001234"
          autoComplete="off"
          maxLength={11}
          required
        />
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs leading-4 text-muted">Used only to send your withdrawals.</p>
          <Button
            type="submit"
            variant="primary"
            className="min-h-11"
            isPending={update.isPending}
            isDisabled={!dirty || update.isPending}
          >
            Save payout details
          </Button>
        </div>
      </form>
    </SettingsSection>
  )
}
