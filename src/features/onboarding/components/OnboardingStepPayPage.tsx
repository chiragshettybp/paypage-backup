import { useEffect, useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { Instagram, Linkedin, Twitter, Youtube, type LucideIcon } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { SOCIAL_PLATFORMS } from '../../../lib/constants'
import { errorMessage } from '../../../lib/validators'
import { FormField } from '../../../components/ui/FormField'
import { useUpdateProfile } from '../../profile/hooks/useProfileMutations'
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
  const { profile } = useAuth()
  const updateProfile = useUpdateProfile()
  const [links, setLinks] = useState<SocialLinks>(() => parseSocialLinks(profile?.social_links))
  const [errors, setErrors] = useState<SocialErrors>({})
  const [requireOne, setRequireOne] = useState(false)

  useEffect(() => {
    setLinks(parseSocialLinks(profile?.social_links))
  }, [profile?.id, profile?.social_links])

  const pending = updateProfile.isPending

  if (!profile) return null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const result = validateSocialLinks(links)
    setErrors(result.errors)
    setRequireOne(result.count < 1)
    if (Object.keys(result.errors).length > 0 || result.count < 1) return

    try {
      await updateProfile.mutateAsync({ social_links: toStoreJson(result.normalized) })
      onNext()
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div className="space-y-1.5">
        <h1 className="text-xl font-bold leading-7 tracking-tight text-foreground">Add your social links</h1>
        <p className="text-sm leading-5 text-muted">
          Add at least one social link so visitors can find you.
        </p>
      </div>

      <div className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Social links</h2>
          <p className="text-xs leading-4 text-muted">Add at least one.</p>
        </div>
        {SOCIAL_PLATFORMS.map((platform) => {
          const Icon = ICONS[platform.key]
          return (
            <FormField
              key={platform.key}
              id={`onboarding-social-${platform.key}`}
              label={platform.label}
              value={links[platform.key]}
              onChange={(value) => {
                setLinks((current) => ({ ...current, [platform.key]: value }))
                setErrors((current) => (current[platform.key] ? { ...current, [platform.key]: undefined } : current))
                setRequireOne(false)
              }}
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
          <p role="alert" className="text-xs font-medium leading-4 text-danger">
            Add at least one social link to continue.
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" className="min-h-11" onPress={onBack} isDisabled={pending}>
          Back
        </Button>
        <Button type="submit" variant="primary" className="min-h-11" isPending={pending} isDisabled={pending}>
          Continue
        </Button>
      </div>
    </form>
  )
}
