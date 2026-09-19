import { SOCIAL_PLATFORMS } from '../../../lib/constants'
import type { StoreJson } from '../../../lib/types'

export type SocialKey = (typeof SOCIAL_PLATFORMS)[number]['key']

export type SocialErrors = Partial<Record<SocialKey, string>>

export type SocialLinks = Record<SocialKey, string>

export const EMPTY_SOCIAL_LINKS: SocialLinks = {
  instagram: '',
  youtube: '',
  linkedin: '',
  x: '',
}

export const SOCIAL_KEYS = SOCIAL_PLATFORMS.map((platform) => platform.key) as SocialKey[]

export function parseSocialLinks(value: Record<string, unknown> | null | undefined): SocialLinks {
  const source = value ?? {}
  const result = { ...EMPTY_SOCIAL_LINKS }
  for (const key of SOCIAL_KEYS) {
    if (typeof source[key] === 'string') result[key] = (source[key] as string).trim()
  }
  return result
}

export function normalizeSocialLinks(links: SocialLinks): SocialLinks {
  const result = { ...EMPTY_SOCIAL_LINKS }
  for (const key of SOCIAL_KEYS) {
    const raw = links[key].trim()
    if (!raw) {
      result[key] = ''
      continue
    }
    result[key] = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  }
  return result
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.hostname.includes('.') : false
  } catch {
    return false
  }
}

export function validateSocialLinks(links: SocialLinks): {
  errors: SocialErrors
  normalized: SocialLinks
  count: number
} {
  const normalized = normalizeSocialLinks(links)
  const errors: SocialErrors = {}
  let count = 0

  for (const key of SOCIAL_KEYS) {
    const value = normalized[key]
    if (!value) continue
    if (!isValidUrl(value)) {
      errors[key] = 'Enter a valid link (e.g. https://instagram.com/yourname).'
      continue
    }
    count += 1
  }

  return { errors, normalized, count }
}

export function toStoreJson(links: SocialLinks): StoreJson {
  const json: StoreJson = {}
  for (const key of SOCIAL_KEYS) {
    const value = links[key].trim()
    if (value) json[key] = value
  }
  return json
}
