import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import {
  adminDuplicateTheme,
  adminPublishTheme,
  adminSaveTheme,
  adminSetThemeStatus,
  fetchAdminTheme,
  fetchAdminThemes,
} from '../lib/themesApi'
import { adminQueryKeys, invalidateThemes } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import { AdminUnlockCancelled } from '../../lib/pin'
import type { GetThemeResult } from '../lib/themesTypes'
import type { AdminTheme, Paged, ThemeSaveInput, ThemeWriteResult } from '../lib/themesTypes'
import type { ThemeStatus } from '../lib/themesTypes'

const ALLOWED_STATUSES: readonly ThemeStatus[] = ['draft', 'published', 'archived']

function normalizeThemeStatus(status: string): ThemeStatus | 'all' {
  return ALLOWED_STATUSES.includes(status as ThemeStatus) ? (status as ThemeStatus) : 'all'
}

export function useAdminThemes(
  search: string,
  status: string,
  page: number,
): UseQueryResult<Paged<AdminTheme>, Error> {
  return useQuery({
    queryKey: adminQueryKeys.themes(search, status, page),
    queryFn: () => fetchAdminThemes({ search, status: normalizeThemeStatus(status), page }),
    placeholderData: keepPreviousData,
  })
}

export function useAdminTheme(id: string): UseQueryResult<GetThemeResult, Error> {
  return useQuery({
    queryKey: adminQueryKeys.theme(id),
    queryFn: () => fetchAdminTheme(id),
    enabled: Boolean(id),
  })
}

export function useSaveTheme() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: ThemeSaveInput & { pin_token: string }) => adminSaveTheme(input),
    onSuccess: (result: ThemeWriteResult, input: ThemeSaveInput & { pin_token: string }) => {
      if (result.unchanged) {
        toast.warning('Nothing changed — the theme was already current.')
      } else if (result.created) {
        toast.success('Theme drafted. Publish it when you’re happy with the look.')
      } else {
        toast.success(input.status === 'published' ? 'Theme saved and published.' : 'Theme saved.')
      }
      invalidateThemes(client)
      client.invalidateQueries({ queryKey: ['admin-theme', result.id] })
      client.invalidateQueries({ queryKey: ['published-themes'] })
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (input: ThemeSaveInput) => {
      void (async () => {
        const token = await pin.waitForUnlock()
        if (!token) return
        mutation.mutate({ pin_token: token, ...input })
      })()
    },
    mutateAsync: async (input: ThemeSaveInput) => {
      const token = await pin.waitForUnlock()
      if (!token) throw new AdminUnlockCancelled()
      return mutation.mutateAsync({ pin_token: token, ...input })
    },
    isPending: mutation.isPending,
  }
}

export function useDuplicateTheme() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { id: string; pin_token: string }) => adminDuplicateTheme(input.id, input.pin_token),
    onSuccess: (result: ThemeWriteResult) => {
      toast.success(`“${result.name ?? 'Theme'}” duplicated as a draft.`)
      invalidateThemes(client)
      client.invalidateQueries({ queryKey: ['published-themes'] })
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (id: string) => {
      void (async () => {
        const token = await pin.waitForUnlock()
        if (!token) return
        mutation.mutate({ id, pin_token: token })
      })()
    },
    isPending: mutation.isPending,
  }
}

export function usePublishTheme() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { id: string; pin_token: string }) => adminPublishTheme(input.id, input.pin_token),
    onSuccess: (result: ThemeWriteResult) => {
      if (result.unchanged) {
        toast.warning('This theme was already published.')
      } else {
        toast.success('Theme published. Creators can now apply it from their builder.')
      }
      invalidateThemes(client)
      client.invalidateQueries({ queryKey: ['admin-theme', result.id] })
      client.invalidateQueries({ queryKey: ['published-themes'] })
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (id: string) => {
      void (async () => {
        const token = await pin.waitForUnlock()
        if (!token) return
        mutation.mutate({ id, pin_token: token })
      })()
    },
    isPending: mutation.isPending,
  }
}

export function useSetThemeStatus() {
  const client = useQueryClient()
  const pin = useAdminPin()
  const mutation = useMutation({
    mutationFn: (input: { id: string; status: ThemeStatus; pin_token: string }) =>
      adminSetThemeStatus(input.id, input.status, input.pin_token),
    onSuccess: (result: ThemeWriteResult, input: { id: string; status: ThemeStatus; pin_token: string }) => {
      if (result.unchanged) {
        toast.warning('No change — the theme already has this status.')
      } else if (input.status === 'archived') {
        toast.success('Theme archived. Existing storefronts keep their applied look.')
      } else {
        toast.success(`Theme moved to ${input.status}.`)
      }
      invalidateThemes(client)
      client.invalidateQueries({ queryKey: ['admin-theme', result.id] })
      client.invalidateQueries({ queryKey: ['published-themes'] })
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  return {
    run: (id: string, status: ThemeStatus) => {
      void (async () => {
        const token = await pin.waitForUnlock()
        if (!token) return
        mutation.mutate({ id, status, pin_token: token })
      })()
    },
    isPending: mutation.isPending,
  }
}