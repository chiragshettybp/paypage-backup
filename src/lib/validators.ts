import { RESERVED_USERNAMES } from './constants'
import { ACCENT_COLOR_DEFAULT, STOREFRONT_LIMITS } from './constants'
import type { StorefrontConfig } from './types'
import { supabase } from './supabase'
import { DEFAULT_STOREFRONT_THEME } from '../features/storefront/lib/storefront'

export type UsernameCheck =
  | { valid: true; reason: null }
  | { valid: false; reason: 'length' | 'format' | 'reserved' }

export function usernameRules(): Record<string, string> {
  return {
    length: '3-20 characters',
    format: 'Starts with a letter, uses lowercase letters, numbers, and single underscores',
    reserved: 'Not a reserved word like admin',
  }
}

export function validateUsernameFormat(value: string): UsernameCheck {
  const v = value.trim().toLowerCase()
  if (v.length < 3 || v.length > 20) return { valid: false, reason: 'length' }
  if (!/^[a-z][a-z0-9_]*$/.test(v)) return { valid: false, reason: 'format' }
  if (/^.*_$/.test(v) || /__/.test(v)) return { valid: false, reason: 'format' }
  if (RESERVED_USERNAMES.includes(v)) return { valid: false, reason: 'reserved' }
  return { valid: true, reason: null }
}

export type UsernameAvailability = { available: boolean; reason: string | null }

export async function checkUsernameAvailability(
  username: string,
  excludeId?: string,
): Promise<UsernameAvailability> {
  const format = validateUsernameFormat(username)
  if (!format.valid) return { available: false, reason: format.reason }
  const { data, error } = await supabase.rpc('username_available', {
    p_username: username.trim().toLowerCase(),
    p_exclude_id: excludeId ?? null,
  })
  if (error) throw error
  return data as unknown as UsernameAvailability
}

export function validateEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim())
}

export function validatePhone(value: string): boolean {
  const digits = value.replace(/\D/g, '')
  return /^[6-9]\d{9}$/.test(digits)
}

export function generateUsernameSuggestions(name: string, count = 5): string[] {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 15)
  if (!/^[a-z]/.test(base)) return []

  const suggestions = new Set<string>()
  suggestions.add(base)

  const firstLast = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
  if (firstLast.length >= 2) {
    const fn = firstLast[0]
    const ln = firstLast[firstLast.length - 1]
    suggestions.add(`${fn}${ln}`)
    suggestions.add(`${fn[0]}${ln}`)
    suggestions.add(`${fn}${ln[0]}`)
    suggestions.add(`${fn}.${ln}`)
  }

  let num = 1
  while (suggestions.size < count && num < 100) {
    suggestions.add(`${base}${num}`)
    num++
  }

  const reserved = new Set(RESERVED_USERNAMES)
  return Array.from(suggestions).filter((s) => !reserved.has(s)).slice(0, count)
}

export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 10 && /^[6-9]/.test(digits)) return digits
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return value.trim()
}

export interface PasswordRule {
  key: 'min' | 'lower' | 'upper' | 'digit' | 'symbol'
  label: string
}

export const PASSWORD_RULES: PasswordRule[] = [
  { key: 'min', label: 'At least 8 characters' },
  { key: 'lower', label: 'At least one lowercase letter' },
  { key: 'upper', label: 'At least one uppercase letter' },
  { key: 'digit', label: 'At least one number' },
  { key: 'symbol', label: 'At least one symbol, like ! or @' },
]

export function passwordChecks(password: string): Record<string, boolean> {
  return {
    min: password.length >= 8,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  }
}

export function isStrongPassword(password: string): boolean {
  const c = passwordChecks(password)
  return Object.values(c).every(Boolean)
}

export function passwordStrength(password: string): 'none' | 'weak' | 'medium' | 'strong' {
  if (!password) return 'none'
  const passed = Object.values(passwordChecks(password)).filter(Boolean).length
  if (passed <= 2) return 'weak'
  if (passed <= 4) return 'medium'
  return 'strong'
}

export function errorMessage(error: unknown): string {
  if (!error) return 'Something went wrong. Try again.'
  if (typeof error === 'string') return error
  if (error instanceof Error) {
    const message = error.message
    const friendly = friendlyAuthError(message)
    return friendly
  }
  if (typeof error === 'object' && error !== null) {
    const e = error as { message?: unknown; error_description?: unknown; code?: unknown; details?: unknown }
    if (typeof e.error_description === 'string') return friendlyAuthError(e.error_description)
    const code = typeof e.code === 'string' ? e.code : ''
    const message = typeof e.message === 'string' ? e.message : ''
    const details = typeof e.details === 'string' ? e.details : ''
    if (code === '23505' || /duplicate key/i.test(message)) {
      if (/username/i.test(message) || /username/i.test(details)) {
        return 'That username was just taken. Choose another.'
      }
      return 'Already in use. Try another.'
    }
    if (message) return friendlyAuthError(message)
  }
  return 'Something went wrong. Try again.'
}

function friendlyAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Invalid email or password.'
  if (m.includes('already registered')) return 'An account with this email already exists. Log in instead.'
  if (m.includes('email not confirmed')) return 'Verify your email before logging in.'
  if (m.includes('password should be at least')) return 'Password must be 8+ characters with upper, lower, number, and symbol.'
  if (m.includes('new password should be different from the old password')) return 'Choose a different password from your current one.'
  if (m.includes('recovery')) return 'This reset link is invalid or expired. Request a new one.'
  if (m.includes('invalid otp') || m.includes('otp')) return 'This link is invalid or expired. Request a new one.'
  if (m.includes('rate limit')) return 'Too many tries. Wait a few minutes, then try again.'
  if (m.includes('too many requests')) return 'Too many tries. Wait a few minutes, then try again.'
  return message
}

export function isUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

const ACCENT_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export type StorefrontConfigResult =
  | { valid: true; config: StorefrontConfig }
  | { valid: false; errors: string[] }

export function validateStorefrontConfig(input: Partial<StorefrontConfig>): StorefrontConfigResult {
  const errors: string[] = []

  const heroTitle =
    typeof input.heroTitle === 'string' ? input.heroTitle.trim().slice(0, STOREFRONT_LIMITS.heroTitle) : ''
  const tagline = typeof input.tagline === 'string' ? input.tagline.trim().slice(0, STOREFRONT_LIMITS.tagline) : ''
  const bannerText =
    typeof input.bannerText === 'string' ? input.bannerText.trim().slice(0, STOREFRONT_LIMITS.bannerText) : ''

  const accentColor =
    typeof input.accentColor === 'string' && input.accentColor.trim()
      ? input.accentColor.trim().slice(0, 7)
      : ACCENT_COLOR_DEFAULT
  if (!ACCENT_COLOR_RE.test(accentColor)) errors.push('Accent color must be a hex color like #fef004')

  if (typeof input.showProducts !== 'undefined' && typeof input.showProducts !== 'boolean') {
    errors.push('Show products must be a boolean')
  }
  if (typeof input.showSessions !== 'undefined' && typeof input.showSessions !== 'boolean') {
    errors.push('Show sessions must be a boolean')
  }

  let backgroundUrl: string | null = null
  if (typeof input.backgroundUrl === 'string' && input.backgroundUrl.trim()) {
    backgroundUrl = input.backgroundUrl.trim()
    try {
      const u = new URL(backgroundUrl)
      if (u.protocol !== 'https:') errors.push('Background image must be a secure https URL')
    } catch {
      errors.push('Background image must be a valid URL')
    }
  } else if (input.backgroundUrl !== undefined && input.backgroundUrl !== null) {
    errors.push('Background image must be a URL or empty')
  }

  if (errors.length > 0) return { valid: false, errors }

  return {
    valid: true,
    config: {
      heroTitle,
      tagline,
      accentColor,
      backgroundUrl,
      bannerText,
      showProducts: input.showProducts ?? true,
      showSessions: input.showSessions ?? true,
      showTestimonials: input.showTestimonials ?? true,
      components: [],
      theme: { ...DEFAULT_STOREFRONT_THEME, accent: accentColor },
    },
  }
}