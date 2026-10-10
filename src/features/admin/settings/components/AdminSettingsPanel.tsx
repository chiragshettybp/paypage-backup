import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { ExternalLink, Save } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { Card } from '../../../../components/ui/Card'
import { SettingsSection } from '../../../../features/profile/components/SettingsSection'
import { FormField } from '../../../../components/ui/FormField'
import { ConfirmDialog, type ConfirmTypeInput } from '../../../../components/ui/ConfirmDialog'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { Amount } from '../../../../components/ui/Amount'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { computeFees } from '../../../../lib/fee'
import { formatDateTime } from '../../../../lib/format'
import { useAdminCreators } from '../../creators/hooks/useAdminCreators'
import { AdminPinPanel } from '../../pin/components/AdminPinPanel'
import { useAdminSettings } from '../hooks/useAdminSettings'
import { useAdminPin } from '../../pin/context/AdminPinProvider'

interface NumberFieldProps {
  id: string
  label: string
  value: number | null
  onChange: (value: number | null) => void
  adornment?: string
  description?: ReactNode
  inputMode?: 'decimal' | 'numeric'
  placeholder?: string
  isDisabled?: boolean
  required?: boolean
  nullable?: boolean
}

/** Text-mode numeric input with a local string buffer so trailing ".". and
 *  empty states never smear into the numeric draft. */
function NumberField({
  id,
  label,
  value,
  onChange,
  adornment,
  description,
  inputMode = 'decimal',
  placeholder,
  isDisabled = false,
  required = false,
  nullable = false,
}: NumberFieldProps) {
  const display = value === null || value === 0 ? (value === 0 ? '0' : '') : String(value)
  const [buffer, setBuffer] = useState(display)
  useEffect(() => {
    setBuffer(value === null ? '' : String(value))
  }, [value])
  const parsed = buffer.trim() === '' ? null : Number(buffer)
  const invalid = buffer.trim() !== '' && Number.isNaN(parsed)
  const emit = (next: string) => {
    setBuffer(next)
    const p = next.trim() === '' ? null : Number(next)
    if (p === null) {
      if (nullable) onChange(null)
      return
    }
    if (!Number.isNaN(p)) onChange(p)
  }

  return (
    <FormField
      id={id}
      label={label}
      value={buffer}
      onChange={emit}
      type="text"
      inputMode={inputMode}
      placeholder={placeholder}
      required={required}
      isDisabled={isDisabled}
      error={invalid ? 'Enter a valid number.' : null}
      description={description}
      endAdornment={
        adornment ? (
          <span className="pr-1 text-xs font-medium text-muted" aria-hidden="true">
            {adornment}
          </span>
        ) : undefined
      }
    />
  )
}

interface GroupSaveBarProps {
  dirty: boolean
  saving: boolean
  onSave: () => void
}

function GroupSaveBar({ dirty, saving, onSave }: GroupSaveBarProps) {
  if (!dirty) return null
  return (
    <div className="flex items-center justify-end gap-2 border-t border-separator pt-4">
      <p className="mr-auto text-xs leading-4 text-muted">
        Saving requires a typed confirm, then your admin PIN.
      </p>
      <Button variant="primary" className="min-h-11" isPending={saving} isDisabled={saving} onPress={onSave}>
        <Save className="size-4" aria-hidden="true" />
        Save changes
      </Button>
    </div>
  )
}

/** Typed-confirm + PIN-gated save for a settings group. Confirm returns the
 *  phrase the admin must type, which doubles as an audible description of the
 *  change, then defers to the hook, which waits for the PIN. */
export function AdminSettingsPanel() {
  const {
    settingsQuery,
    draft,
    dirty,
    isSaving,
    updateField,
    resetDraft,
    save: saveSettings,
    conflict,
    acceptConflict,
  } = useAdminSettings()
  const { sessionVerified } = useAdminPin()
  const settings = settingsQuery.data

  const [confirm, setConfirm] = useState<{
    type: ConfirmTypeInput
    title: string
    description: ReactNode
    onConfirm: () => void
  } | null>(null)

  const preview = useMemo(() => {
    if (!draft) return null
    const c = Number(draft.commission_rate)
    const f = Number(draft.transaction_fee_rate)
    if (Number.isNaN(c) || Number.isNaN(f)) return null
    return computeFees(1000, { commission_rate: c, transaction_fee_rate: f })
  }, [draft])

  const runAndClose = () => {
    void saveSettings()
    setConfirm(null)
  }

  const openFeeConfirm = () => {
    if (!draft) return
    setConfirm({
      type: { label: 'Type APPLY FEES to confirm the new fee rates', value: 'APPLY FEES' },
      title: 'Apply new fee rates?',
      description: (
        <>
          Commission {draft.commission_rate}% + transaction fee {draft.transaction_fee_rate}% will be recorded
          immediately but apply to <strong>new purchases only</strong>. Existing orders and creator balances are
          untouched.
        </>
      ),
      onConfirm: runAndClose,
    })
  }

  const openRoundedConfirm = (type: ConfirmTypeInput, title: string, description: ReactNode) => {
    setConfirm({ type, title, description, onConfirm: runAndClose })
  }

  if (settingsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Admin settings" description="Fees, withdrawal rules, security and reporting for the platform." />
        <ListSkeleton rows={4} />
      </div>
    )
  }

  if (settingsQuery.isError || !settings) {
    return (
      <div className="space-y-6">
        <PageHeader title="Admin settings" description="Fees, withdrawal rules, security and reporting for the platform." />
        <SettingsSection title="Platform settings">
          <ErrorState
            title="We couldn’t load platform settings"
            description={settingsQuery.error?.message ?? 'Something went wrong while fetching this information.'}
            onRetry={() => void settingsQuery.refetch()}
          />
        </SettingsSection>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Admin settings"
        description="Fees, withdrawal rules, security and reporting for the platform. Every write is PIN-confirmed and audited."
        actions={
          dirty ? (
            <Button variant="secondary" size="md" className="min-h-11" isDisabled={isSaving} onPress={resetDraft}>
              Discard changes
            </Button>
          ) : undefined
        }
      />

      {conflict ? (
        <SettingsSection title="Settings changed elsewhere">
          <ErrorState
            title="Another admin saved new values while you were editing"
            description="Your changes were rejected to avoid silently overwriting something newer. Review the live values and re-apply if you still want to."
            retryLabel="Review latest values"
            isRetrying={false}
            onRetry={acceptConflict}
          />
        </SettingsSection>
      ) : null}

      <Card
        padding="md"
        className="space-y-4"
        aria-label="Platform overview"
      >
        <dl className="grid gap-3 rounded-xl border border-border bg-surface-secondary p-4 text-sm leading-5 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted">Currency</dt>
            <dd className="font-mono text-foreground">₹ INR</dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted">Config version</dt>
            <dd className="tabular-nums text-foreground">v{settings.version}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 sm:col-span-2">
            <dt className="text-muted">Last updated by</dt>
            <dd className="text-foreground">{settings.updated_by ?? '—'}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 sm:col-span-2">
            <dt className="text-muted">Last updated at</dt>
            <dd className="text-foreground">{formatDateTime(settings.updated_at)}</dd>
          </div>
        </dl>
<div className="mt-4 flex items-center justify-end gap-2">
          {sessionVerified ? <StatusPill tone="green" label="PIN session active" /> : <StatusPill tone="slate" label="Locked" />}
        </div>
      </Card>

      <SettingsSection
        title="Fees"
        description="What creators pay on each sale. Recorded at purchase time — changes apply to new purchases only."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="commission-rate"
            label="Commission rate"
            value={draft?.commission_rate ?? null}
            onChange={(value) => {
              if (value !== null) updateField('commission_rate', value)
            }}
            adornment="%"
            placeholder="e.g. 15"
            required
            description="Percent of gross kept as platform commission."
          />
          <NumberField
            id="transaction-fee-rate"
            label="Transaction fee rate"
            value={draft?.transaction_fee_rate ?? null}
            onChange={(value) => {
              if (value !== null) updateField('transaction_fee_rate', value)
            }}
            adornment="%"
            placeholder="e.g. 2"
            required
            description="Flat percent added on top for payment processing."
          />
        </div>

        {preview ? (
          <div role="status" aria-live="polite" className="rounded-xl border border-border bg-surface-secondary p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Preview — ₹1,000 sale
            </p>
            <dl className="mt-3 grid gap-2 text-sm leading-5 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Commission</dt>
                <dd className="tabular-nums text-foreground">
                  {preview.commissionRate}% · <Amount value={preview.commissionAmount} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Transaction fee</dt>
                <dd className="tabular-nums text-foreground">
                  {preview.transactionFeeRate}% · <Amount value={preview.transactionFeeAmount} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Creator keeps</dt>
                <dd className="tabular-nums text-success">
                  <Amount value={preview.creatorNet} />
                </dd>
              </div>
            </dl>
          </div>
        ) : null}

        <GroupSaveBar
          dirty={dirty}
          saving={isSaving}
          onSave={dirty ? openFeeConfirm : () => undefined}
        />
      </SettingsSection>

      <SettingsSection
        title="Withdrawals"
        description="The minimum a creator can request as a payout. Applied when a request is created."
      >
        <NumberField
          id="minimum-withdrawal"
          label="Minimum withdrawal amount"
          value={draft?.minimum_withdrawal_amount ?? null}
          onChange={(value) => {
            if (value !== null) updateField('minimum_withdrawal_amount', value)
          }}
          adornment="₹"
          inputMode="decimal"
          placeholder="e.g. 100"
          required
          description="Downwards requests below this are rejected with a clear message."
        />
        <GroupSaveBar
          dirty={dirty}
          saving={isSaving}
          onSave={() =>
            openRoundedConfirm(
              { label: 'Type APPLY WITHDRAWALS to confirm', value: 'APPLY WITHDRAWALS' },
              'Apply new minimum withdrawal?',
              <>
                The new minimum applies to withdrawal requests created from now on. Existing pending requests are not
                retroactively re-validated.
              </>,
            )
          }
        />
      </SettingsSection>

      <SettingsSection
        title="Security"
        description="Session expiry for the admin confirmation PIN. Shorter is safer; longer means fewer re-entries."
      >
        <NumberField
          id="pin-expiry"
          label="PIN session expiry"
          value={draft?.admin_pin_expiry_minutes ?? null}
          onChange={(value) => {
            if (value !== null) updateField('admin_pin_expiry_minutes', value)
          }}
          adornment="min"
          inputMode="numeric"
          placeholder="e.g. 15"
          required
          description="How long an unlocked admin session stays valid before the PIN is asked again."
        />
        <GroupSaveBar
          dirty={dirty}
          saving={isSaving}
          onSave={() =>
            openRoundedConfirm(
              { label: 'Type APPLY SECURITY to confirm', value: 'APPLY SECURITY' },
              'Apply new PIN expiry?',
              'Active sessions continue at their original expiry; new unlocks use the new value.',
            )
          }
        />
      </SettingsSection>

      <SettingsSection
        title="Reporting & billing thresholds"
        description="Inputs for the operational and profit reports. Changing these only affects future report runs."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="captured-age-hours"
            label="Captured payments age"
            value={draft?.operational_captured_age_hours ?? null}
            onChange={(value) => {
              if (value !== null) updateField('operational_captured_age_hours', value)
            }}
            adornment="hours"
            inputMode="numeric"
            placeholder="e.g. 24"
            required
            description="Max age of an unpaid, captured payment before it surfaces as an operational alert."
          />
          <NumberField
            id="approved-age-days"
            label="Approved withdrawals age"
            value={draft?.operational_approved_age_days ?? null}
            onChange={(value) => {
              if (value !== null) updateField('operational_approved_age_days', value)
            }}
            adornment="days"
            inputMode="numeric"
            placeholder="e.g. 7"
            required
            description="Max age of an approved, unpaid withdrawal before it needs attention."
          />
          <NumberField
            id="audit-retention"
            label="Audit retention"
            value={draft?.audit_retention_days ?? null}
            onChange={(value) => updateField('audit_retention_days', value)}
            adornment="days"
            inputMode="numeric"
            placeholder="Blank = keep forever"
            description="Blank keeps every audit row; a number purges rows older than that many days."
          />
          <NumberField
            id="profit-margin"
            label="Target profit margin"
            value={draft?.profit_margin_rate ?? null}
            onChange={(value) => {
              if (value !== null) updateField('profit_margin_rate', value)
            }}
            adornment="%"
            placeholder="e.g. 25"
            required
            description="Used by the profit report to flag creators whose take drifts off the target."
          />
          <NumberField
            id="razorpay-fee-rate"
            label="Default Razorpay fee"
            value={draft?.razorpay_fee_rate ?? null}
            onChange={(value) => {
              if (value !== null) updateField('razorpay_fee_rate', value)
            }}
            adornment="%"
            placeholder="e.g. 2.4"
            required
            description="Default gateway fee used to estimate profit whenever a payment has no recorded actual Razorpay fee. Recorded actuals always win."
          />
        </div>
        <GroupSaveBar
          dirty={dirty}
          saving={isSaving}
          onSave={() =>
            openRoundedConfirm(
              { label: 'Type APPLY REPORTING to confirm', value: 'APPLY REPORTING' },
              'Apply new reporting thresholds?',
              'Only future report runs use these values. Historical reports keep the configuration they ran with.',
            )
          }
        />
      </SettingsSection>

      <SettingsSection
        title="Clipping"
        description="The platform default pre-fill for a new campaign's ₹ per 1,000 valid views. Existing campaigns keep their own rate; this only fills the form."
      >
        <NumberField
          id="clip-default-rate"
          label="Default payout per 1,000 valid views"
          value={draft?.clip_default_rate_per_1k_views ?? null}
          onChange={(value) => {
            if (value !== null) updateField('clip_default_rate_per_1k_views', value)
          }}
          adornment="₹"
          inputMode="decimal"
          placeholder="e.g. 50"
          required
          description="Must stay within ₹0–₹1,000 per 1,000 views. The campaign form shows this as the platform default and still stores whatever the admin submits."
        />
        <GroupSaveBar
          dirty={dirty}
          saving={isSaving}
          onSave={() =>
            openRoundedConfirm(
              { label: 'Type APPLY CLIPPING to confirm', value: 'APPLY CLIPPING' },
              'Apply new clipping default rate?',
              'Only new campaigns pick this up as a pre-fill. Campaigns already published keep the rate they were created with.',
            )
          }
        />
      </SettingsSection>

      <AdminsSection />

      <AdminPinPanel />

      <ConfirmDialog
        isOpen={confirm !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setConfirm(null)
          else if (confirm) setConfirm({ ...confirm })
        }}
        title={confirm?.title ?? 'Confirm change'}
        description={confirm?.description}
        confirmLabel="Yes, apply change"
        isPending={isSaving}
        confirmType={confirm?.type}
        onConfirm={() => confirm?.onConfirm()}
      />
    </div>
  )
}

function AdminsSection() {
  const admins = useAdminCreators('', 'all', 'admin', 0)
  const navigate = useNavigate()

  return (
    <SettingsSection
      title="Admins"
      description="People who can confirm sensitive actions and change these settings. Roles are managed from the Creators page."
    >
      {admins.isLoading ? (
        <ListSkeleton rows={2} />
      ) : admins.isError || !admins.data ? (
        <ErrorState
          title="We couldn’t load the admin list"
          description={admins.error?.message ?? 'Something went wrong while fetching this information.'}
          onRetry={() => void admins.refetch()}
        />
      ) : (
        <ul className="divide-y divide-separator">
          {admins.data.rows.map((admin) => (
            <li key={admin.id} className="flex items-center gap-4 py-3">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-sm font-semibold text-muted">
                {admin.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium leading-5 text-foreground">{admin.name}</p>
                <p className="truncate text-xs leading-4 text-muted">{admin.email}</p>
              </div>
              <div className="ml-auto shrink-0">
                <StatusPill tone={admin.is_suspended ? 'red' : 'green'} label={admin.is_suspended ? 'Suspended' : 'Active'} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end border-t border-separator pt-4">
        <Button
          variant="secondary"
          className="min-h-11"
          onPress={() => navigate('/admin?view=creators')}
        >
          Manage admins
          <ExternalLink className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </SettingsSection>
  )
}