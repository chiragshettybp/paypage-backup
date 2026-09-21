import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { AuthField } from './AuthField'
import { FieldBadge } from './FieldBadge'
import type { UsernameAvailabilityState } from '../hooks/useUsernameAvailable'

interface UsernameFieldProps {
  id?: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  availability: UsernameAvailabilityState
  error?: string | null
  label?: string
  required?: boolean
  autoFocus?: boolean
}

export function UsernameField({
  id,
  value,
  onChange,
  onBlur,
  availability,
  error,
  label = 'Username',
  required = true,
  autoFocus,
}: UsernameFieldProps) {
  const derivedError =
    error ??
    (availability.status === 'invalid' ||
    availability.status === 'unavailable' ||
    availability.status === 'error'
      ? availability.message
      : null)

  let badge = null
  if (availability.status === 'checking') {
    badge = (
      <FieldBadge tone="neutral">
        <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Checking
      </FieldBadge>
    )
  } else if (availability.status === 'available') {
    badge = (
      <FieldBadge tone="success">
        <CheckCircle2 className="size-3" aria-hidden="true" /> Available
      </FieldBadge>
    )
  } else if (derivedError) {
    badge = (
      <FieldBadge tone="danger">
        <XCircle className="size-3" aria-hidden="true" /> Unavailable
      </FieldBadge>
    )
  }

  const description = derivedError
    ? undefined
    : availability.status === 'available'
      ? (availability.message ?? undefined)
      : '3–20 characters. Start with a letter; lowercase letters, numbers and single underscores.'

  return (
    <AuthField
      id={id}
      label={label}
      value={value}
      onChange={(next) => onChange(next.replace(/\s/g, '').toLowerCase())}
      onBlur={onBlur}
      error={derivedError}
      description={description}
      badge={badge}
      prefix="@"
      placeholder="yourname"
      autoComplete="username"
      inputMode="text"
      enterKeyHint="next"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      maxLength={20}
      required={required}
      autoFocus={autoFocus}
    />
  )
}
