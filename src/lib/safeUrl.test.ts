import { describe, expect, it } from 'vitest'
import { safeHref, safeUrl } from './safeUrl'

describe('safeUrl — allowed schemes', () => {
  it('allows https, http, and mailto', () => {
    expect(safeUrl('https://example.com/x')).toBe('https://example.com/x')
    expect(safeUrl('http://example.com')).toBe('http://example.com')
    expect(safeUrl('mailto:hi@example.com')).toBe('mailto:hi@example.com')
  })

  it('allows same-origin paths, fragments, and trims whitespace', () => {
    expect(safeUrl('/@username')).toBe('/@username')
    expect(safeUrl('#pricing')).toBe('#pricing')
    expect(safeUrl('  https://example.com  ')).toBe('https://example.com')
  })
})

describe('safeUrl — blocked execution vectors', () => {
  it('rejects javascript: in any casing or with whitespace tricks', () => {
    expect(safeUrl('javascript:alert(1)')).toBeUndefined()
    expect(safeUrl('  JaVaScRiPt:alert(document.cookie)')).toBeUndefined()
    expect(safeUrl('java\tscript:alert(1)')).toBeUndefined()
  })

  it('rejects data:, vbscript:, and protocol-relative URLs', () => {
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined()
    expect(safeUrl('vbscript:msgbox')).toBeUndefined()
    expect(safeUrl('//evil.example.com')).toBeUndefined()
  })

  it('rejects empty, whitespace, and non-string values', () => {
    expect(safeUrl('')).toBeUndefined()
    expect(safeUrl('   ')).toBeUndefined()
    expect(safeUrl(null)).toBeUndefined()
    expect(safeUrl(undefined)).toBeUndefined()
  })
})

describe('safeHref — anchor fallback', () => {
  it('returns a safe URL or # so the anchor never executes', () => {
    expect(safeHref('https://ok.example')).toBe('https://ok.example')
    expect(safeHref('javascript:alert(1)')).toBe('#')
    expect(safeHref(undefined)).toBe('#')
  })
})
