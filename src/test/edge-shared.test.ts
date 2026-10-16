import { describe, expect, it } from 'vitest'
import { defaultOrigins, isOriginAllowed, parseOrigins } from '../../supabase/functions/_shared/corsPolicy'
import { safeLinkOrNull } from '../../supabase/functions/_shared/url'

describe('C7 isOriginAllowed', () => {
  const allowlist = [...defaultOrigins(), 'https://app.example.com', 'https://www.example.com/']

  it('allows configured origins and normalizes trailing slashes', () => {
    expect(isOriginAllowed('https://app.example.com', allowlist)).toBe(true)
    expect(isOriginAllowed('https://www.example.com/', allowlist)).toBe(true)
    expect(isOriginAllowed('http://localhost:5173', allowlist)).toBe(true)
  })

  it('allows vercel deployment hosts', () => {
    expect(isOriginAllowed('https://paypage.vercel.app', allowlist)).toBe(true)
    expect(isOriginAllowed('https://paypage-git-main-user.vercel.app', allowlist)).toBe(true)
  })

  it('rejects unknown, empty, and malformed origins', () => {
    expect(isOriginAllowed('https://evil.example.com', allowlist)).toBe(false)
    expect(isOriginAllowed('https://evil.vercel.app.attacker.com', allowlist)).toBe(false)
    expect(isOriginAllowed('', allowlist)).toBe(false)
    expect(isOriginAllowed(null, allowlist)).toBe(false)
    expect(isOriginAllowed(undefined, allowlist)).toBe(false)
    expect(isOriginAllowed('not a url', allowlist)).toBe(false)
  })

  it('never treats a wildcard value as an allow-list entry', () => {
    expect(isOriginAllowed('https://anything.example', ['*'])).toBe(false)
    expect(isOriginAllowed('*', allowlist)).toBe(false)
  })
})

describe('C7 parseOrigins', () => {
  it('splits, trims, normalizes and drops blanks', () => {
    expect(parseOrigins(' https://a.com/ , https://b.com ,, ')).toEqual(['https://a.com', 'https://b.com'])
    expect(parseOrigins(null)).toEqual([])
    expect(parseOrigins('')).toEqual([])
  })
})

describe('C5 safeLinkOrNull', () => {
  it('keeps allowed link forms', () => {
    expect(safeLinkOrNull('https://example.com/x')).toBe('https://example.com/x')
    expect(safeLinkOrNull('http://example.com')).toBe('http://example.com')
    expect(safeLinkOrNull('mailto:hi@example.com')).toBe('mailto:hi@example.com')
    expect(safeLinkOrNull('/@creator')).toBe('/@creator')
    expect(safeLinkOrNull('#section')).toBe('#section')
  })

  it('drops dangerous or empty values', () => {
    expect(safeLinkOrNull('javascript:alert(1)')).toBeNull()
    expect(safeLinkOrNull('  javascript:alert(1)')).toBeNull()
    expect(safeLinkOrNull('data:text/html,<script>')).toBeNull()
    expect(safeLinkOrNull('vbscript:msgbox')).toBeNull()
    expect(safeLinkOrNull('//evil.example.com')).toBeNull()
    expect(safeLinkOrNull('')).toBeNull()
    expect(safeLinkOrNull('   ')).toBeNull()
    expect(safeLinkOrNull(null)).toBeNull()
    expect(safeLinkOrNull(undefined)).toBeNull()
  })
})
