import { describe, expect, it } from 'vitest'
import { isCaptchaEnabled } from './captcha'

describe('isCaptchaEnabled', () => {
  it('is enabled only for a non-blank key', () => {
    expect(isCaptchaEnabled('0x4AAAAAAABKexamplekeysite')).toBe(true)
    expect(isCaptchaEnabled('  key  ')).toBe(true)
  })

  it('is disabled for blank/absent keys', () => {
    expect(isCaptchaEnabled('')).toBe(false)
    expect(isCaptchaEnabled('   ')).toBe(false)
    expect(isCaptchaEnabled(null)).toBe(false)
    expect(isCaptchaEnabled(undefined)).toBe(false)
  })
})
