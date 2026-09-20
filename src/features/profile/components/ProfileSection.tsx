import { useEffect, useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { useAuth } from '../../../hooks/useAuth'
import { PROFILE_LIMITS } from '../../../lib/constants'
import { errorMessage, normalizePhone, validatePhone } from '../../../lib/validators'
import { FormField } from '../../../components/ui/FormField'
import { TextareaField } from '../../../components/ui/TextareaField'
import { PhoneField } from '../../auth/components/PhoneField'
import { useUpdateProfile } from '../hooks/useProfileMutations'
import { AvatarUploader } from './AvatarUploader'
import { SettingsSection } from './SettingsSection'

interface FieldErrors {
  name?: string
  phone?: string
}

export function ProfileSection() {
  const { profile } = useAuth()
  const update = useUpdateProfile()
  const [name, setName] = useState(profile?.name ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [errors, setErrors] = useState<FieldErrors>({})

  useEffect(() => {
    setName(profile?.name ?? '')
    setBio(profile?.bio ?? '')
    setPhone(profile?.phone ?? '')
    setErrors({})
  }, [profile?.id, profile?.name, profile?.bio, profile?.phone])

  if (!profile) return null

  const normalizedName = name.trim()
  const normalizedPhone = phone.trim()
  const dirty =
    normalizedName !== profile.name.trim() ||
    bio.trim() !== profile.bio.trim() ||
    normalizedPhone !== (profile.phone ?? '').trim()

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const nextErrors: FieldErrors = {}
    if (normalizedName.length < 2) {
      nextErrors.name = 'Enter your name (at least 2 characters).'
    } else if (normalizedName.length > PROFILE_LIMITS.name) {
      nextErrors.name = `Name must be ${PROFILE_LIMITS.name} characters or fewer.`
    }
    if (normalizedPhone && !validatePhone(normalizedPhone)) {
      nextErrors.phone = 'Enter a valid 10-digit Indian mobile number.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    try {
      await update.mutateAsync({
        name: normalizedName,
        bio: bio.trim(),
        phone: normalizedPhone ? normalizePhone(normalizedPhone) : null,
      })
      toast.success('Profile updated.')
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  return (
    <SettingsSection
      title="Profile"
      description="How you appear on PayPage and across your public page."
    >
      <AvatarUploader avatarUrl={profile.avatar_url} name={profile.name} />
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FormField
          id="settings-name"
          label="Name"
          value={name}
          onChange={setName}
          error={errors.name}
          description="Your display name."
          maxLength={PROFILE_LIMITS.name}
          autoComplete="name"
          required
        />
        <TextareaField
          id="settings-bio"
          label="Bio"
          value={bio}
          onChange={setBio}
          maxLength={PROFILE_LIMITS.bio}
          placeholder="Tell visitors what you create and who it's for."
          description="A short introduction shown on your PayPage."
        />
        <PhoneField
          id="settings-phone"
          value={phone}
          onChange={setPhone}
          error={errors.phone}
          required={false}
        />
        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            className="min-h-11"
            isPending={update.isPending}
            isDisabled={!dirty || update.isPending}
          >
            Save changes
          </Button>
        </div>
      </form>
    </SettingsSection>
  )
}
