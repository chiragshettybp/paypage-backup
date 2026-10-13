import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemesModal } from './ThemesModal'
import { DEFAULT_STOREFRONT_CONFIG, defaultComponents } from '../lib/storefront'
import type { PublishedTheme } from '../../admin/themes/lib/themesTypes'

const { applyTheme, fetchPublishedThemes, log } = vi.hoisted(() => {
  const log: string[] = []
  const applyTheme = vi.fn(async () => {
    log.push('apply')
    return { ok: true, applied_theme_id: 'theme-1', theme_name: 'Coral', accent: '#8c1d2f' }
  })
  const fetchPublishedThemes = vi.fn()
  return { applyTheme, fetchPublishedThemes, log }
})

vi.mock('../../admin/themes/lib/themesApi', () => ({
  creatorApplyTheme: applyTheme,
  fetchPublishedThemes,
}))

vi.mock('@heroui/react', async () => {
  const actual = await vi.importActual<typeof import('@heroui/react')>('@heroui/react')
  return { ...actual, toast: { success: vi.fn(), danger: vi.fn() } }
})

vi.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'creator-1' }, profile: { username: 'ravi' } }),
}))

const publishedTheme: PublishedTheme = {
  id: 'theme-1',
  name: 'Coral',
  description: 'Warm coral',
  thumbnail_url: null,
  theme_config: { ...DEFAULT_STOREFRONT_CONFIG, components: defaultComponents() },
  used_by: 0,
  created_at: '2026-09-23T00:00:00.000Z',
}

function renderModal(props: { ensureStorefront?: () => Promise<void> } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <ThemesModal
        isOpen
        onOpenChange={vi.fn()}
        currentAppliedThemeId={null}
        ensureStorefront={props.ensureStorefront}
      />
    </QueryClientProvider>,
  )
}

async function confirmApply() {
  fireEvent.click(await screen.findByRole('button', { name: 'Apply' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Apply theme' }))
}

describe('ThemesModal apply ordering', () => {
  beforeEach(() => {
    log.length = 0
    applyTheme.mockClear()
    fetchPublishedThemes.mockReset()
    fetchPublishedThemes.mockResolvedValue([publishedTheme])
  })

  it('materializes the storefront BEFORE applying a theme, so a brand-new creator never hits storefront_not_found', async () => {
    const ensureStorefront = vi.fn(async () => {
      log.push('ensure')
    })

    renderModal({ ensureStorefront })
    await confirmApply()

    await waitFor(() => expect(applyTheme).toHaveBeenCalledWith('theme-1'))
    expect(log).toEqual(['ensure', 'apply'])
    expect(ensureStorefront).toHaveBeenCalledTimes(1)
  })

  it('does not block apply when no ensure callback is provided', async () => {
    renderModal()
    await confirmApply()

    await waitFor(() => expect(applyTheme).toHaveBeenCalledWith('theme-1'))
    expect(log).toEqual(['apply'])
  })

  it('surfaces an ensure failure instead of applying the theme', async () => {
    const ensureStorefront = vi.fn(async () => {
      throw new Error('Could not save storefront.')
    })

    renderModal({ ensureStorefront })
    await confirmApply()

    await waitFor(() => expect(ensureStorefront).toHaveBeenCalledTimes(1))
    expect(applyTheme).not.toHaveBeenCalled()
  })
})
