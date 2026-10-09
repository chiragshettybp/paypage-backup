import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AdminPinProvider } from '../../pin/context/AdminPinProvider'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import { useSaveTheme } from './useAdminThemes'

const { rpc, saveCalls } = vi.hoisted(() => {
  const saveCalls: Array<Record<string, unknown>> = []
  const rpc = async (name: string, args?: Record<string, unknown>) => {
    switch (name) {
      case 'admin_pin_status':
        return {
          data: {
            pin_set: true,
            set_at: null,
            last_changed_at: null,
            expiry_minutes: 10,
            failed_attempts: 0,
            rate_limited: false,
          },
          error: null,
        }
      case 'admin_verify_access':
        return {
          data: { ok: true, token: 'tok-1', expires_at: '2026-09-23T00:10:00.000Z' },
          error: null,
        }
      case 'admin_save_theme':
        saveCalls.push(args ?? {})
        return { data: { ok: true, id: 'theme-1', status: 'draft', created: true }, error: null }
      default:
        return { data: null, error: null }
    }
  }
  return { rpc, saveCalls }
})

vi.mock('../../../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../../../../hooks/useAuth', () => ({ useAuth: () => ({ isAdmin: true, user: { id: 'admin-1' } }) }))

function TestHarness() {
  const pin = useAdminPin()
  const save = useSaveTheme()
  const [result, setResult] = useState('idle')

  async function runSave() {
    setResult('pending')
    try {
      const res = await save.mutateAsync({
        id: null,
        name: 'Test Theme',
        description: '',
        status: 'draft',
      })
      setResult(`ok:${res.id ?? ''}`)
    } catch (caught) {
      setResult(`err:${(caught as Error).name}`)
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void runSave()}>Save theme</button>
      <button type="button" onClick={() => void pin.verifyPin('000000')}>Unlock pin</button>
      <button type="button" onClick={() => pin.closePinModal()}>Dismiss prompt</button>
      <span data-testid="save-result">{result}</span>
    </div>
  )
}

function renderHarness() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  saveCalls.length = 0
  return render(
    <QueryClientProvider client={client}>
      <AdminPinProvider>
        <TestHarness />
      </AdminPinProvider>
    </QueryClientProvider>,
  )
}

describe('useSaveTheme unlock-resume', () => {
  it('waits for the PIN modal, then auto-fires the save under the session grant', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Save theme'))
    await waitFor(() => expect(saveCalls).toHaveLength(0))

    fireEvent.click(screen.getByText('Unlock pin'))

    await waitFor(() => expect(saveCalls).toHaveLength(1))
    expect(saveCalls[0]).toEqual(expect.objectContaining({ p_pin_token: null }))
    await waitFor(() => expect(screen.getByTestId('save-result')).toHaveTextContent('ok:theme-1'))
  })

  it('cancels quietly when the prompt is dismissed before unlocking', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Save theme'))
    fireEvent.click(screen.getByText('Dismiss prompt'))

    await waitFor(() => expect(screen.getByTestId('save-result')).toHaveTextContent('err:AdminUnlockCancelled'))
    expect(saveCalls).toHaveLength(0)
  })
})