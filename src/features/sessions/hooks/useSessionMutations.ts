import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { useAuth } from '../../../hooks/useAuth'
import { errorMessage } from '../../../lib/validators'
import { queryKeys } from '../../../lib/queryClient'
import {
  cancelSlot,
  countActiveBookingsForSession,
  createSession,
  createSlots,
  deleteSession,
  deleteSlot,
  fetchMySessions,
  fetchSession,
  fetchSessionSlots,
  onlyTagPatch,
  updateSession,
  updateSlot,
  type TagToggleInput,
} from '../../../lib/api'
import type { Session, SessionSlot, SessionStatus, SlotStatus } from '../../../lib/types'
import { toSessionPayload, type SessionFormValues } from '../lib/sessionForm'
import type { SlotTime } from '../lib/slots'

function requireUserId(userId: string | null): string {
  if (!userId) throw new Error('You need to be signed in to do that.')
  return userId
}

function invalidateSessionRelated(
  client: ReturnType<typeof useQueryClient>,
  sessionId?: string,
) {
  client.invalidateQueries({ queryKey: ['sessions'] })
  client.invalidateQueries({ queryKey: ['overview'] })
  client.invalidateQueries({ queryKey: ['storefront'] })
  client.invalidateQueries({ queryKey: ['storefront-header'] })
  client.invalidateQueries({ queryKey: ['public-session'] })
  if (sessionId) {
    client.invalidateQueries({ queryKey: ['session', sessionId] })
    client.invalidateQueries({ queryKey: ['slots', sessionId] })
  }
}

export function useMySessions(): UseQueryResult<Session[], Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery<Session[]>({
    queryKey: queryKeys.sessions(userId),
    queryFn: () => fetchMySessions(userId as string),
    enabled: Boolean(userId),
  })
}

export function useSession(id: string | undefined): UseQueryResult<Session | null, Error> {
  const { user } = useAuth()
  const userId = user?.id ?? null
  return useQuery<Session | null>({
    queryKey: queryKeys.session(id ?? '', userId),
    queryFn: () => fetchSession(id as string, userId as string),
    enabled: Boolean(userId && id),
  })
}

export function useSessionSlots(sessionId: string | undefined): UseQueryResult<SessionSlot[], Error> {
  return useQuery<SessionSlot[]>({
    queryKey: queryKeys.slots(sessionId ?? null),
    queryFn: () => fetchSessionSlots(sessionId as string),
    enabled: Boolean(sessionId),
  })
}

export function useCreateSession() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async (values: SessionFormValues) => {
      const id = requireUserId(userId)
      return createSession({ ...toSessionPayload(values), creator_id: id, status: 'inactive' })
    },
    onSuccess: (data: Session) => {
      client.setQueryData(queryKeys.session(data.id, userId), data)
      invalidateSessionRelated(client, data.id)
    },
  })
}

export interface SaveSessionInput {
  values: SessionFormValues
  previous?: Session | null
}

export function useUpdateSession() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ values, previous }: SaveSessionInput) => {
      requireUserId(userId)
      if (!previous) throw new Error('That session could not be found.')
      return updateSession(previous.id, toSessionPayload(values))
    },
    onSuccess: (data: Session) => {
      client.setQueryData(queryKeys.session(data.id, userId), data)
      invalidateSessionRelated(client, data.id)
    },
  })
}

export interface SessionStatusInput {
  session: Session
  status: SessionStatus
}

export function useSessionStatus() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ session, status }: SessionStatusInput) => {
      requireUserId(userId)
      return updateSession(session.id, { status })
    },
    onSuccess: (data: Session) => {
      client.setQueryData(queryKeys.session(data.id, userId), data)
      invalidateSessionRelated(client, data.id)
    },
  })
}

/**
 * Marks or unmarks a session as Featured / Bestseller. Updates are optimistic
 * (list + single-item cache flip instantly); failures invalidate so the rows
 * resync with the DB. Only the whitelisted tag flags can ever be written.
 */
export function useSessionTags() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async ({ item, tag, on }: TagToggleInput<Session>) => {
      requireUserId(userId)
      return updateSession(item.id, onlyTagPatch({ [tag]: on }) as Partial<Session>)
    },
    onMutate: async ({ item, tag, on }: TagToggleInput<Session>) => {
      await client.cancelQueries({ queryKey: ['sessions'] })
      await client.cancelQueries({ queryKey: ['session', item.id] })
      client.setQueriesData({ queryKey: ['sessions'] }, (previous?: Session[] | null) =>
        previous == null
          ? previous
          : previous.map((session) => (session.id === item.id ? { ...session, [tag]: on } : session)),
      )
      client.setQueryData(queryKeys.session(item.id, userId), { ...item, [tag]: on })
      return { ...item, [tag]: on }
    },
    onError: (error: unknown, { item }: TagToggleInput<Session>) => {
      invalidateSessionRelated(client, item.id)
      toast.danger(errorMessage(error))
    },
    onSuccess: (data: Session, { tag, on }: TagToggleInput<Session>) => {
      client.setQueryData(queryKeys.session(data.id, userId), { ...data, [tag]: on })
      invalidateSessionRelated(client, data.id)
    },
  })
}

export function useDeleteSession() {
  const { user } = useAuth()
  const client = useQueryClient()
  const userId = user?.id ?? null

  return useMutation({
    mutationFn: async (session: Session) => {
      requireUserId(userId)
      const activeBookings = await countActiveBookingsForSession(session.id)
      if (activeBookings > 0) {
        throw new Error(
          'This session has confirmed bookings, so it can’t be deleted. Archive it instead to hide it from your page.',
        )
      }
      await deleteSession(session.id)
    },
    onSuccess: (_data: void, session: Session) => {
      client.removeQueries({ queryKey: queryKeys.session(session.id, userId) })
      client.removeQueries({ queryKey: queryKeys.slots(session.id) })
      invalidateSessionRelated(client)
    },
  })
}

export interface CreateSlotsInput {
  sessionId: string
  slots: SlotTime[]
}

export function useCreateSlots() {
  const client = useQueryClient()
  return useMutation<void, Error, CreateSlotsInput>({
    mutationFn: async ({ sessionId, slots }: CreateSlotsInput) => {
      await createSlots(sessionId, slots)
    },
    onSuccess: (_data: void, { sessionId }: CreateSlotsInput) => {
      invalidateSessionRelated(client, sessionId)
    },
  })
}

export interface SlotStatusInput {
  slotId: string
  sessionId: string
  status: SlotStatus
}

export function useSlotStatus() {
  const client = useQueryClient()
  return useMutation<void, Error, SlotStatusInput>({
    mutationFn: async ({ slotId, status }: SlotStatusInput) => {
      await updateSlot(slotId, { status })
    },
    onSuccess: (_data: void, { sessionId }: SlotStatusInput) => {
      invalidateSessionRelated(client, sessionId)
    },
  })
}

export function useCancelSlot() {
  const client = useQueryClient()
  return useMutation<void, Error, { slotId: string; sessionId: string }>({
    mutationFn: async ({ slotId }: { slotId: string; sessionId: string }) => {
      await cancelSlot(slotId)
    },
    onSuccess: (_data: void, { sessionId }: { slotId: string; sessionId: string }) => {
      invalidateSessionRelated(client, sessionId)
    },
  })
}

export interface DeleteSlotInput {
  slotId: string
  sessionId: string
}

export function useDeleteSlot() {
  const client = useQueryClient()
  return useMutation<void, Error, DeleteSlotInput>({
    mutationFn: async ({ slotId }: DeleteSlotInput) => {
      await deleteSlot(slotId)
    },
    onSuccess: (_data: void, { sessionId }: DeleteSlotInput) => {
      invalidateSessionRelated(client, sessionId)
    },
  })
}
