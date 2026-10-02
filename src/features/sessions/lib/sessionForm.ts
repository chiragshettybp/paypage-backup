import { SESSION_LIMITS } from '../../../lib/constants'
import type { PricingErrors, PricingType } from '../../../lib/pricing'
import { toMoneyInput, toPricingConfig } from '../../../lib/pricing'
import type { SessionStatus } from '../../../lib/types'
import type { StatusTone } from '../../../components/ui/StatusPill'
import { toFormPricingConfig, validatePricingFields } from '../../products/lib/productForm'

export interface SessionFormValues {
  title: string
  description: string
  duration_minutes: string
  /** The pricing mode and its amounts, all as editable text. */
  pricing_type: string
  fixed_price: string
  minimum_price: string
  suggested_price: string
}

export type SessionFormErrors = Partial<Record<'title' | 'description' | 'duration_minutes', string>> &
  PricingErrors

export const EMPTY_SESSION_FORM: SessionFormValues = {
  title: '',
  description: '',
  duration_minutes: '30',
  pricing_type: 'fixed',
  fixed_price: '',
  minimum_price: '',
  suggested_price: '',
}

export const SESSION_STATUS_META: Record<SessionStatus, { label: string; tone: StatusTone }> = {
  inactive: { label: 'Inactive', tone: 'slate' },
  active: { label: 'Active', tone: 'green' },
  archived: { label: 'Archived', tone: 'amber' },
}

export function parseDuration(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  if (!Number.isFinite(value)) return null
  return value
}

export function validateSessionForm(values: SessionFormValues): SessionFormErrors {
  const errors: SessionFormErrors = {}

  const title = values.title.trim()
  if (!title) errors.title = 'A title is required.'
  else if (title.length < SESSION_LIMITS.titleMin)
    errors.title = `Use at least ${SESSION_LIMITS.titleMin} characters.`
  else if (title.length > SESSION_LIMITS.title)
    errors.title = `Keep the title under ${SESSION_LIMITS.title} characters.`

  if (values.description.length > SESSION_LIMITS.description)
    errors.description = `Keep the description under ${SESSION_LIMITS.description} characters.`

  const duration = parseDuration(values.duration_minutes)
  if (!values.duration_minutes.trim()) errors.duration_minutes = 'A duration is required.'
  else if (duration === null) errors.duration_minutes = 'Enter a whole number of minutes.'
  else if (duration < SESSION_LIMITS.durationMin)
    errors.duration_minutes = `Minimum duration is ${SESSION_LIMITS.durationMin} minutes.`
  else if (duration > SESSION_LIMITS.durationMax)
    errors.duration_minutes = `Maximum duration is ${SESSION_LIMITS.durationMax} minutes.`

  // Identical pricing rules to products, via the shared helper.
  Object.assign(errors, validatePricingFields(values))

  return errors
}

export interface SessionPayload {
  title: string
  description: string
  duration_minutes: number
  price: number
  pricing_type: PricingType
  minimum_price: number | null
  suggested_price: number | null
}

export function toSessionPayload(values: SessionFormValues): SessionPayload {
  const config = toFormPricingConfig(values)
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    duration_minutes: parseDuration(values.duration_minutes) ?? 0,
    // `price` stays the canonical fixed amount; the database CHECK forces 0 for
    // customer_decides, and `toPricingConfig` normalises it away on the way in.
    price: config.fixedPrice,
    pricing_type: config.type,
    minimum_price: config.type === 'customer_decides' ? config.minimumPrice : null,
    suggested_price: config.type === 'customer_decides' ? config.suggestedPrice : null,
  }
}

export function sessionToFormValues(session: {
  title: string
  description: string | null
  duration_minutes: number
  price: number
  pricing_type?: PricingType | string | null
  minimum_price?: number | null
  suggested_price?: number | null
}): SessionFormValues {
  const config = toPricingConfig(session)
  return {
    title: session.title,
    description: session.description ?? '',
    duration_minutes: String(session.duration_minutes ?? ''),
    pricing_type: config.type,
    fixed_price: config.type === 'fixed' ? toMoneyInput(config.fixedPrice) : '',
    minimum_price: config.type === 'customer_decides' ? toMoneyInput(config.minimumPrice) : '',
    suggested_price:
      config.type === 'customer_decides' && config.suggestedPrice !== null
        ? toMoneyInput(config.suggestedPrice)
        : '',
  }
}
