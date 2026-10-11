import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { OnboardingPage } from './OnboardingPage'

const h = vi.hoisted(() => ({
  auth: { loading: false, profileLoading: false, isProfileComplete: false, profile: null },
}))

vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => h.auth }))

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const mod = (await importOriginal()) as typeof import('@tanstack/react-query')
  return {
    ...mod,
    useMutation: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  }
})

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/dashboard" element={<div>Dashboard reached</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const baseProfile = {
  id: 'user-1',
  name: 'Test User',
  username: null,
  bio: '',
  avatar_url: null,
}

function setAuth(overrides: Partial<typeof h.auth>) {
  Object.assign(
    h.auth,
    { loading: false, profileLoading: false, isProfileComplete: false, profile: baseProfile },
    overrides,
  )
}

describe('OnboardingPage redirect gate (D-002)', () => {
  afterEach(() => {
    cleanup()
    setAuth({})
  })

  it('redirects a directly-visiting complete profile to /dashboard', () => {
    setAuth({ isProfileComplete: true })
    renderAt('/onboarding')
    expect(screen.getByText('Dashboard reached')).toBeInTheDocument()
  })

  it('keeps an incomplete entrant in the wizard', () => {
    setAuth({ isProfileComplete: false })
    renderAt('/onboarding')
    expect(screen.getByRole('heading', { name: 'Set up your profile' })).toBeInTheDocument()
  })

  it('does not bounce mid-wizard when the profile completes', () => {
    setAuth({ isProfileComplete: false })
    const view = renderAt('/onboarding')
    expect(screen.getByRole('heading', { name: 'Set up your profile' })).toBeInTheDocument()
    // Simulate finishing an early step (e.g. username): profile flips complete.
    setAuth({ isProfileComplete: true })
    view.rerender(
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/dashboard" element={<div>Dashboard reached</div>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.queryByText('Dashboard reached')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Set up your profile' })).toBeInTheDocument()
  })
})
