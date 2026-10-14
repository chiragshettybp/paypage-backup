import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type SupportView = 'home' | 'list' | 'create' | 'chat'

interface SupportContextValue {
  isOpen: boolean
  open: () => void
  close: () => void
  toggle: () => void
  view: SupportView
  setView: (view: SupportView) => void
  selectedTicketId: string | null
  setSelectedTicketId: (id: string | null) => void
  openTicket: (id: string) => void
  openCreateTicket: () => void
  openHome: () => void
  openList: () => void
}

const SupportContext = createContext<SupportContextValue | null>(null)

export function SupportProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const [view, setView] = useState<SupportView>('home')
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null)

  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true)
      setView('home')
    }
    window.addEventListener('open-support', handleOpen)
    return () => window.removeEventListener('open-support', handleOpen)
  }, [])

  const value = useMemo(
    () => ({
      isOpen,
      open: () => setIsOpen(true),
      close: () => setIsOpen(false),
      toggle: () => setIsOpen((prev) => !prev),
      view,
      setView,
      selectedTicketId,
      setSelectedTicketId,
      openTicket: (id: string) => {
        setSelectedTicketId(id)
        setView('chat')
        setIsOpen(true)
      },
      openCreateTicket: () => {
        setSelectedTicketId(null)
        setView('create')
      },
      openHome: () => {
        setSelectedTicketId(null)
        setView('home')
      },
      openList: () => {
        setSelectedTicketId(null)
        setView('list')
      },
    }),
    [isOpen, view, selectedTicketId],
  )

  return <SupportContext.Provider value={value}>{children}</SupportContext.Provider>
}

export function useSupport() {
  const context = useContext(SupportContext)
  if (!context) throw new Error('useSupport must be used within SupportProvider')
  return context
}
