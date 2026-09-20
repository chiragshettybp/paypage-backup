// save-storefront — upsert + publish/unpublish a creator's storefront config.
//
// The client triggers this with the owner's JWT. We validate the config
// server-side (service role) because the owner-only RLS row write would trust
// the client too much; this is the single enforced write path for config.
//
// Request:  { config: StorefrontConfig, publish: boolean }
// Response: 200 { ok: true, data: CreatorStorefront }
//           400 { ok: false, error, errors? }   validation failed
//           401 { ok: false, error }            no/invalid JWT
//           403 { ok: false, error }            not a creator / suspended / unverified publish
//           500 { ok: false, error }            server error

import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const STOREFRONT_LIMITS = {
  heroTitle: 60,
  tagline: 140,
  bannerText: 120,
  fontFamily: 80,
  badgeLabel: 40,
  badgeIcon: 24,
  cardTitle: 80,
  cardDescription: 280,
  cardLinkLabel: 60,
  cardLinkUrl: 300,
  textContent: 1400,
  buttonLabel: 80,
  buttonUrl: 300,
} as const

const ACCENT_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const DEFAULT_ACCENT = '#7c3aed'

const COMPONENT_KINDS = new Set([
  'profile',
  'stats',
  'badges',
  'testimonials',
  'categories',
  'products',
  'sessions',
  'custom_card',
  'text',
  'button',
  'testimonial_cta',
  'faq',
  'footer',
])

const THEME_FALLBACK: Record<string, string> = {
  headerBackground: '#145932',
  headerText: '#ffffff',
  pageBackground: '#f4efe6',
  primaryText: '#161616',
  secondaryText: '#6b7280',
  accent: '#f5a623',
  buttonBackground: '#161616',
  buttonText: '#ffffff',
  cardBackground: '#ffffff',
  cardBorder: '#f3f4f6',
  badgeBackground: '#eef2ff',
  badgeText: '#434ce8',
  tabActiveBackground: '#161616',
  tabActiveText: '#ffffff',
  tabInactiveBackground: '#ece6d9',
  tabInactiveText: '#161616',
  fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
}

const COLOR_THEME_KEYS = Object.keys(THEME_FALLBACK).filter((key) => key !== 'fontFamily')

interface StoredComponent {
  kind: string
  visible: boolean
  [key: string]: unknown
}

interface StoredTheme {
  [key: string]: string
}

interface StorefrontConfig {
  heroTitle: string
  tagline: string
  accentColor: string
  backgroundUrl: string | null
  bannerText: string
  showProducts: boolean
  showSessions: boolean
  showTestimonials: boolean
  components: StoredComponent[]
  theme: StoredTheme
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function text(v: unknown, max: number, key: string, required: boolean, errors: string[]): string {
  if (typeof v !== 'string') {
    if (required || v !== undefined) errors.push(`${key} must be a string`)
    return ''
  }
  const cleaned = v.trim().slice(0, max)
  if (required && !cleaned) errors.push(`${key} is required`)
  return cleaned
}

function boolFrom(v: unknown, key: string, errors: string[]): boolean {
  if (typeof v !== 'boolean') {
    if (v !== undefined) errors.push(`${key} must be a boolean`)
    return true
  }
  return v
}

function isOwnStorefrontImage(url: string, ownerId: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && u.pathname.startsWith(`/storage/v1/object/public/storefront-images/${ownerId}/`)
  } catch {
    return false
  }
}

function hexColor(v: unknown, key: string, errors: string[]): string {
  if (typeof v !== 'string' || !v.trim()) {
    if (v !== undefined) errors.push(`${key} must be a hex color like #5b6ee1`)
    return THEME_FALLBACK[key] ?? ''
  }
  const cleaned = v.trim().slice(0, 7)
  if (!ACCENT_COLOR_RE.test(cleaned)) {
    errors.push(`${key} must be a hex color like #5b6ee1`)
    return THEME_FALLBACK[key] ?? ''
  }
  return cleaned
}

function normalizeTheme(input: unknown): { theme: StoredTheme; errors: string[] } {
  if (input === undefined || input === null) {
    return { theme: { ...THEME_FALLBACK }, errors: [] }
  }
  if (!isRecord(input)) return { theme: { ...THEME_FALLBACK }, errors: ['theme must be an object'] }

  const errors: string[] = []
  const theme: StoredTheme = { ...THEME_FALLBACK }

  for (const key of COLOR_THEME_KEYS) theme[key] = hexColor(input[key], key, errors)

  if (input.fontFamily !== undefined && input.fontFamily !== null) {
    if (typeof input.fontFamily !== 'string') {
      errors.push('theme.fontFamily must be a string')
    } else {
      theme.fontFamily = input.fontFamily.trim().slice(0, STOREFRONT_LIMITS.fontFamily) || THEME_FALLBACK.fontFamily
    }
  }

  const contentType = input.contentType
  if (contentType !== undefined && contentType !== null && contentType !== 'products' && contentType !== 'grid') {
    errors.push('theme.contentType must be "products" or "grid"')
  }

  return { theme, errors }
}

function cleanStringValue(v: unknown, key: string, max: number, errors: string[]): string | null {
  if (typeof v !== 'string') {
    if (v !== undefined && v !== null) errors.push(`${key} must be a string`)
    return null
  }
  const cleaned = v.trim().slice(0, max)
  if (!cleaned) return null
  return cleaned
}

function normalizeComponent(entry: unknown, errors: string[], index: number): StoredComponent | null {
  if (!isRecord(entry)) {
    errors.push(`components[${index}] must be an object`)
    return null
  }
  const kind = typeof entry.kind === 'string' ? entry.kind : ''
  if (!COMPONENT_KINDS.has(kind)) {
    errors.push(`components[${index}] has invalid kind`)
    return null
  }
  const visible = typeof entry.visible === 'boolean' ? entry.visible : true

  const component: StoredComponent = { kind, visible }

  if (kind === 'badges') {
    const badges: Array<{ label: string; icon: string; kind: string }> = []
    if (Array.isArray(entry.badges)) {
      for (const raw of entry.badges) {
        if (!isRecord(raw)) continue
        const label = cleanStringValue(raw.label, 'badge label', STOREFRONT_LIMITS.badgeLabel, errors) ?? ''
        if (!label) continue
        const icon = cleanStringValue(raw.icon, 'badge icon', STOREFRONT_LIMITS.badgeIcon, errors) ?? 'sparkle'
        const badgeKind = raw.kind === 'outline' || raw.kind === 'gold' || raw.kind === 'accent' ? raw.kind : 'accent'
        badges.push({ label, icon, kind: badgeKind })
        if (badges.length >= 8) break
      }
    }
    component.badges = badges
  } else if (kind === 'custom_card') {
    if (isRecord(entry.card)) {
      const card: Record<string, unknown> = {}
      const title = cleanStringValue(entry.card.title, 'card title', STOREFRONT_LIMITS.cardTitle, errors)
      const description = cleanStringValue(entry.card.description, 'card description', STOREFRONT_LIMITS.cardDescription, errors)
      if (title) card.title = title
      else card.title = ''
      card.description = description ?? ''
      const icon = cleanStringValue(entry.card.icon, 'card icon', STOREFRONT_LIMITS.badgeIcon, errors)
      card.icon = icon ?? 'sparkle'
      const linkLabel = cleanStringValue(entry.card.linkLabel, 'card link label', STOREFRONT_LIMITS.cardLinkLabel, errors)
      card.linkLabel = linkLabel ?? null
      const linkUrl = cleanStringValue(entry.card.linkUrl, 'card link url', STOREFRONT_LIMITS.cardLinkUrl, errors)
      card.linkUrl = linkUrl ?? null
      component.card = card
    } else {
      component.card = { title: '', description: '', icon: 'sparkle', linkLabel: null, linkUrl: null }
    }
  } else if (kind === 'text') {
    if (isRecord(entry.text)) {
      const content = cleanStringValue(entry.text.content, 'text content', STOREFRONT_LIMITS.textContent, errors) ?? ''
      const align = entry.text.align === 'center' || entry.text.align === 'right' ? entry.text.align : 'left'
      component.text = { content, align }
    } else {
      component.text = { content: '', align: 'left' }
    }
  } else if (kind === 'button') {
    if (isRecord(entry.button)) {
      const label = cleanStringValue(entry.button.label, 'button label', STOREFRONT_LIMITS.buttonLabel, errors) ?? ''
      const url = cleanStringValue(entry.button.url, 'button url', STOREFRONT_LIMITS.buttonUrl, errors) ?? ''
      component.button = { label, url }
    } else {
      component.button = { label: '', url: '' }
    }
  } else if (kind === 'testimonial_cta') {
    if (isRecord(entry.cta)) {
      const content = cleanStringValue(entry.cta.content, 'cta content', STOREFRONT_LIMITS.textContent, errors) ?? ''
      const align = entry.cta.align === 'left' || entry.cta.align === 'right' ? entry.cta.align : 'center'
      component.cta = { content, align }
    } else {
      component.cta = { content: '', align: 'center' }
    }
  }

  return component
}

function normalizeComponents(input: unknown, errors: string[]): StoredComponent[] {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) {
    errors.push('components must be an array')
    return []
  }
  const seen = new Set<string>()
  const components: StoredComponent[] = []
  for (let index = 0; index < input.length && components.length < 40; index += 1) {
    const component = normalizeComponent(input[index], errors, index)
    if (!component) continue
    if (seen.has(component.kind)) continue
    seen.add(component.kind)
    components.push(component)
  }
  return components
}

function normalizeAndValidate(
  input: unknown,
  ownerId: string,
): { ok: true; config: StorefrontConfig } | { ok: false; errors: string[] } {
  if (!isRecord(input)) return { ok: false, errors: ['config must be an object'] }

  const errors: string[] = []

  const heroTitle = text(input.heroTitle, STOREFRONT_LIMITS.heroTitle, 'heroTitle', false, errors)
  const tagline = text(input.tagline, STOREFRONT_LIMITS.tagline, 'tagline', false, errors)
  const bannerText = text(input.bannerText, STOREFRONT_LIMITS.bannerText, 'bannerText', false, errors)
  const accentColor =
    typeof input.accentColor === 'string' && input.accentColor.trim()
      ? input.accentColor.trim().slice(0, 7)
      : DEFAULT_ACCENT
  if (!ACCENT_COLOR_RE.test(accentColor)) errors.push('accentColor must be a hex color like #7c3aed')
  const showProducts = boolFrom(input.showProducts, 'showProducts', errors)
  const showSessions = boolFrom(input.showSessions, 'showSessions', errors)
  const showTestimonials = boolFrom(input.showTestimonials, 'showTestimonials', errors)

  let backgroundUrl: string | null = null
  if (typeof input.backgroundUrl === 'string' && input.backgroundUrl.trim()) {
    const candidate = input.backgroundUrl.trim()
    if (!isOwnStorefrontImage(candidate, ownerId)) {
      errors.push('backgroundUrl must be an image uploaded to your storefront')
    } else {
      backgroundUrl = candidate
    }
  } else if (input.backgroundUrl !== undefined && input.backgroundUrl !== null) {
    errors.push('backgroundUrl must be a string or null')
  }

  const { theme, errors: themeErrors } = normalizeTheme(input.theme)
  errors.push(...themeErrors)
  const components = normalizeComponents(input.components, errors)

  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    config: {
      heroTitle,
      tagline,
      accentColor,
      backgroundUrl,
      bannerText,
      showProducts,
      showSessions,
      showTestimonials,
      components,
      theme,
    },
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ ok: false, error: 'Server misconfigured' }, 500)
  }

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  // Resolve the caller from their JWT (never trust the body for identity).
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!jwt) return json({ ok: false, error: 'Unauthorized' }, 401)

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  })
  const { data: { user }, error: authError } = await caller.auth.getUser()
  if (authError || !user) return json({ ok: false, error: 'Unauthorized' }, 401)

  const { data: profile } = await service
    .from('profiles')
    .select('id, role, is_suspended')
    .eq('id', user.id)
    .single()
  if (!profile || profile.role !== 'creator' || profile.is_suspended) {
    return json({ ok: false, error: 'Forbidden' }, 403)
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }
  if (!isRecord(body)) return json({ ok: false, error: 'Request body must be an object' }, 400)

  const normalized = normalizeAndValidate(body.config, user.id)
  if (!normalized.ok) {
    return json({ ok: false, error: normalized.errors[0], errors: normalized.errors }, 400)
  }
  const publish = typeof body.publish === 'boolean' ? body.publish : true

  // Drafts may be saved at any time, but going live requires a verified email.
  if (publish && !user.email_confirmed_at) {
    return json({ ok: false, error: 'Verify your email address to publish your storefront.' }, 403)
  }

  const { data: existing } = await service
    .from('creator_storefront')
    .select('published_at')
    .eq('creator_id', user.id)
    .maybeSingle()

  const now = new Date().toISOString()
  const publishedAt = publish ? (existing?.published_at ?? now) : null

  const { data: row, error } = await service
    .from('creator_storefront')
    .upsert(
      {
        creator_id: user.id,
        config: normalized.config,
        is_published: publish,
        published_at: publishedAt,
      },
      { onConflict: 'creator_id' },
    )
    .select('*')
    .single()

  if (error) {
    console.error('save-storefront upsert error:', error.message)
    return json({ ok: false, error: 'Could not save storefront' }, 500)
  }

  return json({ ok: true, data: row }, 200)
})