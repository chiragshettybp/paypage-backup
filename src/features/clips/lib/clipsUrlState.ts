import {
  parseListUrl,
  serializeListUrl,
  setListFilter,
  setListPage,
  setListSearch,
  type ListUrlOptions,
  type ListUrlState,
} from '../../../lib/listUrlState'

/**
 * URL-state contract for the creator Clips surface (/dashboard?view=clips):
 *
 *   tab    browse | mine | clips  - linkable and back-button safe (docs §9).
 *                                   'clips' is Phase 4's tab and shows an
 *                                   informational empty state in Phase 3.
 *   status participation status filter for My campaigns (blank = all)
 *   page   0-based
 *
 * Detail screens are sub-screens of the list rather than routes, so the list
 * filters survive opening one and a refresh restores it:
 *   campaign=<uuid>  the campaign detail screen (mutually exclusive with clip)
 *   clip=<uuid>      the submission detail screen
 * A malformed id, or both at once, is dropped rather than trusted - the id is
 * checked against the UUID shape here so a hand-edited `?campaign=..` never
 * reaches an RPC. `campaign` wins over `clip` when both validate: the campaign
 * is the parent screen a submission links back to.
 *
 * An unknown tab falls back to 'browse' and an unknown status is dropped rather
 * than trusted, so a hand-edited URL can never reach an RPC with a bad value.
 */
export type ClipsTab = 'browse' | 'mine' | 'clips'

const TABS: readonly ClipsTab[] = ['browse', 'mine', 'clips']

/** Phase 1 participation statuses; blank means "all". */
const PARTICIPATION_STATUSES = ['active', 'stopped', 'removed_by_admin', 'completed'] as const

const OPTIONS: ListUrlOptions = {
  filters: [{ key: 'status', values: [...PARTICIPATION_STATUSES] }],
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ClipsUrlState extends ListUrlState {
  tab: ClipsTab
  /** Campaign detail screen id, or null while the list is showing. */
  campaign: string | null
  /** Submission detail screen id, or null while the list is showing. */
  clip: string | null
}

/** The shared list helpers return a bare `ListUrlState`, which would drop the
 *  tab and the detail screens. Re-attach them so searching or paging never jumps
 *  back to Browse or closes an open detail screen. */
function keepTab(prev: ClipsUrlState, next: ListUrlState): ClipsUrlState {
  return { ...next, tab: prev.tab, campaign: prev.campaign, clip: prev.clip }
}

/** Read one id param: trimmed, lowercased, and dropped unless it is a UUID. */
function uuidParam(searchParams: URLSearchParams, key: string): string | null {
  const raw = searchParams.get(key)?.trim().toLowerCase() ?? ''
  return UUID_RE.test(raw) ? raw : null
}

export function parseClipsUrl(searchParams: URLSearchParams): ClipsUrlState {
  const base = parseListUrl(searchParams, OPTIONS)
  const tab = searchParams.get('tab')?.trim()

  const campaign = uuidParam(searchParams, 'campaign')
  // Mutually exclusive: with both present the campaign screen wins and the clip
  // id is dropped, so serialization can never write both back.
  const clip = campaign ? null : uuidParam(searchParams, 'clip')

  return {
    ...base,
    tab: tab && TABS.includes(tab as ClipsTab) ? (tab as ClipsTab) : 'browse',
    campaign,
    clip,
  }
}

export function serializeClipsUrl(state: ClipsUrlState): URLSearchParams {
  const params = serializeListUrl(state)
  params.set('view', 'clips')
  params.set('tab', state.tab)
  if (state.campaign) params.set('campaign', state.campaign)
  else if (state.clip) params.set('clip', state.clip)
  return params
}

export function setClipTab(prev: ClipsUrlState, tab: ClipsTab): ClipsUrlState {
  // Changing tab resets paging so tab 2 never opens on page 4.
  return { ...prev, tab, page: 0 }
}

export function setClipSearch(prev: ClipsUrlState, q: string): ClipsUrlState {
  return keepTab(prev, setListSearch(prev, q))
}

export function setClipStatus(prev: ClipsUrlState, status: string): ClipsUrlState {
  return keepTab(prev, setListFilter(prev, 'status', status))
}

export function setClipPage(prev: ClipsUrlState, page: number): ClipsUrlState {
  return keepTab(prev, setListPage(prev, page))
}

/**
 * Open the campaign detail screen. A malformed id is a no-op rather than a
 * state that would render an empty screen for a value no RPC can resolve.
 * The tab and filters are kept so Back returns to the exact list position.
 */
export function openClipCampaignDetail(prev: ClipsUrlState, id: string): ClipsUrlState {
  const normalized = id.trim().toLowerCase()
  if (!UUID_RE.test(normalized)) return prev
  return { ...prev, campaign: normalized, clip: null }
}

/**
 * Open the submission detail screen. Same contract as the campaign screen:
 * malformed id is a no-op, and opening one screen closes the other so the two
 * detail params can never both be set.
 */
export function openClipSubmissionDetail(prev: ClipsUrlState, id: string): ClipsUrlState {
  const normalized = id.trim().toLowerCase()
  if (!UUID_RE.test(normalized)) return prev
  return { ...prev, clip: normalized, campaign: null }
}

/** Close whichever detail screen is open, returning to the list as it was. */
export function closeClipDetail(prev: ClipsUrlState): ClipsUrlState {
  if (!prev.campaign && !prev.clip) return prev
  return { ...prev, campaign: null, clip: null }
}

export const CLIP_TABS: readonly { value: ClipsTab; label: string }[] = [
  { value: 'browse', label: 'Browse' },
  { value: 'mine', label: 'My campaigns' },
  { value: 'clips', label: 'My clips' },
]
