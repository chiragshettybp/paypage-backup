import type { ReactNode } from 'react'
import { Input, Label, TextField } from '@heroui/react'
import { cn } from '../../lib/utils'

export interface FormFieldProps {
  id?: string
  name?: string
  label: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  /** 'date' / 'number' are here for the forms that need a native picker or a
   *  numeric keypad; both render through the same Input as every other type. */
  type?: 'text' | 'email' | 'tel' | 'password' | 'url' | 'search' | 'date' | 'number'
  error?: string | null
  description?: ReactNode
  placeholder?: string
  autoComplete?: string
  autoFocus?: boolean
  inputMode?: 'text' | 'email' | 'tel' | 'numeric' | 'decimal' | 'url' | 'search' | 'none'
  maxLength?: number
  required?: boolean
  isDisabled?: boolean
  fullWidth?: boolean
  endAdornment?: ReactNode
  className?: string
  'aria-label'?: string
}

export function FormField({
  id,
  name,
  label,
  value,
  onChange,
  onBlur,
  type = 'text',
  error,
  description,
  placeholder,
  autoComplete,
  autoFocus,
  inputMode,
  maxLength,
  required = false,
  isDisabled = false,
  fullWidth = true,
  endAdornment,
  className,
  'aria-label': ariaLabel,
}: FormFieldProps) {
  const errorId = id ? `${id}-error` : undefined

  return (
    <TextField
      id={id}
      name={name}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      type={type}
      isInvalid={Boolean(error)}
      isRequired={required}
      isDisabled={isDisabled}
      fullWidth={fullWidth}
      className={className}
    >
      {/* HeroUI's stylesheet appends its own `::after` asterisk to any
          `[data-required] > .label` — i.e. a Label that is a direct child of
          the required TextField. Every field in this app renders the required
          indicator itself (the conditional span below), so the Label is
          wrapped to keep that as the single source; without the wrapper the
          label rendered `**`. */}
      <div className="flex">
        <Label className="text-sm font-medium leading-5 text-foreground">
          {label}
          {required ? (
            <span className="text-danger" aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
        </Label>
      </div>
      <div className="relative">
        <Input
          aria-label={ariaLabel}
          aria-describedby={error ? errorId : undefined}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          inputMode={inputMode}
          maxLength={maxLength}
          className={cn(endAdornment ? 'pr-10' : undefined)}
        />
        {endAdornment ? (
          <div className="absolute inset-y-0 right-0 flex items-center pr-1.5">{endAdornment}</div>
        ) : null}
      </div>
      {description && !error ? <p className="mt-1.5 text-xs leading-4 text-muted">{description}</p> : null}
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium leading-4 text-danger">
          {error}
        </p>
      ) : null}
    </TextField>
  )
}
