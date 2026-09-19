import { cn } from '../../../lib/utils'
import { passwordStrength } from '../../../lib/validators'

const CONFIG = {
  weak: { label: 'Weak', segments: 1, bar: 'bg-danger', text: 'text-danger' },
  medium: { label: 'Fair', segments: 2, bar: 'bg-warning', text: 'text-warning' },
  strong: { label: 'Strong', segments: 4, bar: 'bg-success', text: 'text-success' },
} as const

export function StrengthMeter({ password }: { password: string }) {
  const strength = passwordStrength(password)
  const config = strength === 'none' ? null : CONFIG[strength]
  const segments = config?.segments ?? 0

  return (
    <div className="mt-2">
      <div className="flex gap-1.5" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              index < segments && config ? config.bar : 'bg-surface-secondary',
            )}
          />
        ))}
      </div>
      <p
        className={cn('mt-1 text-xs font-medium', config ? config.text : 'text-muted')}
        aria-live="polite"
      >
        Password strength: {config ? config.label : 'None'}
      </p>
    </div>
  )
}
