import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AdminPinProvider, useAdminPin } from './AdminPinProvider'
import { AdminUnlockCancelled } from '../../lib/pin'

/**
 * One PIN verification per login session.
 *
 * The grant lives server-side: a fresh mount restores verification without
 * prompting, every action after the first runs silently, and only logout,
 * expiry, a failed PIN or an account switch returns the session to locked.
 */

const { rpc, calls, server, auth } = vi.hoisted(() => {
  const calls: Array<{ name: string }> = []
  const server = {
    grantVerified: false,
    grantExpiresAt: null as string | null,
    verifyShouldFail: false,
  }
  const auth = { isAdmin: true, userId: 'admin-1' as string | null }
  const rpc = async (name: string) => {
    calls.push({ name })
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
      case 'admin_pin_session_status':
        return {
          data: { verified: server.grantVerified, expires_at: server.grantExpiresAt },
          error: null,
        }
      case 'admin_verify_access':
        if (server.verifyShouldFail) return { data: { ok: false, error: 'invalid_pin' }, error: null }
        server.grantVerified = true
        server.grantExpiresAt = new Date(Date.now() + 12 * 3_600_000).toISOString()
        return { data: { ok: true, token: 'tok-1', expires_at: new Date().toISOString() }, error: null }
      case 'admin_pin_revoke_grant':
        server.grantVerified = false
        server.grantExpiresAt = null
        return { data: { ok: true, revoked: true }, error: null }
      default:
        return { data: null, error: null }
    }
  }
  return { rpc, calls, server, auth }
})

vi.mock('../../../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ isAdmin: auth.isAdmin, user: auth.userId ? { id: auth.userId } : null }),
}))

function Probe() {
  const pin = useAdminPin()
  const [outcome, setOutcome] = useState('pending')

  return (
    <div>
      <button
        type="button"
        onClick={() =>
          void pin
            .waitForUnlock()
            .then(() => setOutcome('unlocked'))
            .catch((error: unknown) => setOutcome(error instanceof AdminUnlockCancelled ? 'cancelled' : 'error'))
        }
      >
        Do admin action
      </button>
      <button type="button" onClick={() => void pin.verifyPin('000000')}>
        Unlock pin
      </button>
      <button type="button" onClick={() => void pin.verifyPin('bad').catch(() => {})}>Unlock pin wrong</button>
      <button type="button" onClick={() => pin.closePinModal()}>
        Dismiss prompt
      </button>
      <button type="button" onClick={() => pin.clearPin()}>
        Lock now
      </button>
      <span data-testid="outcome">{outcome}</span>
      <span data-testid="verified">{pin.sessionVerified ? 'yes' : 'no'}</span>
      <span data-testid="checking">{pin.sessionChecking ? 'yes' : 'no'}</span>
      <span data-testid="modal">{pin.modalOpen ? 'open' : 'closed'}</span>
    </div>
  )
}

function renderProvider() {
  calls.length = 0
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AdminPinProvider>
        <Probe />
      </AdminPinProvider>
    </QueryClientProvider>,
  )
}

function resetServer() {
  server.grantVerified = false
  server.grantExpiresAt = null
  server.verifyShouldFail = false
  auth.isAdmin = true
  auth.userId = 'admin-1'
}

async function settleChecking() {
  await waitFor(() => expect(screen.getByTestId('checking')).toHaveTextContent('no'))
}

describe('one PIN verification per login session', () => {
  it('restores a live server grant without prompting', async () => {
    resetServer()
    server.grantVerified = true
    renderProvider()
    await settleChecking()

    expect(screen.getByTestId('verified')).toHaveTextContent('yes')
    expect(screen.getByTestId('modal')).toHaveTextContent('closed')

    // An action runs straight through: no modal, no verification call.
    fireEvent.click(screen.getByText('Do admin action'))
    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('unlocked'))
    expect(screen.getByTestId('modal')).toHaveTextContent('closed')
    expect(calls.filter((call) => call.name === 'admin_verify_access')).toHaveLength(0)
  })

  it('prompts once, then runs every later action silently', async () => {
    resetServer()
    renderProvider()
    await settleChecking()
    expect(screen.getByTestId('verified')).toHaveTextContent('no')

    fireEvent.click(screen.getByText('Do admin action'))
    await waitFor(() => expect(screen.getByTestId('modal')).toHaveTextContent('open'))

    fireEvent.click(screen.getByText('Unlock pin'))
    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('unlocked'))
    expect(screen.getByTestId('verified')).toHaveTextContent('yes')
    expect(screen.getByTestId('modal')).toHaveTextContent('closed')

    // Second action: no modal, no second verification.
    fireEvent.click(screen.getByText('Do admin action'))
    await waitFor(() => expect(screen.getByTestId('modal')).toHaveTextContent('closed'))
    expect(calls.filter((call) => call.name === 'admin_verify_access')).toHaveLength(1)
  })

  it('cancels quietly when the prompt is dismissed', async () => {
    resetServer()
    renderProvider()
    await settleChecking()

    fireEvent.click(screen.getByText('Do admin action'))
    await waitFor(() => expect(screen.getByTestId('modal')).toHaveTextContent('open'))
    fireEvent.click(screen.getByText('Dismiss prompt'))

    await waitFor(() => expect(screen.getByTestId('outcome')).toHaveTextContent('cancelled'))
    expect(screen.getByTestId('verified')).toHaveTextContent('no')
    expect(screen.getByTestId('modal')).toHaveTextContent('closed')
  })

  it('never verifies on a failed PIN', async () => {
    resetServer()
    server.verifyShouldFail = true
    renderProvider()
    await settleChecking()

    fireEvent.click(screen.getByText('Do admin action'))
    await waitFor(() => expect(screen.getByTestId('modal')).toHaveTextContent('open'))
    fireEvent.click(screen.getByText('Unlock pin wrong'))

    // The modal reports the failure and stays open; the session stays locked.
    await waitFor(() => expect(screen.getByTestId('verified')).toHaveTextContent('no'))
    expect(screen.getByTestId('modal')).toHaveTextContent('open')
  })

  it('locking now ends verification and revokes the grant', async () => {
    resetServer()
    server.grantVerified = true
    renderProvider()
    await settleChecking()
    expect(screen.getByTestId('verified')).toHaveTextContent('yes')

    fireEvent.click(screen.getByText('Lock now'))
    await waitFor(() => expect(screen.getByTestId('verified')).toHaveTextContent('no'))
    expect(calls.filter((call) => call.name === 'admin_pin_revoke_grant')).toHaveLength(1)

    // The next action prompts again.
    fireEvent.click(screen.getByText('Do admin action'))
    await waitFor(() => expect(screen.getByTestId('modal')).toHaveTextContent('open'))
  })

  it('never reuses one admin’s verification for another account', async () => {
    resetServer()
    server.grantVerified = true
    const { rerender } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AdminPinProvider>
          <Probe />
        </AdminPinProvider>
      </QueryClientProvider>,
    )
    await settleChecking()
    expect(screen.getByTestId('verified')).toHaveTextContent('yes')

    // A different admin signs in on the same browser: the server holds no
    // grant for them, so the session returns to locked and the next action
    // prompts.
    server.grantVerified = false
    auth.userId = 'admin-2'
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AdminPinProvider>
          <Probe />
        </AdminPinProvider>
      </QueryClientProvider>,
    )
    await settleChecking()
    expect(screen.getByTestId('verified')).toHaveTextContent('no')

    fireEvent.click(screen.getByText('Do admin action'))
    await waitFor(() => expect(screen.getByTestId('modal')).toHaveTextContent('open'))
  })
})
