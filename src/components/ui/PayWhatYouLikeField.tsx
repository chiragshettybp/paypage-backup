import { useEffect, useId, useRef, useState } from 'react'
import { FormField } from './FormField'
import { formatInrWhole } from '../../lib/format'
import {
  getMinimumPrice,
  getSuggestedPrice,
  payWhatYouLikePresets,
  toMoneyInput,
  type PricingConfig,
} from '../../lib/pricing'
import { cn } from '../../lib/utils'

interface PayWhatYouLikeFieldProps {
  config: PricingConfig
  /** The customer's chosen amount, as editable text. '' = nothing chosen yet. */
  value: string
  onChange: (value: string) => void
  error?: string | null
  isDisabled?: boolean
  className?: string
}

const TILE_BASE =
  'transition-standard relative flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold tabular-nums focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus motion-reduce:transform-none'

const TILE_OFF = 'border-border bg-surface text-foreground hover:bg-surface-secondary'
const TILE_ON = 'border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600'
const TILE_RECOMMENDED_OFF = 'border-brand-300 bg-brand-50/60 text-brand-900 hover:bg-brand-50'

/**
 * The customer-side "pay what you like" picker, used by both products and
 * sessions.
 *
 * Presets are generated from the creator's minimum/suggested price (never
 * hardcoded amounts), the suggestion is always offered and marked
 * recommended, and an "Other" option accepts any amount at or above the floor.
 * The typed value is only a hint: the server re-resolves the charge.
 */
export function PayWhatYouLikeField({
  config,
  value,
  onChange,
  error,
  isDisabled = false,
  className,
}: PayWhatYouLikeFieldProps) {
  const uid = useId()
  const otherRef = useRef<HTMLDivElement>(null)
  const presets = payWhatYouLikePresets(config)
  const minimum = getMinimumPrice(config)
  const suggested = getSuggestedPrice(config)

  const trimmed = value.trim()
  const selectedPreset = presets.find((preset) => toMoneyInput(preset.amount) === trimmed) ?? null

  // Opening "Other" is a click intent that can exist before anything is typed,
  // so it is tracked explicitly. Any non-preset non-empty value (e.g. restored
  // from state) also implies the field is open.
  const [otherOpen, setOtherOpen] = useState(false)
  const otherSelected = otherOpen || (trimmed !== '' && selectedPreset === null)

  // Selecting "Other" must move the caret into the field it revealed.
  useEffect(() => {
    if (!otherSelected) return
    otherRef.current?.querySelector('input')?.focus()
  }, [otherSelected])

  return (
    <fieldset className={cn('space-y-3', className)} disabled={isDisabled}>
      <legend className="text-sm font-medium leading-5 text-foreground">Choose what to pay</legend>

      <div
        role="radiogroup"
        aria-label="Payment amount"
        aria-describedby={error ? `${uid}-error` : undefined}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        {presets.map((preset) => {
          const id = `${uid}-preset-${toMoneyInput(preset.amount)}`
          const checked = selectedPreset?.amount === preset.amount
          const recommended = preset.recommended && suggested !== null && preset.amount === suggested
          return (
            <label
              key={preset.amount}
              htmlFor={id}
              className={cn(
                TILE_BASE,
                checked ? TILE_ON : recommended ? TILE_RECOMMENDED_OFF : TILE_OFF,
                isDisabled && 'cursor-not-allowed opacity-60',
                recommended && !checked && 'ring-1 ring-brand-300',
              )}
            >
              <input
                id={id}
                type="radio"
                name={`${uid}-amount`}
                checked={checked}
                disabled={isDisabled}
                onChange={() => {
                  setOtherOpen(false)
                  onChange(toMoneyInput(preset.amount))
                }}
                className="sr-only"
              />
              <span>{formatInrWhole(preset.amount)}</span>
              {recommended ? (
                <span className="rounded-full bg-brand-700 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                  Recommended
                </span>
              ) : null}
            </label>
          )
        })}

        <label
          htmlFor={`${uid}-other`}
          className={cn(
            TILE_BASE,
            otherSelected ? TILE_ON : TILE_OFF,
            isDisabled && 'cursor-not-allowed opacity-60',
          )}
        >
          <input
            id={`${uid}-other`}
            type="radio"
            name={`${uid}-amount`}
            checked={otherSelected}
            disabled={isDisabled}
            onChange={() => setOtherOpen(true)}
            className="sr-only"
          />
          <span>Other amount</span>
        </label>
      </div>

      {otherSelected ? (
        <div ref={otherRef}>
          <FormField
            id={`${uid}-other-amount`}
            label="Amount (₹)"
            value={trimmed}
            onChange={(next) => onChange(next)}
            placeholder="149"
            inputMode="decimal"
            isDisabled={isDisabled}
            description={
              minimum === 0 ? 'Any amount, including ₹0.' : `Must be at least ${formatInrWhole(minimum)}.`
            }
          />
        </div>
      ) : null}

      {!otherSelected && minimum > 0 ? (
        <p className="text-xs text-muted">
          Pay {formatInrWhole(minimum)} or more. Every amount above the minimum is welcome.
        </p>
      ) : null}

      {error ? (
        <p id={`${uid}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}
