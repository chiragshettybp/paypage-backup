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
      setToken(null)
      setExpiresAt(null)
    }
  }, [secondsRemaining, token])

  useEffect(() => {
    if (!isAdmin && (token || modalOpen)) {
      setToken(null)
      setExpiresAt(null)
      setModalOpen(false)
    }
  }, [isAdmin, token, modalOpen])

  const clearPin = useCallback(() => {
    busyRef.current = false
    setToken(null)
    setExpiresAt(null)
  }, [])

  const verifyPin = useCallback(async (pin: string) => {
    if (busyRef.current) return
    busyRef.current = true
    try {
      const session = await verifyAdminAccess(pin)
      setToken(session.token)
      setExpiresAt(session.expiresAt)
      setModalOpen(false)
      await refreshStatus()
    } finally {
      busyRef.current = false
    }
  }, [refreshStatus])

  const rotateSecret = useCallback(async () => {
    if (!token) return
    await rotateAdminTokenSecret(token)
    clearPin()
    await refreshStatus()
  }, [token, clearPin, refreshStatus])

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
      openPinModal: () => setModalOpen(true),
      closePinModal: () => setModalOpen(false),
      verifyPin,
      clearPin,
      rotateSecret,
      refreshStatus,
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
      verifyPin,
      clearPin,
      rotateSecret,
      refreshStatus,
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