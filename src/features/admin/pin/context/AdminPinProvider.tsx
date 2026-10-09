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
import {
  fetchPinGrantStatus,
  revokePinGrant,
  verifyAdminAccess,
  rotateAdminTokenSecret,
  AdminUnlockCancelled,
} from '../../lib/pin'
import type { AdminPinStatusInfo } from '../../lib/pin'
import { useAdminPinStatus, useRefreshAdminPinStatus } from '../hooks/useAdminPinStatus'
import { AdminPinModal } from '../components/AdminPinModal'

export interface AdminPinContextValue {
  pinInfo: AdminPinStatusInfo | null
  pinStatusLoading: boolean
  pinStatusError: unknown
  /** True once this login session is PIN-verified (restored silently when the server grant lives). */
  sessionVerified: boolean
  /** When the server-side grant ends; null while unverified. */
  sessionExpiresAt: string | null
  /** True while the restore probe is in flight — the gate stays shut, not flashing. */
  sessionChecking: boolean
  modalOpen: boolean
  openPinModal: () => void
  closePinModal: () => void
  verifyPin: (pin: string) => Promise<void>
  clearPin: () => void
  rotateSecret: () => Promise<void>
  refreshStatus: () => Promise<void>
  /**
   * Resolves once the session is PIN-verified, opening the single shared
   * modal first if verification is still needed. Protected mutations pass
   * `pin_token: null` afterwards — the server answers from the session grant.
   * Throws AdminUnlockCancelled when the prompt is dismissed.
   */
  waitForUnlock: () => Promise<void>
}

const AdminPinContext = createContext<AdminPinContextValue | null>(null)

export function AdminPinProvider({ children }: { children: ReactNode }) {
  const { user, isAdmin } = useAuth()
  const userId = user?.id ?? null
  const status = useAdminPinStatus(isAdmin)
  const refreshStatus = useRefreshAdminPinStatus()

  const [verifiedUserId, setVerifiedUserId] = useState<string | null>(null)
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null)
  const [sessionChecking, setSessionChecking] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const busyRef = useRef(false)

  const verifiedRef = useRef<string | null>(null)
  const waiters = useRef<Array<{ resolve: () => void; reject: (error: Error) => void }>>([])

  const signalUnlocked = useCallback(() => {
    const pending = waiters.current
    waiters.current = []
    for (const waiter of pending) waiter.resolve()
  }, [])

  const signalCancelled = useCallback(() => {
    const pending = waiters.current
    waiters.current = []
    for (const waiter of pending) waiter.reject(new AdminUnlockCancelled())
  }, [])

  const resetVerification = useCallback(() => {
    verifiedRef.current = null
    setVerifiedUserId(null)
    setSessionExpiresAt(null)
  }, [])

  // Restore verification for the signed-in admin without prompting: the
  // server grant survives refreshes and second tabs, and it is bound to this
  // user id, so a different account never inherits it. Runs on mount and on
  // every account change; a failed probe simply leaves the session locked.
  useEffect(() => {
    if (!isAdmin || !userId) {
      resetVerification()
      setModalOpen(false)
      return
    }
    if (verifiedRef.current === userId) return
    let cancelled = false
    setSessionChecking(true)
    void fetchPinGrantStatus()
      .then((grant) => {
        if (cancelled) return
        if (grant.verified) {
          verifiedRef.current = userId
          setVerifiedUserId(userId)
          setSessionExpiresAt(grant.expires_at)
        } else {
          resetVerification()
        }
      })
      .catch(() => {
        // Network or server failure must never look like verification.
        if (!cancelled) resetVerification()
      })
      .finally(() => {
        if (!cancelled) setSessionChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [isAdmin, userId, resetVerification])

  const waitForUnlock = useCallback((): Promise<void> => {
    if (verifiedRef.current && verifiedRef.current === userId && userId) {
      return Promise.resolve()
    }
    return new Promise<void>((resolve, reject) => {
      waiters.current.push({ resolve, reject })
      setModalOpen(true)
    })
  }, [userId])

  const clearPin = useCallback(() => {
    busyRef.current = false
    signalCancelled()
    setModalOpen(false)
    resetVerification()
    // End the server grant while this session can still identify itself.
    // Best-effort: expiry remains authoritative if the call never lands.
    void revokePinGrant()
  }, [signalCancelled, resetVerification])

  const verifyPin = useCallback(async (pin: string) => {
    if (busyRef.current) return
    busyRef.current = true
    try {
      await verifyAdminAccess(pin)
      // The RPC upserted the session grant; re-read its window rather than
      // trusting anything the client holds.
      const grant = await fetchPinGrantStatus().catch(() => null)
      if (userId) {
        verifiedRef.current = userId
        setVerifiedUserId(userId)
        setSessionExpiresAt(grant?.verified ? grant.expires_at : null)
      }
      setModalOpen(false)
      signalUnlocked()
      await refreshStatus()
    } finally {
      busyRef.current = false
    }
  }, [refreshStatus, signalUnlocked, userId])

  const rotateSecret = useCallback(async () => {
    // Rotation needs a verified session; the null token answers from the grant.
    await waitForUnlock()
    await rotateAdminTokenSecret(null)
    // Rotation ends every grant server-side, including this one.
    resetVerification()
    signalCancelled()
    setModalOpen(false)
    await refreshStatus()
  }, [waitForUnlock, resetVerification, signalCancelled, refreshStatus])

  const openPinModal = useCallback(() => setModalOpen(true), [])

  const closePinModal = useCallback(() => {
    setModalOpen(false)
    signalCancelled()
  }, [signalCancelled])

  const sessionVerified = verifiedUserId !== null && verifiedUserId === userId && userId !== null

  const value = useMemo<AdminPinContextValue>(
    () => ({
      pinInfo: status.data ?? null,
      pinStatusLoading: status.isLoading,
      pinStatusError: status.error ?? null,
      sessionVerified,
      sessionExpiresAt,
      sessionChecking,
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
      sessionVerified,
      sessionExpiresAt,
      sessionChecking,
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
