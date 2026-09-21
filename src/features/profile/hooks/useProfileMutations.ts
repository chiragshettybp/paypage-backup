import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { supabase } from '../../../lib/supabase'
import { uploadPublicFile, PROFILE_COLUMNS } from '../../../lib/api'
import {
  checkUsernameAvailability,
  validateUsernameFormat,
} from '../../../lib/validators'
import type { Profile } from '../../../lib/types'

const AVATAR_PUBLIC_MARKER = '/storage/v1/object/public/avatars/'

function requireUserId(userId: string | null): string {
  if (!userId) throw new Error('You need to be signed in to do that.')
  return userId
}

function invalidateProfileRelated(
  client: ReturnType<typeof useQueryClient>,
) {
  client.invalidateQueries({ queryKey: ['profile'] })
  client.invalidateQueries({ queryKey: ['storefront'] })
  client.invalidateQueries({ queryKey: ['storefront-header'] })
}

export function useUpdateProfile() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async (patch: Partial<Profile>) => {
      const id = requireUserId(userId)
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', id)
        .select(PROFILE_COLUMNS)
        .single()
      if (error) throw error
      return data as Profile
    },
    onSuccess: (data: Profile) => {
      client.setQueryData(queryKeys.profile(userId), data)
      invalidateProfileRelated(client)
    },
  })
}

export interface UpdateUsernameInput {
  username: string
}

export function useUpdateUsername() {
  const { user, profile } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ username }: UpdateUsernameInput) => {
      const id = requireUserId(userId)
      const normalized = username.trim().toLowerCase()

      if (profile?.username === normalized) return profile

      const format = validateUsernameFormat(normalized)
      if (!format.valid) {
        const messages: Record<string, string> = {
          length: 'Username must be 3–20 characters.',
          format: 'Start with a letter and use only lowercase letters, numbers and single underscores.',
          reserved: 'That username is reserved.',
        }
        throw new Error(messages[format.reason] ?? 'That username is not available.')
      }

      const availability = await checkUsernameAvailability(normalized, id)
      if (!availability.available) {
        const messages: Record<string, string> = {
          length: 'Username must be 3–20 characters.',
          format: 'Start with a letter and use only lowercase letters, numbers and single underscores.',
          reserved: 'That username is reserved.',
          taken: 'That username is already taken.',
        }
        throw new Error(
          messages[availability.reason ?? ''] ?? 'That username is not available.',
        )
      }

      const { data, error } = await supabase
        .from('profiles')
        .update({ username: normalized })
        .eq('id', id)
        .select(PROFILE_COLUMNS)
        .single()
      if (error) throw error
      return data as Profile
    },
    onSuccess: (data: Profile) => {
      client.setQueryData(queryKeys.profile(userId), data)
      invalidateProfileRelated(client)
    },
  })
}

export function useUploadAvatar() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async (file: File) => {
      const id = requireUserId(userId)
      const url = await uploadPublicFile('avatars', id, file)
      const { data, error } = await supabase
        .from('profiles')
        .update({ avatar_url: url })
        .eq('id', id)
        .select(PROFILE_COLUMNS)
        .single()
      if (error) throw error

      const markerIndex = url.indexOf(AVATAR_PUBLIC_MARKER)
      const newPath =
        markerIndex >= 0 ? url.slice(markerIndex + AVATAR_PUBLIC_MARKER.length) : null
      if (newPath) {
        const { data: files } = await supabase.storage.from('avatars').list(id)
        const stale =
          files
            ?.map((entry) => `${id}/${entry.name}`)
            .filter((path) => path !== newPath) ?? []
        if (stale.length > 0) await supabase.storage.from('avatars').remove(stale)
      }

      return data as Profile
    },
    onSuccess: (data: Profile) => {
      client.setQueryData(queryKeys.profile(userId), data)
      invalidateProfileRelated(client)
    },
  })
}

export function useRemoveAvatar() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async () => {
      const id = requireUserId(userId)
      const { data, error } = await supabase
        .from('profiles')
        .update({ avatar_url: null })
        .eq('id', id)
        .select(PROFILE_COLUMNS)
        .single()
      if (error) throw error

      const { data: files } = await supabase.storage.from('avatars').list(id)
      const paths = files?.map((entry) => `${id}/${entry.name}`) ?? []
      if (paths.length > 0) await supabase.storage.from('avatars').remove(paths)

      return data as Profile
    },
    onSuccess: (data: Profile) => {
      client.setQueryData(queryKeys.profile(userId), data)
      invalidateProfileRelated(client)
    },
  })
}

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

export function useChangePassword() {
  const { email } = useAuth()

  return useMutation({
    mutationFn: async ({ currentPassword, newPassword }: ChangePasswordInput) => {
      if (!email) throw new Error('You need to be signed in to change your password.')

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      })
      if (verifyError) throw new Error('Your current password is incorrect.')

      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
    },
  })
}
