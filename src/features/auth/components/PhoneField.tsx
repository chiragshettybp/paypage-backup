import { CheckCircle2 } from 'lucide-react'
import { AuthField } from './AuthField'
import { FieldBadge } from './FieldBadge'

interface PhoneFieldProps {
  id?: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  error?: string | null
  label?: string
  required?: boolean
  autoFocus?: boolean
}

export function PhoneField({
  id,
  value,
  onChange,
  onBlur,
  error,
  label = 'Mobile number',
  required = true,
  autoFocus,
}: PhoneFieldProps) {
  const digits = value.replace(/\D/g, '')

  let badge = null
  if (digits.length > 0 && !/^[6-9]/.test(digits)) {
    badge = <FieldBadge tone="danger">Must start with 6-9</FieldBadge>
  } else if (digits.length > 0 && digits.length < 10) {
    badge = <FieldBadge tone="neutral">{10 - digits.length} digits left</FieldBadge>
  } else if (digits.length === 10) {
    badge = (
      <FieldBadge tone="success">
        <CheckCircle2 className="size-3" aria-hidden="true" /> Valid
      </FieldBadge>
    )
  }

  return (
    <AuthField
      id={id}
      label={label}
      value={value}
      onChange={(next) => onChange(next.replace(/\D/g, '').slice(0, 10))}
      onBlur={onBlur}
      error={error}
      description="10-digit Indian mobile number for payments and support."
      badge={badge}
      prefix="+91"
      placeholder="9876543210"
      autoComplete="tel-national"
      inputMode="numeric"
      type="tel"
      maxLength={10}
      required={required}
      autoFocus={autoFocus}
    />
  )
}
