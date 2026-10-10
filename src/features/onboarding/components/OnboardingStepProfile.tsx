import { useEffect, useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { useAuth } from '../../../hooks/useAuth'
import { PROFILE_LIMITS } from '../../../lib/constants'
import { errorMessage } from '../../../lib/validators'
import { FormField } from '../../../components/ui/FormField'
import { TextareaField } from '../../../components/ui/TextareaField'
import { AvatarUploader } from '../../profile/components/AvatarUploader'
import { useUpdateProfile } from '../../profile/hooks/useProfileMutations'

interface OnboardingStepProfileProps {
  onNext: () => void
}

export function OnboardingStepProfile({ onNext }: OnboardingStepProfileProps) {
  const { profile } = useAuth()
  const update = useUpdateProfile()
  const [name, setName] = useState(profile?.name ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [nameError, setNameError] = useState<string | null>(null)

  useEffect(() => {
    setName(profile?.name ?? '')
    setBio(profile?.bio ?? '')
  }, [profile?.id, profile?.name, profile?.bio])

  if (!profile) return null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const normalizedName = name.trim()
    if (normalizedName.length < 2) {
      setNameError('Name must be at least 2 characters.')
      return
    }
    setNameError(null)

    try {
      await update.mutateAsync({ name: normalizedName, bio: bio.trim() })
      onNext()
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div className="space-y-1.5">
        <h1 className="text-xl font-bold leading-7 tracking-tight text-foreground">Set up your profile</h1>
        <p className="text-sm leading-5 text-muted">
          Add a photo and a short bio. You can change these anytime in Settings.
        </p>
      </div>

      <AvatarUploader avatarUrl={profile.avatar_url} name={profile.name} />

      <FormField
        id="onboarding-name"
        label="Full name"
        value={name}
        onChange={setName}
        error={nameError}
        description="Shown on your PayPage."
        maxLength={PROFILE_LIMITS.name}
        autoComplete="name"
        autoFocus
        required
      />

      <TextareaField
        id="onboarding-bio"
        label="Bio"
        value={bio}
        onChange={setBio}
        maxLength={PROFILE_LIMITS.bio}
        placeholder="Tell visitors what you create and who it's for."
        description="Optional. A short bio helps visitors trust you."
      />

      <div className="flex justify-end">
        <Button type="submit" variant="primary" className="min-h-11" isPending={update.isPending} isDisabled={update.isPending}>
          Save and continue
        </Button>
      </div>
    </form>
  )
}
