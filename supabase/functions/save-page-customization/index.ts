// save-page-customization — the ONLY write path for per-entity page design.
//
// Request:  { action: 'draft'|'publish'|'unpublish'|'reset',
//             entityType: 'product'|'session', entityId: uuid,
//             config?: PageCustomizationConfig, expectedVersion?: number }
// Response: 200 { ok: true, data: PageCustomization | null }
//           400 { ok: false, error, errors? }   validation / bad request
//           401 { ok: false, error }            no/invalid JWT
//           403 { ok: false, error }            not a creator / suspended / unowned / unverified publish
//           409 { ok: false, error, current? }  stale version (another tab saved first)
//           500 { ok: false, error }            server error
//
// Concurrency is optimistic: `expectedVersion` is compared against the current
// draft_version (draft) or published_version (publish). A mismatch is a 409 and
// never writes, so a retry can never create a duplicate version snapshot.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { logError, logEvent, requestIdFor, serve } from '../_shared/http.ts'
import { enforceRateLimit } from '../_shared/ratelimit.ts'
import {
  normalizeAndValidatePageConfig,
  PAGE_SCHEMA_VERSION,
  type EntityType,
} from './config.ts'

// C7: no wildcard. The shared `serve()` wrapper stamps the correct
// per-request Access-Control-Allow-Origin (allowlisted origins only).
const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ACTIONS = new Set(['draft', 'publish', 'unpublish', 'reset'])
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const rid = requestIdFor(req)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ ok: false, error: 'Server misconfigured' }, 500)
  }

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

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

  // C4: bound page-design writes per creator (DB-backed, shared across instances).
  const limited = await enforceRateLimit(service, 'save_page_customization', `user:${user.id}`, 60, 60)
  if (limited) return limited

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }
  if (!isRecord(body)) return json({ ok: false, error: 'Request body must be an object' }, 400)

  const action = typeof body.action === 'string' ? body.action : ''
  if (!ACTIONS.has(action)) return json({ ok: false, error: 'Invalid action' }, 400)

  const entityType = body.entityType as EntityType
  if (entityType !== 'product' && entityType !== 'session') {
    return json({ ok: false, error: 'Invalid entity type' }, 400)
  }

  const entityId = typeof body.entityId === 'string' ? body.entityId : ''
  if (!UUID_RE.test(entityId)) return json({ ok: false, error: 'Invalid entity id' }, 400)

  const expectedVersion =
    typeof body.expectedVersion === 'number' && Number.isInteger(body.expectedVersion)
      ? body.expectedVersion
      : undefined

  // Verify the entity exists AND belongs to the caller. Table is fixed by the
  // (already validated) entity type, never taken from the client.
  const table = entityType === 'product' ? 'products' : 'sessions'
  const { data: entity } = await service
    .from(table)
    .select('id, creator_id, status')
    .eq('id', entityId)
    .maybeSingle()
  if (!entity) return json({ ok: false, error: 'Offering not found' }, 400)
  if (entity.creator_id !== user.id) return json({ ok: false, error: 'Forbidden' }, 403)

  // A visual config may never be published onto an unpublished offering.
  if (action === 'publish') {
    const liveStatus = entityType === 'product' ? 'published' : 'active'
    if (entity.status !== liveStatus) {
      return json(
        {
          ok: false,
          error:
            entityType === 'product'
              ? 'Publish the product before publishing its page design.'
              : 'Activate the session before publishing its page design.',
        },
        400,
      )
    }
    if (!user.email_confirmed_at) {
      return json({ ok: false, error: 'Verify your email address to publish.' }, 403)
    }
  }

  let validatedConfig: Record<string, unknown> | null = null
  if (action === 'draft' || action === 'publish') {
    const normalized = normalizeAndValidatePageConfig(body.config, entityType, user.id)
    if (!normalized.ok) {
      return json({ ok: false, error: normalized.errors[0], errors: normalized.errors }, 400)
    }
    validatedConfig = normalized.config as unknown as Record<string, unknown>
  }

  const { data: existing } = await service
    .from('page_customizations')
    .select('*')
    .eq('owner_id', user.id)
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .maybeSingle()

  // Optimistic concurrency check (never writes on mismatch).
  if (expectedVersion !== undefined && existing) {
    const current = action === 'publish' ? existing.published_version : existing.draft_version
    if (current !== expectedVersion) {
      return json(
        { ok: false, error: 'This page was changed somewhere else. Reload to continue.', current },
        409,
      )
    }
  }

  const now = new Date().toISOString()

  try {
    if (!existing) {
      // reset / unpublish with nothing stored is a no-op.
      if (action === 'reset' || action === 'unpublish') return json({ ok: true, data: null }, 200)

      const insertRow: Record<string, unknown> = {
        owner_id: user.id,
        entity_type: entityType,
        entity_id: entityId,
        schema_version: PAGE_SCHEMA_VERSION,
        draft_config: validatedConfig,
        draft_version: 1,
      }
      if (action === 'publish') {
        insertRow.published_config = validatedConfig
        insertRow.published_version = 1
        insertRow.status = 'published'
        insertRow.published_at = now
      }

      const { data: inserted, error: insertError } = await service
        .from('page_customizations')
        .insert(insertRow)
        .select('*')
        .single()
      if (insertError || !inserted) throw insertError ?? new Error('insert failed')

      if (action === 'publish') {
        await service.from('page_customization_versions').insert({
          customization_id: inserted.id,
          version: inserted.published_version,
          config: validatedConfig,
        })
      }
      return json({ ok: true, data: inserted }, 200)
    }

    const patch: Record<string, unknown> = { schema_version: PAGE_SCHEMA_VERSION }
    if (action === 'draft') {
      patch.draft_config = validatedConfig
      patch.draft_version = existing.draft_version + 1
    } else if (action === 'publish') {
      patch.published_config = validatedConfig
      patch.draft_config = validatedConfig
      patch.published_version = existing.published_version + 1
      patch.draft_version = existing.draft_version + 1
      patch.status = 'published'
      patch.published_at = now
    } else if (action === 'unpublish') {
      patch.status = 'draft'
    } else if (action === 'reset') {
      // Reset returns the page fully to its default layout: the working copy is
      // cleared AND any published snapshot is withdrawn. Prior snapshots remain
      // in page_customization_versions for audit.
      patch.draft_config = null
      patch.draft_version = 0
      patch.published_config = null
      patch.published_version = 0
      patch.status = 'draft'
      patch.published_at = null
    }

    const { data: updated, error: updateError } = await service
      .from('page_customizations')
      .update(patch)
      .eq('id', existing.id)
      .select('*')
      .single()
    if (updateError || !updated) throw updateError ?? new Error('update failed')

    if (action === 'publish') {
      const { error: versionError } = await service.from('page_customization_versions').insert({
        customization_id: updated.id,
        version: updated.published_version,
        config: validatedConfig,
      })
      if (versionError) throw versionError
    }

    logEvent(rid, 'save-page-customization', 'saved', { ref: updated?.id, step: 'ok' })
    return json({ ok: true, data: updated }, 200)
  } catch (error) {
    logError(rid, 'save-page-customization', 'save_failed', { error: (error as Error)?.message })
    return json({ ok: false, error: 'Could not save page design' }, 500)
  }
})
