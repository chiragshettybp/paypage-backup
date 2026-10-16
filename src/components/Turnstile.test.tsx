import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const captchaEnabledMock = vi.fn()
const loadTurnstileScriptMock = vi.fn(() => Promise.resolve())

vi.mock('../lib/captcha', () => ({
  captchaEnabled: () => captchaEnabledMock(),
  loadTurnstileScript: () => loadTurnstileScriptMock(),
  TURNSTILE_SITE_KEY: 'test-site-key',
}))

import { Turnstile } from './Turnstile'

afterEach(() => {
  vi.clearAllMocks()
})

describe('Turnstile', () => {
  it('renders nothing when CAPTCHA is not configured', () => {
    captchaEnabledMock.mockReturnValue(false)
    const { container } = render(<Turnstile onToken={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
    expect(loadTurnstileScriptMock).not.toHaveBeenCalled()
  })

  it('renders the widget container and loads the script when configured', () => {
    captchaEnabledMock.mockReturnValue(true)
    render(<Turnstile onToken={vi.fn()} />)
    expect(screen.getByTestId('turnstile')).toBeInTheDocument()
    expect(loadTurnstileScriptMock).toHaveBeenCalled()
  })
})
