import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '../../../../hooks/useAuth'
import { verifyAdminAccess, rotateAdminTokenSecret } from '../../lib/pin'
import type { AdminPinStatusInfo } from '../../lib/pin'
import { useAdminPinStatus, useRefreshAdminPinStatus } from '../hooks/useAdminPinStatus'
import { AdminPinModal } from '../components/AdminPinModal'

export interface AdminPinContextValue {
  pinInfo: AdminPinStatusInfo | null
  pinStatusLoading: boolean
  pinStatusError: unknown
  hasValidToken: boolean
  token: string | null
  expiresAt: string | null
  secondsRemaining: number
  modalOpen: boolean
  openPinModal: () => void
  closePinModal: () => void
  verifyPin: (pin: string) => Promise<void>
  clearPin: () => void
  rotateSecret: () => Promise<void>
  refreshStatus: () => Promise<void>
  /** Resolves with the current PIN token, or {null} if the modal was dismissed. */
  waitForUnlock: () => Promise<string | null>
}

const AdminPinContext = createContext<AdminPinContextValue | null>(null)

export function AdminPinProvider({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth()
  const status = useAdminPinStatus(isAdmin)
  const refreshStatus = useRefreshAdminPinStatus()

  const [token, setToken] = useState<string | null>(null)
  const [expiresAt, setExpiresAt] = useState<string | null>(null)
  const [secondsRemaining, setSecondsRemaining] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const busyRef = useRef(false)

  const tokenRef = useRef<string | null>(null)
  const unlockResolvers = useRef<Array<(token: string | null) => void>>([])

  const signalUnlock = useCallback((token: string | null) => {
    const resolvers = unlockResolvers.current
    unlockResolvers.current = []
    for (const resolve of resolvers) resolve(token)
  }, [])

  const waitForUnlock = useCallback((): Promise<string | null> => {
    if (tokenRef.current) return Promise.resolve(tokenRef.current)
    return new Promise((resolve) => {
      unlockResolvers.current.push(resolve)
      setModalOpen(true)
    })
  }, [])

  const expiresAtMs = useMemo(
    () => (expiresAt ? new Date(expiresAt).getTime() : null),
    [expiresAt],
  )

  useEffect(() => {
    if (!expiresAtMs) {
      setSecondsRemaining(0)
      return
    }
    const update = () => {
      const remainingMs = expiresAtMs - Date.now()
      setSecondsRemaining(Math.max(0, Math.floor(remainingMs / 1000)))
    }
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAtMs])

  useEffect(() => {
    if (secondsRemaining === 0 && token) {
      tokenRef.current = null
      setToken(null)
      setExpiresAt(null)
    }
  }, [secondsRemaining, token])

  useEffect(() => {
    if (!isAdmin && (token || modalOpen)) {
      tokenRef.current = null
      setToken(null)
      setExpiresAt(null)
      signalUnlock(null)
      setModalOpen(false)
    }
  }, [isAdmin, token, modalOpen, signalUnlock])

  const clearPin = useCallback(() => {
    busyRef.current = false
    tokenRef.current = null
    signalUnlock(null)
    setToken(null)
    setExpiresAt(null)
  }, [signalUnlock])

  const verifyPin = useCallback(async (pin: string) => {
    if (busyRef.current) return
    busyRef.current = true
    try {
      const session = await verifyAdminAccess(pin)
      tokenRef.current = session.token
      setToken(session.token)
      setExpiresAt(session.expiresAt)
      setModalOpen(false)
      signalUnlock(session.token)
      await refreshStatus()
    } finally {
      busyRef.current = false
    }
  }, [refreshStatus, signalUnlock])

  const rotateSecret = useCallback(async () => {
    if (!token) return
    await rotateAdminTokenSecret(token)
    clearPin()
    await refreshStatus()
  }, [token, clearPin, refreshStatus])

  const openPinModal = useCallback(() => setModalOpen(true), [])

  const closePinModal = useCallback(() => {
    setModalOpen(false)
    signalUnlock(null)
  }, [signalUnlock])

  const value = useMemo<AdminPinContextValue>(
    () => ({
      pinInfo: status.data ?? null,
      pinStatusLoading: status.isLoading,
      pinStatusError: status.error ?? null,
      hasValidToken: Boolean(token && expiresAtMs && expiresAtMs > Date.now()),
      token,
      expiresAt,
      secondsRemaining,
      modalOpen,
      openPinModal,
      closePinModal,
      verifyPin,
      clearPin,
      rotateSecret,
      refreshStatus,
      waitForUnlock,
    }),
    [
      status.data,
      status.isLoading,
      status.error,
      token,
      expiresAt,
      expiresAtMs,
      secondsRemaining,
      modalOpen,
      openPinModal,
      closePinModal,
      verifyPin,
      clearPin,
      rotateSecret,
      refreshStatus,
      waitForUnlock,
    ],
  )

  return (
    <AdminPinContext.Provider value={value}>
      {children}
      <AdminPinModal />
    </AdminPinContext.Provider>
  )
}

export function useAdminPin(): AdminPinContextValue {
  const context = useContext(AdminPinContext)
  if (!context) throw new Error('useAdminPin must be used within an AdminPinProvider')
  return context
}