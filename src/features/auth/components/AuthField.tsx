import { useState, type ReactNode } from 'react'
import { Eye, EyeOff, X } from 'lucide-react'
import { cn } from '../../../lib/utils'

type InputType = 'text' | 'email' | 'tel' | 'password' | 'url' | 'search'

export interface AuthFieldProps {
  id?: string
  name?: string
  label: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  type?: InputType
  error?: string | null
  description?: ReactNode
  labelAction?: ReactNode
  badge?: ReactNode
  leadingIcon?: ReactNode
  endDecorator?: ReactNode
  prefix?: string
  placeholder?: string
  autoComplete?: string
  autoFocus?: boolean
  inputMode?: 'text' | 'email' | 'tel' | 'numeric' | 'decimal' | 'url' | 'search' | 'none'
  maxLength?: number
  required?: boolean
  isDisabled?: boolean
  showClear?: boolean
  onClear?: () => void
  className?: string
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send'
  autoCapitalize?: string
  autoCorrect?: string
  spellCheck?: boolean
  'aria-label'?: string
}

export function AuthField({
  id,
  name,
  label,
  value,
  onChange,
  onBlur,
  type = 'text',
  error,
  description,
  labelAction,
  badge,
  leadingIcon,
  endDecorator,
  prefix,
  placeholder,
  autoComplete,
  autoFocus,
  inputMode,
  maxLength,
  required = false,
  isDisabled = false,
  showClear = false,
  onClear,
  className,
  enterKeyHint,
  autoCapitalize,
  autoCorrect,
  spellCheck,
  'aria-label': ariaLabel,
}: AuthFieldProps) {
  const errorId = id ? `${id}-error` : undefined
  const descriptionId = id ? `${id}-description` : undefined
  const describedBy = error ? errorId : description ? descriptionId : undefined
  const hasTrailing = showClear && value.length > 0 && !isDisabled

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between gap-2 px-0.5">
        <label
          htmlFor={id}
          className="text-sm font-medium leading-5 text-foreground"
        >
          {label}
          {required ? (
            <span className="text-danger" aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
        </label>
        {badge}
        {labelAction}
      </div>

      <div
        className={cn(
          'relative flex h-12 items-center rounded-xl border bg-surface-secondary px-4 transition-[background-color,border-color,box-shadow] duration-[var(--motion-fast)] ease-[var(--motion-ease)]',
          'focus-within:border-focus focus-within:bg-surface focus-within:ring-2 focus-within:ring-focus/30 focus-within:outline-none',
          error ? 'border-danger/70' : 'border-border',
          isDisabled && 'opacity-60',
        )}
      >
        {leadingIcon ? (
          <span
            className="pointer-events-none mr-2.5 flex shrink-0 items-center text-muted [&>svg]:size-5"
            aria-hidden="true"
          >
            {leadingIcon}
          </span>
        ) : null}
        {prefix ? (
          <span className="mr-2 shrink-0 select-none text-sm font-semibold text-foreground">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          name={name}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          inputMode={inputMode}
          enterKeyHint={enterKeyHint}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          spellCheck={spellCheck}
          maxLength={maxLength}
          required={required}
          disabled={isDisabled}
          aria-label={ariaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="h-full w-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm font-medium text-foreground outline-none placeholder:font-normal placeholder:text-muted/70 focus:outline-none focus:ring-0"
        />
        {endDecorator ? (
          <span className="ml-2 flex shrink-0 items-center">{endDecorator}</span>
        ) : null}
        {hasTrailing ? (
          <button
            type="button"
            onClick={onClear}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-[var(--motion-fast)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      {description && !error ? (
        <p id={descriptionId} className="px-0.5 text-xs leading-4 text-muted">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="px-0.5 text-xs font-medium leading-4 text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

type AuthPasswordFieldProps = Omit<AuthFieldProps, 'type'>

export function AuthPasswordField({ autoComplete = 'current-password', ...props }: AuthPasswordFieldProps) {
  const [visible, setVisible] = useState(false)

  return (
    <AuthField
      {...props}
      type={visible ? 'text' : 'password'}
      autoComplete={autoComplete}
      endDecorator={
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="inline-flex size-11 items-center justify-center rounded-lg text-muted transition-colors duration-[var(--motion-fast)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      }
    />
  )
}
