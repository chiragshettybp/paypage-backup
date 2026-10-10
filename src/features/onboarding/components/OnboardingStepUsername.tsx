import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { errorMessage } from '../../../lib/validators'
import { AuthField } from '../../../features/auth/components/AuthField'
import { useUsernameAvailable, type UsernameAvailabilityState } from '../../auth/hooks/useUsernameAvailable'
import { useUpdateUsername } from '../../profile/hooks/useProfileMutations'
import { generateUsernameSuggestions } from '../../../lib/validators'

interface OnboardingStepUsernameProps {
  onBack: () => void
  onNext: () => void
}

export function OnboardingStepUsername({ onBack, onNext }: OnboardingStepUsernameProps) {
  const { profile } = useAuth()
  const updateUsername = useUpdateUsername()
  const [username, setUsername] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [usernameError, setUsernameError] = useState<string | null>(null)
  const [checked, setChecked] = useState<Record<string, UsernameAvailabilityState>>({})

  const availability = useUsernameAvailable(username, { excludeId: profile?.id, enabled: true })
  const usernameOk = username.trim().length >= 3 && availability.status === 'available'
  const pending = updateUsername.isPending

  useEffect(() => {
    if (profile?.name && !username) {
      const generated = generateUsernameSuggestions(profile.name, 5)
      setSuggestions(generated)
      if (generated.length > 0) {
        setUsername(generated[0])
      }
    }
  }, [profile?.name, profile?.username, username])

  useEffect(() => {
    if (profile?.username && !username) {
      setUsername(profile.username)
    }
  }, [profile?.username, username])

  const checkAvailability = useCallback(async (u: string) => {
    const trimmed = u.trim().toLowerCase()
    if (trimmed.length < 3) return
    const format = generateUsernameSuggestions(trimmed, 1)
    if (format.length === 0) return
    const result = await import('../../../lib/validators').then((m) =>
      m.checkUsernameAvailability(trimmed, profile?.id)
    )
    setChecked((prev) => ({
      ...prev,
      [trimmed]: {
        status: result.available ? 'available' : 'unavailable',
        message: result.available ? `@${trimmed} is available` : 'Taken',
        available: result.available,
        normalized: trimmed,
      },
    }))
  }, [profile?.id])

  useEffect(() => {
    if (username) checkAvailability(username)
  }, [username, checkAvailability])

  const pickSuggestion = (s: string) => {
    setUsername(s)
    setUsernameError(null)
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const normalized = username.trim().toLowerCase()
    if (normalized.length < 3) {
      setUsernameError('Username must be 3-20 characters.')
      return
    }
    const format = generateUsernameSuggestions(normalized, 1)
    if (format.length === 0) {
      setUsernameError('Start with a letter. Use lowercase letters, numbers, and single underscores.')
      return
    }
    if (availability.status !== 'available') {
      setUsernameError(availability.message ?? "That username isn't available. Try another.")
      return
    }
    setUsernameError(null)
    try {
      await updateUsername.mutateAsync({ username: normalized })
      onNext()
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div className="space-y-1.5">
        <h1 className="text-xl font-bold leading-7 tracking-tight text-foreground">Choose your PayPage username</h1>
        <p className="text-sm leading-5 text-muted">
          This creates your public link: <span className="font-medium text-foreground">{typeof window !== 'undefined' ? window.location.origin : ''}/@yourname</span>
        </p>
      </div>

      {suggestions.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm text-muted">Suggestions based on your name:</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => {
              const state = checked[s]
              const isSelected = username.trim().toLowerCase() === s
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => pickSuggestion(s)}
                  disabled={pending}
                  className={[
                    'inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium leading-5 transition-colors',
                    isSelected
                      ? 'bg-accent text-accent-foreground border border-accent'
                      : 'bg-surface border border-border hover:bg-surface-secondary',
                    state?.available === false && 'opacity-50 cursor-not-allowed',
                  ].join(' ')}
                >
                  @{s}
                  {state?.status === 'checking' && <Loader2 className="size-3 animate-spin" />}
                  {state?.available === true && <CheckCircle2 className="size-3" />}
                  {state?.available === false && <XCircle className="size-3" />}
                  {isSelected && <CheckCircle2 className="size-3" />}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <AuthField
        id="onboarding-username"
        label="Username"
        value={username}
        onChange={(v) => setUsername(v.replace(/\s/g, '').toLowerCase())}
        error={usernameError ?? (availability.status === 'invalid' || availability.status === 'unavailable' ? availability.message : null)}
        description={
          availability.status === 'checking'
            ? "Checking if it's available…"
            : availability.status === 'available'
            ? `@${username} is available`
            : undefined
        }
        prefix="@"
        placeholder="priya_sharma"
        maxLength={20}
        autoComplete="username"
        inputMode="text"
        required
      />

      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" className="min-h-11" onPress={onBack} isDisabled={pending}>
          Back
        </Button>
        <Button type="submit" variant="primary" className="min-h-11" isPending={pending} isDisabled={pending || !usernameOk}>
          Continue
        </Button>
      </div>
    </form>
  )
}