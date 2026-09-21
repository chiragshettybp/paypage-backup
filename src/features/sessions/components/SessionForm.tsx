import { useState, type ReactNode } from 'react'
import { Button } from '@heroui/react'
import { FormField } from '../../../components/ui/FormField'
import { TextareaField } from '../../../components/ui/TextareaField'
import { SESSION_LIMITS } from '../../../lib/constants'
import {
  validateSessionForm,
  type SessionFormErrors,
  type SessionFormValues,
} from '../lib/sessionForm'

interface SessionFormProps {
  initialValues: SessionFormValues
  onSubmit: (values: SessionFormValues) => void
  isSubmitting: boolean
  submitLabel: string
  extraActions?: ReactNode
  onCancel?: () => void
}

export function SessionForm({
  initialValues,
  onSubmit,
  isSubmitting,
  submitLabel,
  extraActions,
  onCancel,
}: SessionFormProps) {
  const [values, setValues] = useState<SessionFormValues>(initialValues)
  const [errors, setErrors] = useState<SessionFormErrors>({})

  function patch(next: Partial<SessionFormValues>) {
    setValues((current) => ({ ...current, ...next }))
    setErrors((current) => {
      if (Object.keys(current).length === 0) return current
      const cleared = { ...current }
      for (const key of Object.keys(next) as (keyof SessionFormErrors)[]) delete cleared[key]
      return cleared
    })
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const nextErrors = validateSessionForm(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    onSubmit(values)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div className="space-y-5 rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-6">
        <FormField
          id="session-title"
          label="Title"
          value={values.title}
          onChange={(value) => patch({ title: value })}
          error={errors.title}
          placeholder="e.g. 30 min coding call"
          maxLength={SESSION_LIMITS.title}
          required
        />
        <TextareaField
          id="session-description"
          label="Description"
          value={values.description}
          onChange={(value) => patch({ description: value })}
          error={errors.description}
          placeholder="What you’ll cover, who it’s for, and how it works."
          maxLength={SESSION_LIMITS.description}
          rows={5}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField
            id="session-duration"
            label="Duration (minutes)"
            value={values.duration_minutes}
            onChange={(value) => patch({ duration_minutes: value })}
            error={errors.duration_minutes}
            placeholder="30"
            inputMode="numeric"
            required
          />
          <FormField
            id="session-price"
            label="Price (₹)"
            value={values.price}
            onChange={(value) => patch({ price: value })}
            error={errors.price}
            placeholder="499"
            inputMode="decimal"
            required
          />
        </div>
        <p className="text-xs leading-4 text-muted">
          Slots are generated in increments of this duration when you add availability.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="min-h-11" isPending={isSubmitting}>
          {submitLabel}
        </Button>
        {extraActions}
        {onCancel ? (
          <Button type="button" variant="secondary" className="min-h-11" isDisabled={isSubmitting} onPress={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  )
}
