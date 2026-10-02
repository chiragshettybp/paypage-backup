/** The AutoDM product itself. PayPage never embeds, proxies or reimplements
 *  it — an approved creator is handed a plain link that opens in a new tab.
 *
 *  This constant is imported ONLY by the approved panel of AutoDMPage, so no
 *  other state can leak the destination. */
export const AUTODM_APP_URL = 'https://firstautodm-xi.vercel.app'

/** Instagram's own username rules, enforced in three places that must agree:
 *  `autodm_requests_instagram_handle_shape` in the migration, the checks inside
 *  `creator_submit_autodm_request`, and `isValidInstagramUsername()` here.
 *
 *  Instagram allows lowercase letters, numbers, underscores and periods, 1–30
 *  characters, with no leading or trailing period and no doubled period. The
 *  RPC lowercases before validating, so an admin searching "Bo" still finds
 *  "@bo".
 *
 *  Deliberately NOT checked here: whether the account actually exists. That is
 *  what the admin review is for — Instagram gives no free way to ask from a
 *  browser, and a request for a non-existent handle is exactly what a human
 *  should catch. */
export const AUTODM_HANDLE_MIN = 1
export const AUTODM_HANDLE_MAX = 30
export const AUTODM_NOTE_MAX = 500

/** Character class only; the leading/trailing/doubled-period rules live in
 *  `isValidInstagramUsername` so the message can name the actual problem. */
export const AUTODM_HANDLE_ALLOWED = /^[a-z0-9._]+$/

/** The minimum an admin note must carry to be accepted as a rejection reason.
 *  Mirrors the `autodm_requests_review_shape` constraint (8 non-space chars). */
export const AUTODM_REJECTION_NOTE_MIN = 8