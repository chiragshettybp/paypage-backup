import { useId } from 'react'
import { FormField } from './FormField'
import {
  PRICING_TYPE_HINT,
  PRICING_TYPES,
  PRICING_TYPE_LABEL,
  getMinimumPrice,
  toAmount,
  toPricingConfig,
  type PricingErrors,
  type PricingType,
} from '../../lib/pricing'
import { cn } from '../../lib/utils'

/** The editable pricing strings shared by the product and session forms. */
export interface PricingFieldValues {
  pricing_type: string
  fixed_price: string
  minimum_price: string
  suggested_price: string
}

interface PricingFieldsProps {
  values: PricingFieldValues
  onChange: (patch: Partial<PricingFieldValues>) => void
  errors: PricingErrors
  /** Inclusive upper bound in rupees, mirroring the server-side cap. */
  maxAmount?: number
  isDisabled?: boolean
  className?: string
}

const RADIO_CARD_BASE =
  'transition-standard relative flex min-h-11 cursor-pointer flex-1 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus motion-reduce:transform-none'

const RADIO_CARD_OFF = 'border-border bg-surface hover:bg-surface-secondary'
const RADIO_CARD_ON = 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'

/**
 * The ONE pricing editor used by both the Digital Product and 1:1 Session
 * creator forms.
 *
 * It only ever edits strings — the form mappers run them through
 * `pricingConfigFromStrings`, and the database re-validates every rule on save,
 * so this component cannot be the source of an invalid price.
 */
export function PricingFields({
  values,
  onChange,
  errors,
  maxAmount,
  isDisabled = false,
  className,
}: PricingFieldsProps) {
  const uid = useId()
  const name = `${uid}-pricing-type`
  const type: PricingType = values.pricing_type === 'customer_decides' ? 'customer_decides' : 'fixed'

  // Used only for the inline "what this will do" preview; validation is owned
  // by validatePricingConfig on the form side.
  const preview = toPricingConfig({
    pricing_type: type,
    price: values.fixed_price,
    minimum_price: values.minimum_price,
    suggested_price: values.suggested_price,
  })
  const floor = toAmount(getMinimumPrice(preview))
  const isFreeFixed = type === 'fixed' && floor === 0

  return (
    <fieldset className={cn('space-y-4', className)} disabled={isDisabled}>
      <legend className="mb-2 text-sm font-medium leading-5 text-foreground">Pricing</legend>

      <div className="flex flex-col gap-2 sm:flex-row" role="radiogroup" aria-label="Pricing type">
        {PRICING_TYPES.map((option) => {
          const checked = type === option
          const id = `${uid}-${option}`
          return (
            <label
              key={option}
              htmlFor={id}
              className={cn(RADIO_CARD_BASE, checked ? RADIO_CARD_ON : RADIO_CARD_OFF, isDisabled && 'cursor-not-allowed opacity-60')}
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={option}
                checked={checked}
                disabled={isDisabled}
                onChange={() => onChange({ pricing_type: option })}
                className="mt-0.5 size-4 shrink-0 accent-brand-700 outline-none"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground">{PRICING_TYPE_LABEL[option]}</span>
                <span className="block text-xs text-muted">{PRICING_TYPE_HINT[option]}</span>
              </span>
            </label>
          )
        })}
      </div>
      {errors.pricing_type ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {errors.pricing_type}
        </p>
      ) : null}

      {type === 'fixed' ? (
        <FormField
          id={`${uid}-fixed-price`}
          name="fixed_price"
          label="Price (₹)"
          value={values.fixed_price}
          onChange={(value) => onChange({ fixed_price: value })}
          error={errors.fixed_price}
          description={
            isFreeFixed
              ? 'Free — customers get instant access with no payment step.'
              : 'Customers pay exactly this amount at checkout.'
          }
          placeholder="299"
          inputMode="decimal"
          isDisabled={isDisabled}
        />
      ) : (
        <div className="space-y-4">
          <FormField
            id={`${uid}-minimum-price`}
            name="minimum_price"
            label="Minimum price (₹)"
            value={values.minimum_price}
            onChange={(value) => onChange({ minimum_price: value })}
            error={errors.minimum_price}
            description={
              floor === 0
                ? 'Customers may pay any amount, including ₹0.'
                : `Customers pay any amount from this figure.`
            }
            placeholder="199"
            inputMode="decimal"
            isDisabled={isDisabled}
          />
          <FormField
            id={`${uid}-suggested-price`}
            name="suggested_price"
            label="Suggested price (₹)"
            value={values.suggested_price}
            onChange={(value) => onChange({ suggested_price: value })}
            error={errors.suggested_price}
            description="Optional. Highlighted as the recommended amount on your storefront."
            placeholder="299"
            inputMode="decimal"
            isDisabled={isDisabled}
          />
        </div>
      )}

      {maxAmount !== undefined ? (
        <p className="text-xs text-muted">
          Prices are capped at ₹{maxAmount.toLocaleString('en-IN')}.
        </p>
      ) : null}
    </fieldset>
  )
}
