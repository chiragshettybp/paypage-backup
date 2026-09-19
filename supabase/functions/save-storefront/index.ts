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
} as const

const ACCENT_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const DEFAULT_ACCENT = '#7c3aed'

interface StorefrontConfig {
  heroTitle: string
  tagline: string
  accentColor: string
  backgroundUrl: string | null
  bannerText: string
  showProducts: boolean
  showSessions: boolean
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

  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    config: { heroTitle, tagline, accentColor, backgroundUrl, bannerText, showProducts, showSessions },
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