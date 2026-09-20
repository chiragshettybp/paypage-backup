import type { ReactNode } from 'react'
import { Label, TextArea, TextField } from '@heroui/react'

export interface TextareaFieldProps {
  id?: string
  name?: string
  label: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  error?: string | null
  description?: ReactNode
  placeholder?: string
  maxLength?: number
  rows?: number
  required?: boolean
  isDisabled?: boolean
  fullWidth?: boolean
  className?: string
  'aria-label'?: string
}

export function TextareaField({
  id,
  name,
  label,
  value,
  onChange,
  onBlur,
  error,
  description,
  placeholder,
  maxLength,
  rows = 4,
  required = false,
  isDisabled = false,
  fullWidth = true,
  className,
  'aria-label': ariaLabel,
}: TextareaFieldProps) {
  const errorId = id ? `${id}-error` : undefined
  const showCount = typeof maxLength === 'number'

  return (
    <TextField
      id={id}
      name={name}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      isInvalid={Boolean(error)}
      isRequired={required}
      isDisabled={isDisabled}
      fullWidth={fullWidth}
      className={className}
    >
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-sm font-medium leading-5 text-foreground">
          {label}
          {required ? (
            <span className="text-danger" aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
        </Label>
        {showCount ? (
          <span className="text-xs tabular-nums leading-4 text-muted" aria-hidden="true">
            {value.length}/{maxLength}
          </span>
        ) : null}
      </div>
      <TextArea
        aria-label={ariaLabel}
        aria-describedby={error ? errorId : undefined}
        placeholder={placeholder}
        maxLength={maxLength}
        rows={rows}
      />
      {description && !error ? <p className="mt-1.5 text-xs leading-4 text-muted">{description}</p> : null}
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium leading-4 text-danger">
          {error}
        </p>
      ) : null}
    </TextField>
  )
}
