import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { StorefrontRenderer } from './StorefrontRenderer'
import type { PublicStorefront } from '../../../lib/types'

function makeData(): PublicStorefront {
  return {
    profile: {
      id: 'creator-1',
      username: 'tester',
      name: 'Tester',
      avatar_url: null,
      bio: 'Bio',
      social_links: {},
      storefront_visible: true,
    },
    config: {
      components: [
        { kind: 'text', visible: true, text: { content: 'Hello world', alignment: 'left' } },
        { kind: 'button', visible: true, button: { label: 'Click me', url: 'https://example.com' } },
      ],
      theme: {},
    },
    products: [],
    sessions: [],
    testimonials: [],
    faq: [],
    stats: {},
  } as unknown as PublicStorefront
}

describe('StorefrontRenderer keys (D-003)', () => {
  afterEach(() => cleanup())

  it('renders editor frames without React key warnings', () => {
    const errors: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(String(args[0]))
    })
    try {
      render(
        <MemoryRouter>
          <StorefrontRenderer
            data={makeData()}
            editor={{ selectedKind: null, onSelect: () => {} }}
          />
        </MemoryRouter>,
      )
      expect(screen.getByText('Hello world')).toBeInTheDocument()
      expect(errors.filter((m) => m.includes('unique "key" prop'))).toEqual([])
    } finally {
      spy.mockRestore()
    }
  })
})
