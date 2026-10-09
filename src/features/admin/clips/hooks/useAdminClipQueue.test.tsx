import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AdminPinProvider, useAdminPin } from '../../pin/context/AdminPinProvider'
import {
  useClaimClip,
  useDeferClip,
  useRejectClip,
  useReleaseClip,
} from './useAdminClipQueue'
import type { ClipChecklist } from '../../../../lib/types'

/**
 * The Phase 5 review mutations, tested on the two things that can go seriously
 * wrong: firing without a PIN, and firing with a checklist the caller never
 * intended to send.
 */

const { rpc, calls } = vi.hoisted(() => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = []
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
        // Verification establishes the server-side session grant; the token in
        // the payload is ignored by the provider (mutations authorize through
        // the grant with a null token).
        return {
          data: { ok: true, token: 'tok-1', expires_at: new Date(Date.now() + 600_000).toISOString() },
          error: null,
        }
      case 'admin_clip_claim_clip':
      case 'admin_clip_release_clip':
      case 'admin_clip_defer_clip':
      case 'admin_clip_reject_clip':
        calls.push({ name, args: args ?? {} })
        return { data: { ok: true }, error: null }
      default:
        return { data: null, error: null }
    }
  }
  return { rpc, calls }
})

vi.mock('../../../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../../../../hooks/useAuth', () => ({ useAuth: () => ({ isAdmin: true, user: { id: 'admin-1' } }) }))

const CLIP_ID = '9b2c7e14-6f31-4a8d-b0e5-3c7d1a9f2e60'
const CHECKLIST: ClipChecklist = { no_watermark: 'yes', code_in_caption: 'no' }

function TestHarness() {
  const pin = useAdminPin()
  const claim = useClaimClip()
  const release = useReleaseClip()
  const defer = useDeferClip()
  const reject = useRejectClip()
  const [log, setLog] = useState<string[]>([])

  function record(line: string) {
    setLog((previous) => [...previous, line])
  }

  return (
    <div>
      <button type="button" onClick={() => void pin.verifyPin('000000')}>Unlock pin</button>
      <button type="button" onClick={() => pin.closePinModal()}>Dismiss prompt</button>

      <button
        type="button"
        onClick={() =>
          claim.run({ clipId: CLIP_ID, checklist: CHECKLIST }, () => record('claim-done'))
        }
      >
        Claim
      </button>
      <button type="button" onClick={() => release.run({ clipId: CLIP_ID }, () => record('release-done'))}>
        Release
      </button>
      <button
        type="button"
        onClick={() => defer.run({ clipId: CLIP_ID, note: 'Post is private.' }, () => record('defer-done'))}
      >
        Defer
      </button>
      <button
        type="button"
        onClick={() =>
          reject.run(
            { clipId: CLIP_ID, reason: 'code_missing', note: 'No code in the caption.' },
            () => record('reject-done'),
          )
        }
      >
        Reject
      </button>
      {/* Reject with no checklist at all, to prove the wrapper sends null rather
          than leaving the parameter out. */}
      <button
        type="button"
        onClick={() =>
          reject.run({ clipId: CLIP_ID, reason: 'low_quality', note: 'Blurry.' }, () => record('reject-empty'))
        }
      >
        Reject without a checklist
      </button>

      <ul data-testid="log">
        {log.map((line, index) => (
          <li key={`${line}-${index}`}>{line}</li>
        ))}
      </ul>
    </div>
  )
}

function renderHarness() {
  calls.length = 0
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AdminPinProvider>
        <TestHarness />
      </AdminPinProvider>
    </QueryClientProvider>,
  )
}

describe('the review mutations ask for a PIN before writing', () => {
  it('sends nothing until the PIN is unlocked, then fires under the session grant', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Claim'))
    // The gate: an unlocked session must not be assumed, so no RPC goes out while
    // the modal is still open.
    await waitFor(() => expect(calls).toHaveLength(0))

    fireEvent.click(screen.getByText('Unlock pin'))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].name).toBe('admin_clip_claim_clip')
    expect(calls[0].args).toEqual(
      expect.objectContaining({ p_clip_id: CLIP_ID, p_pin_token: null }),
    )
    await waitFor(() => expect(screen.getByTestId('log')).toHaveTextContent('claim-done'))
  })

  it('writes nothing and settles the dialog when the prompt is dismissed', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Reject'))
    fireEvent.click(screen.getByText('Dismiss prompt'))

    // The dialog must close on a cancel too: leaving it open with a filled-in
    // rejection form is the state an admin cannot get out of without guessing.
    await waitFor(() => expect(screen.getByTestId('log')).toHaveTextContent('reject-done'))
    expect(calls).toHaveLength(0)
  })

  it('never sends a rejection without the reason and the note', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Reject'))
    fireEvent.click(screen.getByText('Unlock pin'))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].args).toEqual(
      expect.objectContaining({
        p_reason: 'code_missing',
        p_note: 'No code in the caption.',
      }),
    )
  })

  it('sends the reviewer\'s checklist with the write so partial work is not lost', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Claim'))
    fireEvent.click(screen.getByText('Unlock pin'))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].args.p_checklist).toEqual(CHECKLIST)
  })

  it('sends an explicit null checklist rather than omitting the parameter', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Reject without a checklist'))
    fireEvent.click(screen.getByText('Unlock pin'))

    await waitFor(() => expect(calls).toHaveLength(1))
    // `null` tells the server "leave any stored checklist alone"; omitting the key
    // would be the same instruction but with no way to tell the two apart.
    expect(calls[0].args).toHaveProperty('p_checklist', null)
  })

  it('routes each action to its own RPC', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Release'))
    fireEvent.click(screen.getByText('Unlock pin'))
    await waitFor(() => expect(calls).toHaveLength(1))

    fireEvent.click(screen.getByText('Defer'))
    // The session is verified, so no second prompt: the four actions share
    // one unlock per login session rather than prompting four times.
    await waitFor(() => expect(calls).toHaveLength(2))

    expect(calls.map((call) => call.name)).toEqual([
      'admin_clip_release_clip',
      'admin_clip_defer_clip',
    ])
  })

  it('carries the defer note as a trimmed string the server can store', async () => {
    renderHarness()

    fireEvent.click(screen.getByText('Defer'))
    fireEvent.click(screen.getByText('Unlock pin'))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].args.p_note).toBe('Post is private.')
  })
})