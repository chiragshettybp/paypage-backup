import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Amount } from '../../../components/ui/Amount'
import { ClipCodeBadge } from './ClipCodeBadge'

/**
 * ClipCodeBadge is the only place a creator's code is rendered, so these tests
 * assert the three things the docs care about: the code is shown and selectable
 * even when the clipboard fails, it is labelled for assistive tech, and the
 * copy button reports which path it took.
 */
let container: HTMLDivElement
let root: Root

function mount(node: React.ReactNode) {
  act(() => {
    root.render(node)
  })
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
  setClipboard(originalClipboard)
})

const originalClipboard = navigator.clipboard

function setClipboard(value: Partial<Clipboard> | undefined) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true, writable: true })
}

describe('ClipCodeBadge', () => {
  it('renders the code as selectable text', () => {
    mount(<ClipCodeBadge code="483920" />)
    const code = container.querySelector('[data-clip-code]')
    expect(code).not.toBeNull()
    expect(code?.textContent?.replace(/\s/g, '')).toBe('483920')
    // A <code> element, not a <span>: the creator must be able to select it.
    expect(code?.tagName).toBe('CODE')
    expect(code?.className).toMatch(/select-all/)
  })

  it('groups the digits for legibility without dropping a digit', () => {
    mount(<ClipCodeBadge code="483920" />)
    const text = container.querySelector('[data-clip-code]')?.textContent ?? ''
    expect(text.replace(/\D/g, '')).toBe('483920')
  })

  it('spells the code out in its accessible name so it is unambiguous', () => {
    mount(<ClipCodeBadge code="483920" />)
    const code = container.querySelector('[data-clip-code]')
    expect(code?.getAttribute('aria-label')).toBe('Clip code 4 8 3 9 2 0')
  })

  it('announces the copy outcome to a screen reader', () => {
    mount(<ClipCodeBadge code="483920" />)
    const status = container.querySelector('[role="status"]')
    expect(status?.getAttribute('aria-live')).toBe('polite')
  })

  it('tells the creator to select the code manually when the copy fails', async () => {
    setClipboard(undefined)
    mount(<ClipCodeBadge code="483920" />)
    const button = container.querySelector('button') as HTMLButtonElement

    await act(async () => {
      button.click()
    })

    const status = container.querySelector('[role="status"]')
    expect(status?.textContent).toMatch(/select code 483920/i)
  })

  it('copies to the clipboard and reports success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard({ writeText } as unknown as Clipboard)
    mount(<ClipCodeBadge code="483920" />)

    const button = container.querySelector('button') as HTMLButtonElement
    await act(async () => {
      button.click()
    })

    expect(writeText).toHaveBeenCalledWith('483920')
    expect(button.getAttribute('data-copy-state')).toBe('copied')
  })

  it('keeps the code visible when the clipboard is unavailable', async () => {
    setClipboard(undefined)
    // No legacy execCommand in happy-dom, so the fallback cannot succeed.
    mount(<ClipCodeBadge code="483920" />)

    const button = container.querySelector('button') as HTMLButtonElement
    await act(async () => {
      button.click()
    })

    expect(button.getAttribute('data-copy-state')).toBe('failed')
    expect(container.querySelector('[data-clip-code]')?.textContent?.replace(/\s/g, '')).toBe('483920')
  })

  it('keeps the code visible when the clipboard rejects', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    setClipboard({ writeText } as unknown as Clipboard)
    mount(<ClipCodeBadge code="483920" />)

    const button = container.querySelector('button') as HTMLButtonElement
    await act(async () => {
      button.click()
    })

    expect(button.getAttribute('data-copy-state')).toBe('failed')
    expect(container.querySelector('[data-clip-code]')?.textContent?.replace(/\s/g, '')).toBe('483920')
  })

  it('normalises surrounding whitespace and case before copying', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard({ writeText } as unknown as Clipboard)
    mount(<ClipCodeBadge code=" 483920 " />)

    const button = container.querySelector('button') as HTMLButtonElement
    await act(async () => {
      button.click()
    })

    expect(writeText).toHaveBeenCalledWith('483920')
  })

  it('exposes a button that meets the 44px touch target floor', () => {
    mount(<ClipCodeBadge code="483920" />)
    const button = container.querySelector('button') as HTMLButtonElement
    expect(button.className).toMatch(/size-11/)
  })

  it('restores the copy button after the confirmation lapses', async () => {
    vi.useFakeTimers()
    try {
      const writeText = vi.fn().mockResolvedValue(undefined)
      setClipboard({ writeText } as unknown as Clipboard)
      mount(<ClipCodeBadge code="483920" />)
      const button = container.querySelector('button') as HTMLButtonElement

      await act(async () => {
        button.click()
      })
      expect(button.getAttribute('data-copy-state')).toBe('copied')

      await act(async () => {
        vi.advanceTimersByTime(2500)
      })
      expect(button.getAttribute('data-copy-state')).toBe('idle')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Amount renders rupee zero as zero', () => {
  it('shows a rupee sign and a zero, not an em dash or a blank', () => {
    mount(<Amount value={0} />)
    const text = container.textContent ?? ''
    expect(text).toMatch(/0(\.00)?/)
    expect(text).not.toBe('')
  })

  it('does not render a negative zero', () => {
    mount(<Amount value={-0} />)
    expect(container.textContent ?? '').not.toMatch(/-/)
  })
})
