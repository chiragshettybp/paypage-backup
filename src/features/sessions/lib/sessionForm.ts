import { SESSION_LIMITS } from '../../../lib/constants'
import type { SessionStatus } from '../../../lib/types'
import type { StatusTone } from '../../../components/ui/StatusPill'
import { parsePrice } from '../../products/lib/productForm'

export interface SessionFormValues {
  title: string
  description: string
  duration_minutes: string
  price: string
}

export type SessionFormErrors = Partial<Record<'title' | 'description' | 'duration_minutes' | 'price', string>>

export const EMPTY_SESSION_FORM: SessionFormValues = {
  title: '',
  description: '',
  duration_minutes: '30',
  price: '',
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

  const price = parsePrice(values.price)
  if (!values.price.trim()) errors.price = 'A price is required.'
  else if (price === null) errors.price = 'Enter a valid amount (up to 2 decimals).'
  else if (price <= 0) errors.price = 'Price must be greater than ₹0.'
  else if (price > SESSION_LIMITS.maxPrice)
    errors.price = `Price can’t exceed ₹${SESSION_LIMITS.maxPrice.toLocaleString('en-IN')}.`

  return errors
}

export interface SessionPayload {
  title: string
  description: string
  duration_minutes: number
  price: number
}

export function toSessionPayload(values: SessionFormValues): SessionPayload {
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    duration_minutes: parseDuration(values.duration_minutes) ?? 0,
    price: parsePrice(values.price) ?? 0,
  }
}

export function sessionToFormValues(session: {
  title: string
  description: string | null
  duration_minutes: number
  price: number
}): SessionFormValues {
  return {
    title: session.title,
    description: session.description ?? '',
    duration_minutes: String(session.duration_minutes ?? ''),
    price: String(session.price ?? ''),
  }
}
