import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { fetchProfile } from '../lib/api'
import { revokePinGrant } from '../features/admin/lib/pin'
import { queryKeys } from '../lib/queryClient'
import type { Profile, Role } from '../lib/types'

export interface AuthContextValue {
  session: Session | null
  user: Session['user'] | null
  email: string | null
  profile: Profile | null
  role: Role | null
  isAdmin: boolean
  isSuspended: boolean
  emailVerified: boolean
  isProfileComplete: boolean
  canPublish: boolean
  canWithdraw: boolean
  loading: boolean
  profileLoading: boolean
  profileError: unknown
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setSession(data.session ?? null)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setSession(null)
        setLoading(false)
      })

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession ?? null)
      if (!nextSession) {
        client.removeQueries({ queryKey: ['profile'] })
      }
      if (event === 'SIGNED_OUT') {
        client.clear()
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        client.invalidateQueries({ queryKey: ['profile'] })
      }
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [client])

  const userId = session?.user.id ?? null

  const profileQuery = useQuery({
    queryKey: queryKeys.profile(userId),
    queryFn: () => fetchProfile(userId as string),
    enabled: Boolean(userId),
    staleTime: 60_000,
    retry: 1,
  })

  const refreshProfile = useCallback(async () => {
    await client.invalidateQueries({ queryKey: ['profile'] })
  }, [client])

  const signOut = useCallback(async () => {
    // End the PIN session grant while this session can still identify itself.
    // Best-effort: the grant's server-side expiry ends verification regardless.
    await revokePinGrant()
    await supabase.auth.signOut()
    client.clear()
  }, [client])

  const profile = userId ? (profileQuery.data ?? null) : null
  const emailVerified = Boolean(session?.user.email_confirmed_at)

  const value = useMemo<AuthContextValue>(() => {
    const role = profile?.role ?? null
    const isSuspended = profile?.is_suspended ?? false
    const verified = emailVerified && !isSuspended
    return {
      session,
      user: session?.user ?? null,
      email: session?.user.email ?? profile?.email ?? null,
      profile,
      role,
      isAdmin: role === 'admin',
      isSuspended,
      emailVerified,
      isProfileComplete: Boolean(profile?.username && profile?.name),
      canPublish: verified,
      canWithdraw: verified,
      loading,
      profileLoading: profileQuery.isLoading,
      profileError: profileQuery.error,
      signOut,
      refreshProfile,
    }
  }, [
    session,
    profile,
    emailVerified,
    loading,
    profileQuery.isLoading,
    profileQuery.error,
    signOut,
    refreshProfile,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
