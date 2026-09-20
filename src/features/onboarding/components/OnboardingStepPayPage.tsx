import { useEffect, useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { Instagram, Linkedin, Twitter, Youtube, type LucideIcon } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { SOCIAL_PLATFORMS } from '../../../lib/constants'
import { errorMessage } from '../../../lib/validators'
import { FormField } from '../../../components/ui/FormField'
import { UsernameField } from '../../auth/components/UsernameField'
import { useUsernameAvailable } from '../../auth/hooks/useUsernameAvailable'
import { useUpdateProfile, useUpdateUsername } from '../../profile/hooks/useProfileMutations'
import {
  parseSocialLinks,
  toStoreJson,
  validateSocialLinks,
  type SocialErrors,
  type SocialKey,
  type SocialLinks,
} from '../../profile/lib/socialLinks'

const ICONS: Record<SocialKey, LucideIcon> = {
  instagram: Instagram,
  youtube: Youtube,
  linkedin: Linkedin,
  x: Twitter,
}

interface OnboardingStepPayPageProps {
  onBack: () => void
  onNext: () => void
}

export function OnboardingStepPayPage({ onBack, onNext }: OnboardingStepPayPageProps) {
  const { user, profile } = useAuth()
  const updateUsername = useUpdateUsername()
  const updateProfile = useUpdateProfile()
  const [username, setUsername] = useState(profile?.username ?? '')
  const [links, setLinks] = useState<SocialLinks>(() => parseSocialLinks(profile?.social_links))
  const [errors, setErrors] = useState<SocialErrors>({})
  const [requireOne, setRequireOne] = useState(false)

  useEffect(() => {
    setUsername(profile?.username ?? '')
    setLinks(parseSocialLinks(profile?.social_links))
  }, [profile?.id, profile?.username, profile?.social_links])

  const saved = profile?.username ?? ''
  const normalized = username.trim().toLowerCase()
  const changed = normalized !== saved
  const availability = useUsernameAvailable(username, { excludeId: user?.id, enabled: true })
  const usernameOk = normalized.length >= 3 && (!changed || availability.status === 'available')
  const pending = updateUsername.isPending || updateProfile.isPending

  if (!profile) return null

  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const result = validateSocialLinks(links)
    setErrors(result.errors)
    setRequireOne(result.count < 1)
    if (Object.keys(result.errors).length > 0 || result.count < 1) return
    if (!usernameOk) return

    try {
      if (changed) await updateUsername.mutateAsync({ username: normalized })
      await updateProfile.mutateAsync({ social_links: toStoreJson(result.normalized) })
      onNext()
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-foreground">Claim your PayPage link</h2>
        <p className="text-sm text-muted">
          This is the link you share with your audience. Add at least one social link so visitors
          can find you.
        </p>
      </div>

      <div>
        <UsernameField
          id="onboarding-username"
          value={username}
          onChange={setUsername}
          availability={availability}
        />
        {usernameOk && normalized ? (
          <p className="mt-1 text-xs text-muted">
            Your PayPage: <span className="font-medium text-foreground">{`${origin}/@${normalized}`}</span>
          </p>
        ) : null}
      </div>

      <div className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Social links</h3>
          <p className="text-xs text-muted">Add at least one.</p>
        </div>
        {SOCIAL_PLATFORMS.map((platform) => {
          const Icon = ICONS[platform.key]
          return (
            <FormField
              key={platform.key}
              id={`onboarding-social-${platform.key}`}
              label={platform.label}
              value={links[platform.key]}
              onChange={(value) => setLinks((current) => ({ ...current, [platform.key]: value }))}
              error={errors[platform.key]}
              placeholder={platform.placeholder}
              type="url"
              inputMode="url"
              autoComplete="off"
              endAdornment={<Icon className="size-4 text-muted" aria-hidden="true" />}
            />
          )
        })}
        {requireOne ? (
          <p role="alert" className="text-xs text-danger">
            Add at least one social link to continue.
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" onPress={onBack} isDisabled={pending}>
          Back
        </Button>
        <Button
          type="submit"
          variant="primary"
          isPending={pending}
          isDisabled={pending || !usernameOk}
        >
          Continue
        </Button>
      </div>
    </form>
  )
}
