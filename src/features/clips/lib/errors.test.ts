import { describe, expect, it } from 'vitest'
import { CLIP_JOIN_ERROR_COPY, CLIP_JOIN_REASON_META } from './clipMeta'
import { clipRpcError, creatorActionError } from './errors'

describe('clipRpcError', () => {
  it('maps a known code to creator-facing copy', () => {
    for (const code of Object.keys(CLIP_JOIN_ERROR_COPY)) {
      const error = clipRpcError({ code, message: 'boom', details: '' })
      expect(error.message.startsWith(CLIP_JOIN_ERROR_COPY[code])).toBe(true)
    }
  })

  it('maps a raised exception whose message is the code itself', () => {
    expect(clipRpcError('campaign_full').message).toBe(CLIP_JOIN_ERROR_COPY.campaign_full)
    expect(clipRpcError('not_authorized').message).toBe(CLIP_JOIN_ERROR_COPY.not_authorized)
  })

  it('maps an unknown raised code to the fallback rather than leaking it', () => {
    expect(clipRpcError('something_invented').message).toBe(creatorActionError)
  })

  it('never surfaces a PostgREST code or SQL fragment', () => {
    const samples: unknown[] = [
      { code: 'PGRST202', message: 'function does not exist', details: 'schema cache' },
      { message: 'duplicate key value violates unique constraint "clip_participations_clip_code_key"' },
      'relation "public.clip_campaigns" does not exist',
    ]
    for (const sample of samples) {
      const message = clipRpcError(sample).message
      expect(message).toBe(creatorActionError)
      expect(message).not.toMatch(/PGRST|SQLSTATE|unique constraint|relation "public/i)
    }
  })

  it('appends a server detail only when it is not an infrastructure code', () => {
    const withDetail = clipRpcError({ code: 'campaign_full', message: '', details: 'limit is 10' })
    expect(withDetail.message).toContain('limit is 10')

    const withPgCode = clipRpcError({ code: 'PGRST202', message: 'campaign_full', details: 'limit is 10' })
    expect(withPgCode.message).toBe(CLIP_JOIN_ERROR_COPY.campaign_full)
  })

  it('uses the caller-supplied fallback', () => {
    expect(clipRpcError({ code: 'X' }, 'Could not save that.').message).toBe('Could not save that.')
  })

  it('survives null, undefined and a bare Error', () => {
    expect(clipRpcError(null).message).toBe(creatorActionError)
    expect(clipRpcError(undefined).message).toBe(creatorActionError)
    expect(clipRpcError(new Error('network down')).message).toBe(creatorActionError)
  })

  it('does not throw on a message that is only whitespace', () => {
    expect(clipRpcError({ code: '', message: '   ', details: '  ' }).message).toBe(creatorActionError)
  })
})

describe('join reason metadata', () => {
  it('has an entry for every reason the RPC can return', () => {
    for (const reason of ['already_joined', 'starts_on', 'ended', 'campaign_full'] as const) {
      expect(CLIP_JOIN_REASON_META[reason]).toBeDefined()
    }
  })
})
