import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Switch, toast } from '@heroui/react'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { errorMessage } from '../../../lib/validators'
import { publicUrl } from '../../../lib/format'
import { UsernameField } from '../../auth/components/UsernameField'
import { useUsernameAvailable } from '../../auth/hooks/useUsernameAvailable'
import { useUpdateProfile, useUpdateUsername } from '../hooks/useProfileMutations'
import { SettingsSection } from './SettingsSection'

export function PayPageSection() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const updateUsername = useUpdateUsername()
  const updateProfile = useUpdateProfile()
  const [copied, setCopied] = useState(false)
  const [username, setUsername] = useState(profile?.username ?? '')
  const [visible, setVisible] = useState(profile?.storefront_visible ?? true)

  useEffect(() => {
    setUsername(profile?.username ?? '')
  }, [profile?.username])

  useEffect(() => {
    setVisible(profile?.storefront_visible ?? true)
  }, [profile?.storefront_visible])

  const saved = profile?.username ?? ''
  const normalized = username.trim().toLowerCase()
  const changed = normalized !== saved
  const availability = useUsernameAvailable(username, {
    enabled: changed,
    excludeId: user?.id,
  })

  if (!profile) return null

  const canSave = changed && availability.status === 'available' && !updateUsername.isPending

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const savedUrl = saved ? `${origin}/@${saved}` : null
  const previewUrl = normalized ? `${origin}/@${normalized}` : null

  const handleCopy = async () => {
    if (!savedUrl) return
    try {
      await navigator.clipboard.writeText(savedUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.danger('Could not copy the link. Please copy it manually.')
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSave) return
    try {
      await updateUsername.mutateAsync({ username: normalized })
      toast.success('Username updated. Your PayPage has a new link.')
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  const handleVisibility = async (next: boolean) => {
    const previous = visible
    setVisible(next)
    try {
      await updateProfile.mutateAsync({ storefront_visible: next })
      toast.success(next ? 'Your storefront is visible.' : 'Your storefront is hidden.')
    } catch (error) {
      setVisible(previous)
      toast.danger(errorMessage(error))
    }
  }

  return (
    <SettingsSection
      title="PayPage"
      description="Your username is your public link. Changing it changes your URL immediately."
    >
      {savedUrl ? (
        <div className="rounded-xl border border-border bg-surface-secondary p-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Your PayPage</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium text-foreground">{savedUrl}</span>
            <Button
              isIconOnly
              size="md"
              variant="ghost"
              className="min-h-11 min-w-11"
              aria-label="Copy PayPage link"
              onPress={handleCopy}
            >
              {copied ? (
                <Check className="size-4 text-success" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              isIconOnly
              size="md"
              variant="ghost"
              className="min-h-11 min-w-11"
              aria-label="Open PayPage in a new tab"
              onPress={() => navigate(publicUrl(saved))}
            >
              <ExternalLink className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <UsernameField
            id="settings-username"
            value={username}
            onChange={setUsername}
            availability={availability}
          />
          {changed && previewUrl && availability.status === 'available' ? (
            <p className="mt-1 text-xs text-muted">
              Your PayPage will move to <span className="font-medium text-foreground">{previewUrl}</span>. The
              old link will stop working.
            </p>
          ) : null}
        </div>

        {changed ? (
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              className="min-h-11"
              isPending={updateUsername.isPending}
              isDisabled={!canSave}
            >
              Save username
            </Button>
          </div>
        ) : null}
      </form>

      <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-surface p-4 shadow-sm">
        <div className="space-y-1">
          <p className="text-sm font-semibold leading-5 text-foreground">Storefront visibility</p>
          <p className="text-xs leading-4 text-muted">
            {visible
              ? 'Your PayPage is live and visible to anyone with the link.'
              : 'Your PayPage is hidden from visitors. Your data stays saved.'}
          </p>
        </div>
        <Switch
          isSelected={visible}
          isDisabled={updateProfile.isPending}
          aria-label="Storefront visibility"
          onChange={handleVisibility}
        >
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
          </Switch.Content>
        </Switch>
      </div>
    </SettingsSection>
  )
}
