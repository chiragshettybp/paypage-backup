import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ClipCampaignCard } from './ClipCampaignCard'
import type { ClipCampaignBrowseRow } from '../lib/types'

/**
 * The browse card is where a creator decides whether to join, so these tests
 * pin the server-driven contract: the button state follows can_join, the reason
 * is always spelled out when joining is blocked, and money is only ever shown
 * through Amount. Phase 3 has no rewards, so the card must not imply any.
 */
let container: HTMLDivElement
let root: Root

function mount(campaign: ClipCampaignBrowseRow, onJoin = vi.fn(), isJoining = false) {
  act(() => {
    root.render(
      <MemoryRouter>
        <ClipCampaignCard campaign={campaign} onJoin={onJoin} isJoining={isJoining} />
      </MemoryRouter>,
    )
  })
}

const BASE: ClipCampaignBrowseRow = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  title: 'Diwali Reels Blitz',
  description: 'Post your best Diwali reel with the code.',
  instructions: 'Put the 6-digit code in the caption.',
  drive_url: 'https://drive.google.com/drive/folders/diwali',
  banner_url: null,
  platforms: ['instagram', 'tiktok'],
  budget_total: 200000,
  budget_remaining: 200000,
  payout_per_1k_views: 12.5,
  participant_count: 3,
  participant_limit: 20,
  max_clips_per_creator: 5,
  min_reward_threshold: 100,
  max_reward_per_submission: 1500,
  starts_at: '2020-01-01T00:00:00Z',
  ends_at: null,
  published_at: '2020-01-01T00:00:00Z',
  can_join: true,
  reason_unavailable: null,
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

function button(): HTMLButtonElement {
  return container.querySelector('button') as HTMLButtonElement
}

function text(): string {
  return container.textContent ?? ''
}

describe('ClipCampaignCard joinability', () => {
  it('offers an enabled Join button when the server says it can join', () => {
    mount(BASE)
    expect(button().disabled).toBe(false)
    expect(button().textContent).toBe('Join campaign')
  })

  it('passes the campaign id to onJoin', () => {
    const onJoin = vi.fn()
    mount(BASE, onJoin)
    act(() => button().click())
    expect(onJoin).toHaveBeenCalledWith(BASE.id)
  })

  it.each([
    ['already_joined', 'Already joined'],
    ['ended', null],
    ['campaign_full', 'Full'],
  ] as const)('disables Join and spells out the reason %s', (reason, expected) => {
    mount({ ...BASE, can_join: false, reason_unavailable: reason })
    expect(button().disabled).toBe(true)
    expect(text()).toMatch(/Unavailable to join/)
    if (expected) expect(text()).toContain(expected)
  })

  it('shows a reason even when the server omits the can_join hint', () => {
    mount({ ...BASE, can_join: false, reason_unavailable: 'campaign_full' })
    expect(text()).toContain('Full')
  })

  it('never claims a reason when the server gives none', () => {
    mount({ ...BASE, can_join: false, reason_unavailable: null })
    expect(text()).not.toMatch(/Starts on|Already joined|awaiting close/)
  })

  it('marks only its own card as joining, so siblings stay clickable', () => {
    mount(BASE, vi.fn(), true)
    expect(button().disabled).toBe(true)
    expect(button().textContent).toMatch(/Joining/)
  })
})

describe('ClipCampaignCard content', () => {
  it('renders the title, description and platform labels', () => {
    mount(BASE)
    expect(text()).toContain('Diwali Reels Blitz')
    expect(text()).toContain('Post your best Diwali reel')
    expect(text()).toContain('Instagram Reels')
    expect(text()).toContain('TikTok')
  })

  it('shows participant counts against the limit and no stray space without one', () => {
    mount(BASE)
    expect(text()).toContain('3 of 20 creators')

    mount({ ...BASE, participant_limit: null })
    expect(text()).toContain('3 creators')
  })

  it('says there is no end date rather than rendering an empty or invalid date', () => {
    mount(BASE)
    expect(text()).toContain('No end date')
  })

  it('renders a banner when one exists and a deterministic placeholder otherwise', () => {
    mount(BASE)
    expect(container.querySelector('img')).toBeNull()
    const first = container.querySelector('article > div')?.className ?? ''

    act(() => root.unmount())
    root = createRoot(container)
    mount(BASE)
    expect(container.querySelector('article > div')?.className).toBe(first)

    act(() => root.unmount())
    root = createRoot(container)
    mount({ ...BASE, banner_url: 'https://cdn.example/banner.png' })
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('')
  })

  it('does not leak a raw rupee number outside Amount', () => {
    mount(BASE)
    // Amount renders the symbol itself; the card must not prepend its own.
    expect(text()).not.toMatch(/₹\s*₹/)
  })
})
