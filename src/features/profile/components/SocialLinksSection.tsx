import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { Instagram, Linkedin, Twitter, Youtube, type LucideIcon } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { SOCIAL_PLATFORMS } from '../../../lib/constants'
import { errorMessage } from '../../../lib/validators'
import { FormField } from '../../../components/ui/FormField'
import {
  parseSocialLinks,
  toStoreJson,
  validateSocialLinks,
  type SocialErrors,
  type SocialKey,
  type SocialLinks,
} from '../lib/socialLinks'
import { useUpdateProfile } from '../hooks/useProfileMutations'
import { SettingsSection } from './SettingsSection'

const ICONS: Record<SocialKey, LucideIcon> = {
  instagram: Instagram,
  youtube: Youtube,
  linkedin: Linkedin,
  x: Twitter,
}

export function SocialLinksSection() {
  const { profile } = useAuth()
  const update = useUpdateProfile()
  const stored = useMemo(() => parseSocialLinks(profile?.social_links), [profile?.social_links])
  const storedKey = JSON.stringify(stored)
  const [links, setLinks] = useState<SocialLinks>(stored)
  const [errors, setErrors] = useState<SocialErrors>({})

  useEffect(() => {
    setLinks(stored)
    setErrors({})
  }, [stored, storedKey])

  if (!profile) return null

  const normalizedPreview = validateSocialLinks(links).normalized
  const dirty = JSON.stringify(normalizedPreview) !== storedKey

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const result = validateSocialLinks(links)
    setErrors(result.errors)
    if (Object.keys(result.errors).length > 0) return

    try {
      await update.mutateAsync({ social_links: toStoreJson(result.normalized) })
      toast.success('Social links updated.')
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  return (
    <SettingsSection
      title="Social links"
      description="Shown on your public PayPage so visitors can find you elsewhere."
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {SOCIAL_PLATFORMS.map((platform) => {
          const Icon = ICONS[platform.key]
          return (
            <FormField
              key={platform.key}
              id={`settings-social-${platform.key}`}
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
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs leading-4 text-muted">Leave a field empty to hide that link.</p>
          <Button
            type="submit"
            variant="primary"
            className="min-h-11"
            isPending={update.isPending}
            isDisabled={!dirty || update.isPending}
          >
            Save links
          </Button>
        </div>
      </form>
    </SettingsSection>
  )
}
