import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ExternalLink, LayoutDashboard, LogOut, MessageCircle, Settings, Shield } from 'lucide-react'
import { Avatar, Dropdown, toast } from '@heroui/react'
import { useAuth } from '../../hooks/useAuth'
import { publicUrl } from '../../lib/format'
import { initials } from '../../lib/utils'

export function ProfileMenu() {
  const { profile, isAdmin, signOut } = useAuth()
  const navigate = useNavigate()

  const handleAction = useCallback(
    async (key: string | number) => {
      if (!profile) return
      switch (String(key)) {
        case 'dashboard':
          navigate('/dashboard')
          break
        case 'admin':
          navigate('/admin')
          break
        case 'view':
          if (profile.username) window.open(publicUrl(profile.username), '_blank', 'noopener,noreferrer')
          break
        case 'settings':
          navigate('/dashboard?view=settings')
          break
        case 'support':
          window.dispatchEvent(new CustomEvent('open-support'))
          break
        case 'signout':
          await signOut()
          toast.success('Signed out.')
          navigate('/')
          break
        default:
          break
      }
    },
    [navigate, profile, signOut],
  )

  if (!profile) return null

  const label = profile.username ? `@${profile.username}` : profile.name

  return (
    <Dropdown>
      <Dropdown.Trigger aria-label="Account menu" className="inline-flex min-h-11 items-center gap-2 rounded-full py-1 pl-1.5 pr-2.5 transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        <Avatar size="sm" color="accent">
          {profile.avatar_url ? <Avatar.Image src={profile.avatar_url} alt="" /> : null}
          <Avatar.Fallback>{initials(profile.name || profile.username || profile.email)}</Avatar.Fallback>
        </Avatar>
        <span className="hidden max-w-[10rem] truncate text-sm font-medium leading-5 text-foreground sm:inline">{label}</span>
      </Dropdown.Trigger>
      <Dropdown.Popover>
        <Dropdown.Menu aria-label="Account menu" onAction={handleAction}>
          <Dropdown.Item id="dashboard">
            <LayoutDashboard className="size-4" aria-hidden="true" />
            Dashboard
          </Dropdown.Item>
          {profile.username ? (
            <Dropdown.Item id="view">
              <ExternalLink className="size-4" aria-hidden="true" />
              View PayPage
            </Dropdown.Item>
          ) : null}
          <Dropdown.Item id="settings">
            <Settings className="size-4" aria-hidden="true" />
            Settings
          </Dropdown.Item>
          {isAdmin ? (
            <Dropdown.Item id="admin">
              <Shield className="size-4" aria-hidden="true" />
              Admin
            </Dropdown.Item>
          ) : null}
          <Dropdown.Item id="support">
            <MessageCircle className="size-4" aria-hidden="true" />
            Support
          </Dropdown.Item>
          <Dropdown.Item id="signout" className="text-danger">
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
}


