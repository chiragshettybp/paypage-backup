import { Check } from 'lucide-react'
import { cn } from '../../../lib/utils'

const STEPS = [
  { id: 1, label: 'Profile' },
  { id: 2, label: 'Username' },
  { id: 3, label: 'PayPage' },
  { id: 4, label: 'Finish' },
]

export function OnboardingStepper({ current, total = STEPS.length }: { current: number; total?: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Onboarding progress">
      {STEPS.slice(0, total).map((step, index) => {
        const complete = current > step.id
        const active = current === step.id
        return (
          <li key={step.id} className="flex flex-1 items-center gap-2">
            <span
              aria-current={active ? 'step' : undefined}
              className={cn(
                'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                complete
                  ? 'bg-success text-success-foreground'
                  : active
                  ? 'bg-accent text-accent-foreground'
                  : 'bg-surface-secondary text-muted',
              )}
            >
              {complete ? <Check className="size-3.5" aria-hidden="true" /> : step.id}
            </span>
            <span
              className={cn(
                'hidden text-xs font-medium leading-4 sm:inline',
                active ? 'text-foreground' : 'text-muted',
              )}
            >
              {step.label}
            </span>
            {index < Math.min(STEPS.length, total) - 1 ? (
              <span
                aria-hidden="true"
                className={cn(
                  'h-0.5 flex-1 rounded-full transition-colors',
                  complete ? 'bg-success' : 'bg-border',
                )}
              />
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
