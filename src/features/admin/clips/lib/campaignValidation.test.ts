import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLIP_LIMITS, STORAGE_BUCKETS } from '../../../../lib/constants'
import { isValidClipBannerUrl, isValidClipDriveUrl, validateClipCampaign } from './campaignValidation'

/**
 * The banner URL rule, tested against the two places it is written down.
 *
 * This file exists because of a real failure: the pattern shipped in Phase 1 was
 * missing `storage/v1`, so EVERY banner this app uploaded - by its own
 * validation, by `admin_clip_create_campaign` and by the column CHECK - was
 * refused as an external link. A test that only restated the client's regex
 * would have passed the whole time. So these tests compile the SQL pattern out
 * of the migrations and compare behaviour, which is the only way the two can be
 * shown to agree rather than merely to look similar.
 */

const SCHEMA_MIGRATION = resolve(
  process.cwd(),
  'supabase/migrations/20261001000001_clipping_schema.sql',
)
const BANNER_FIX_MIGRATION = resolve(
  process.cwd(),
  'supabase/migrations/20261006000000_clipping_banner_url_fix.sql',
)

function read(path: string): string {
  return readFileSync(path, 'utf8')
}

/** The pattern the column CHECK enforces, taken from the migration that last
 *  defined it. The fix migration re-adds the constraint, so it - not the Phase 1
 *  text - is what the database is running today. */
function sqlBannerPattern(sql: string): string {
  const match = /banner_url\s*~\s*'([^']+)'/.exec(sql)
  if (!match) throw new Error('No banner_url pattern found in the migration')
  return match[1]
}

/** The URLs that must match, and the ones that must not. Both rules are checked
 *  against each side so a divergence shows up whichever way it moves. */
const BANNER_URLS = {
  accepted: [
    // What supabase.storage.getPublicUrl actually returns for this app.
    `https://ssexwmtmwkoilivtacpk.supabase.co/storage/v1/object/public/${STORAGE_BUCKETS.clipBanners}/campaign/banner.png`,
    `https://ssexwmtmwkoilivtacpk.supabase.co/storage/v1/object/public/${STORAGE_BUCKETS.clipBanners}/a/b/c.jpg?width=800`,
    'https://my-project.supabase.co/storage/v1/object/public/clip-banners/x.webp',
  ],
  refused: [
    // The pre-fix shape - the bug that made every banner fail validation.
    'https://ssexwmtmwkoilivtacpk.supabase.co/object/public/clip-banners/x.png',
    'https://ssexwmtmwkoilivtacpk.supabase.co/public/clip-banners/x.png',
    // Right host, wrong bucket: a thumbnail URL is not a banner.
    'https://ssexwmtmwkoilivtacpk.supabase.co/storage/v1/object/public/product-thumbnails/x.png',
    // Anything not hosted on supabase.co's public storage.
    'https://cdn.example.com/clip-banners/x.png',
    'http://ssexwmtmwkoilivtacpk.supabase.co/storage/v1/object/public/clip-banners/x.png',
    'file:///clip-banners/x.png',
    '',
  ],
}

describe('banner URL validation', () => {
  const schema = read(SCHEMA_MIGRATION)
  const fix = read(BANNER_FIX_MIGRATION)

  it('accepts the URLs supabase storage hands back', () => {
    for (const url of BANNER_URLS.accepted) {
      expect(isValidClipBannerUrl(url), url).toBe(true)
    }
  })

  it('refuses everything that is not a public clip-banners URL', () => {
    for (const url of BANNER_URLS.refused) {
      expect(isValidClipBannerUrl(url), url).toBe(false)
    }
  })

  it('compiles the SQL pattern and finds it agrees with the client pattern', () => {
    const sql = new RegExp(sqlBannerPattern(fix))
    for (const url of BANNER_URLS.accepted) {
      expect(sql.test(url), `sql should accept ${url}`).toBe(true)
      expect(CLIP_LIMITS.bannerUrlPattern.test(url), `client should accept ${url}`).toBe(true)
    }
    for (const url of BANNER_URLS.refused) {
      expect(sql.test(url), `sql should refuse ${url}`).toBe(false)
      expect(CLIP_LIMITS.bannerUrlPattern.test(url), `client should refuse ${url}`).toBe(false)
    }
  })

  it('is fixed in the bug-fix migration, which is where the CHECK now lives', () => {
    // The fix must drop the constraint before re-adding it, or the ALTER fails
    // against the definition Phase 1 wrote.
    expect(fix).toMatch(/drop constraint if exists clip_campaigns_banner_url_check/)
    expect(fix).toMatch(/add constraint clip_campaigns_banner_url_check/)
    expect(sqlBannerPattern(fix)).toMatch(/\/storage\/v1\/object\/public\/clip-banners\//)
    // And the original text must still be recognisable as the broken one, so a
    // reader can see what changed.
    expect(schema).toMatch(/supabase\\\.co\/object\/public\/clip-banners\//)
  })

  it('keeps the CHECK and both campaign RPCs on one pattern', () => {
    // Three places test a banner - the column CHECK, admin_clip_create_campaign
    // and admin_clip_update_campaign - and the fix migration's own closing note
    // asks that they stay in step. All three are quoted literals beginning with
    // `^https`; the header comment is not quoted, so it cannot be mistaken for
    // one.
    const patterns = [...fix.matchAll(/'(\^https[^']*clip-banners\/)'/g)].map((match) => match[1])
    expect(patterns).toHaveLength(3)
    expect(new Set(patterns).size).toBe(1)
    expect(new RegExp(patterns[0])).toEqual(new RegExp(sqlBannerPattern(fix)))
  })

  it('accepts a campaign form whose banner came from the uploader', () => {
    const result = validateClipCampaign({
      title: 'Monsoon sale clips',
      banner_url: BANNER_URLS.accepted[0],
      description: 'Post a clip of the sale.',
      instructions: 'Use code MONSOON in the caption.',
      drive_url: 'https://drive.google.com/drive/folders/abc',
      platforms: ['instagram'],
      budget_total: '5000',
      payout_per_1k_views: '500',
      min_reward_threshold: '100',
      max_reward_per_submission: '2000',
      participant_limit: '50',
      max_clips_per_creator: '5',
      starts_at: '2026-10-01',
      ends_at: '2026-11-01',
    })
    expect(result.errors.banner_url).toBeUndefined()
    expect(result.valid).toBe(true)
  })
})

describe('drive URL validation', () => {
  it('accepts a Drive link and refuses anything else', () => {
    expect(isValidClipDriveUrl('https://drive.google.com/drive/folders/abc')).toBe(true)
    expect(isValidClipDriveUrl('https://drive.google.com/file/d/xyz/view')).toBe(true)
    expect(isValidClipDriveUrl('https://example.com/drive/folders/abc')).toBe(false)
    expect(isValidClipDriveUrl('')).toBe(false)
  })
})
