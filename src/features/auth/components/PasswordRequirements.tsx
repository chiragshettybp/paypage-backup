import { CheckCircle2, Circle } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { PASSWORD_RULES, passwordChecks } from '../../../lib/validators'

const SHORT_LABELS: Record<string, string> = {
  min: '8+ characters',
  lower: 'One lowercase letter',
  upper: 'One uppercase letter',
  digit: 'One number',
  symbol: 'One symbol',
}

export function PasswordRequirements({ password }: { password: string }) {
  const checks = passwordChecks(password)

  return (
    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5" aria-live="polite">
      {PASSWORD_RULES.map((rule) => {
        const met = checks[rule.key]
        return (
          <li
            key={rule.key}
            className={cn('flex items-center gap-1.5 text-xs', met ? 'text-success' : 'text-muted')}
          >
            {met ? (
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Circle className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span title={rule.label}>{SHORT_LABELS[rule.key] ?? rule.label}</span>
          </li>
        )
      })}
    </ul>
  )
}
