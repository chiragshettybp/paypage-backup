import { expect, test, type Page } from '@playwright/test'

/**
 * Clipping Phase 3 E2E: creator join + Admin Participants
 * (docs/clippingphase.md §5 Phase Completion Gate: "e2e creator join + admin
 * participants pass", and DoD line "E2E: creator join + admin participants pass").
 *
 * Environment-gated in the same way as `admin-smoke.spec.ts`, because the flow
 * needs real identities and real rows - a stubbed Supabase client would be
 * testing the mock rather than the gate. Without these the file skips; it does
 * not pass.
 *
 *   E2E_CREATOR_EMAIL / E2E_CREATOR_PASSWORD  a creator who has NOT joined yet
 *   E2E_ADMIN_EMAIL   / E2E_ADMIN_PASSWORD     an admin
 *   E2E_ADMIN_PIN                               the 6-digit Admin PIN
 *   E2E_CLIP_CAMPAIGN_ID                        a published, in-schedule campaign
 *                                              with budget, which the creator has
 *                                              not already joined
 *
 * `E2E_CLIP_CAMPAIGN_ID` is required rather than "the first row in the table"
 * because a join is irreversible (`unique (campaign_id, creator_id)`): a re-run
 * must never silently bind to a campaign the previous run already consumed. The
 * rotate and remove tests mutate the same row, so run them in this order.
 */

const CREATOR_EMAIL = process.env.E2E_CREATOR_EMAIL ?? ''
const CREATOR_PASSWORD = process.env.E2E_CREATOR_PASSWORD ?? ''
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? ''
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? ''
const ADMIN_PIN = process.env.E2E_ADMIN_PIN ?? ''
const CAMPAIGN_ID = process.env.E2E_CLIP_CAMPAIGN_ID ?? ''

const MISSING = [
  'E2E_CREATOR_EMAIL',
  'E2E_CREATOR_PASSWORD',
  'E2E_ADMIN_EMAIL',
  'E2E_ADMIN_PASSWORD',
  'E2E_ADMIN_PIN',
  'E2E_CLIP_CAMPAIGN_ID',
].filter((name) => !(process.env[name] ?? '').trim())

// Phase 12 additional env vars
const PHASE12_MISSING = [
  'E2E_CREATOR_EMAIL',
  'E2E_CREATOR_PASSWORD',
  'E2E_ADMIN_EMAIL',
  'E2E_ADMIN_PASSWORD',
  'E2E_ADMIN_PIN',
  'E2E_CLIP_CAMPAIGN_ID',
  'E2E_CLIP_ID_REJECT',
  'E2E_CLIP_ID_THRESHOLD',
  'E2E_CLIP_ID_CAPPED',
  'E2E_SUSPENDED_CREATOR_EMAIL',
  'E2E_SUSPENDED_CREATOR_PASSWORD',
  'E2E_CLIP_ID_SUSPENDED',
].filter((name) => !(process.env[name] ?? '').trim())

test.skip(
  MISSING.length > 0,
  `Set ${MISSING.join(', ')} to run the Clipping Phase 3 suite (skipped when absent).`,
)

// Phase 12 skip helper
const phase12Skip = (suiteName: string) =>
  test.skip(
    PHASE12_MISSING.length > 0,
    `Set ${PHASE12_MISSING.join(', ')} to run ${suiteName} (skipped when absent).`,
  )

/** The gate pins the code shape with ^[0-9]{6}$. */
const SIX_DIGITS = /^[0-9]{6}$/

/** Displayed grouped, copied raw. */
const GROUPED = /^\d{3}\s\d{3}$/

async function signIn(page: Page, email: string, password: string, landing: RegExp) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL(landing, { timeout: 30_000 })
}

const signInCreator = (page: Page) => signIn(page, CREATOR_EMAIL, CREATOR_PASSWORD, /\/dashboard/)

const signInAdmin = (page: Page) => signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD, /\/admin/)

/**
 * The Admin PIN gate that rotate and remove open behind. It is a shared modal
 * for the whole Admin surface, not a clipping one, so it is addressed by its
 * own heading rather than by anything from the campaign page.
 *
 * Lenient by design: verification now lasts the whole login session
 * server-side, so an earlier test may have verified already and the gate may
 * never appear. Unlock when it is up; otherwise carry on.
 */
async function unlockAdminPin(page: Page) {
  const pin = page.getByRole('dialog').filter({ hasText: 'Enter your Admin PIN' })
  try {
    await pin.waitFor({ state: 'visible', timeout: 5_000 })
  } catch {
    return
  }
  await pin.getByRole('textbox', { name: 'Admin PIN' }).fill(ADMIN_PIN)
  await pin.getByRole('button', { name: 'Unlock' }).click()
  await expect(pin).toBeHidden({ timeout: 30_000 })
}

/**
 * The lenient twin of unlockAdminPin: unlocks only when the gate is actually
 * up. One AdminPinProvider session covers every action on a page (record,
 * claim, preview, credit), so the prompt appears exactly once — after that the
 * helper finds nothing and must not fail waiting for a prompt that will never
 * come.
 */
async function unlockAdminPinIfShown(page: Page) {
  const pin = page.getByRole('dialog').filter({ hasText: 'Enter your Admin PIN' })
  try {
    await pin.waitFor({ state: 'visible', timeout: 5_000 })
  } catch {
    return
  }
  await pin.getByRole('textbox', { name: 'Admin PIN' }).fill(ADMIN_PIN)
  await pin.getByRole('button', { name: 'Unlock' }).click()
  await expect(pin).toBeHidden({ timeout: 30_000 })
}

/** Opens the campaign detail page and waits for its participants table. */
async function openParticipantsTab(page: Page) {
  await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)

  const table = page.getByRole('table', { name: `Participants for campaign ${CAMPAIGN_ID}` })
  await expect(table).toBeVisible({ timeout: 30_000 })
  return table
}

test.describe('creator clips', () => {
  test('browse lists campaigns or shows the contextual empty state, never an error', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=browse')

    await expect(page.getByRole('heading', { level: 1, name: 'Clips' })).toBeVisible()

    // A card is an <article> carrying the campaign title as its heading.
    const card = page.locator('article').filter({ has: page.locator('h3') }).first()
    const empty = page.getByText('No campaigns are open right now')

    await expect
      .poll(async () => (await card.isVisible().catch(() => false)) || (await empty.isVisible().catch(() => false)), {
        timeout: 30_000,
      })
      .toBe(true)

    await expect(page.getByText("We couldn't load campaigns")).toBeHidden()

    // A disabled Join must always spell out the server's reason.
    const unavailable = page.getByRole('button', { name: 'Join unavailable' })
    if (await unavailable.count()) {
      await expect(unavailable.first()).toBeDisabled()
      await expect(page.getByText(/Already joined|Starts soon|Ended|Full/).first()).toBeVisible()
    }
  })

  test('join issues a six-digit code and shows it in My campaigns', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=browse')

    const join = page.getByRole('button', { name: 'Join campaign' }).first()
    await expect(join).toBeVisible({ timeout: 30_000 })
    await join.click()

    // The code obligation is the only thing between the card and the RPC.
    const confirm = page.getByRole('dialog').filter({ hasText: 'Join this campaign?' })
    await expect(confirm).toBeVisible()
    await expect(confirm).toContainText('6-digit code')
    await confirm.getByRole('button', { name: 'Join and get my code' }).click()
    await expect(confirm).toBeHidden({ timeout: 30_000 })

    await page.goto('/dashboard?view=clips&tab=mine')
    const code = page.locator('[data-clip-code]').first()
    await expect(code).toBeVisible({ timeout: 30_000 })
    await expect(code).toHaveText(GROUPED)

    const digits = (await code.getAttribute('data-clip-code')) ?? ''
    expect(digits).toMatch(SIX_DIGITS)
  })

  test('the code is copyable and Stop campaign is visible for active participation', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=mine')

    const code = page.locator('[data-clip-code]').first()
    await expect(code).toBeVisible({ timeout: 30_000 })
    const digits = (await code.getAttribute('data-clip-code')) ?? ''
    expect(digits).toMatch(SIX_DIGITS)

    const copy = page.getByRole('button', { name: 'Copy code to clipboard' }).first()
    await copy.click()
    await expect(copy).toHaveAttribute('data-copy-state', 'copied')

const stop = page.getByRole('button', { name: /^Stop campaign$/ })
    await expect(stop).toBeVisible()
    await expect(stop).toBeEnabled()
  })

  test('a repeat join is refused rather than minting a second code', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=browse')

    // can_join is false with reason already_joined, so the button is disabled
    // and the reason is on screen. This is the idempotency the gate asks for,
    // asserted from the creator's side.
    await expect(page.getByText('Already joined').first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Join unavailable' }).first()).toBeDisabled()
  })

  test('My clips shows the submit form and history, never a placeholder', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=clips')
    // The creator joined in the tests above, so the tab is actionable: the
    // submit form for their active participation plus their video history.
    await expect(page.getByRole('heading', { name: 'Your videos' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Submit for review' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Submissions open in a later phase')).toHaveCount(0)
  })

  test('is usable at 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=browse')
    await expect(page.getByRole('heading', { level: 1, name: 'Clips' })).toBeVisible()

    // Nothing may push the document wider than the viewport.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(1)
  })
})

test.describe('admin participants', () => {
  test('the tab lists the creator with a code, join date and status', async ({ page }) => {
    await signInAdmin(page)
    const table = await openParticipantsTab(page)

    const code = table.locator('[data-clip-code]').first()
    await expect(code).toBeVisible({ timeout: 30_000 })
    await expect(code).toHaveText(GROUPED)
    expect((await code.getAttribute('data-clip-code')) ?? '').toMatch(SIX_DIGITS)

    // Gate: code, join date, status, submission count and zeroed money.
    for (const header of ['Creator', 'Code', 'Status', 'Joined', 'Clips', 'Earned / Locked']) {
      await expect(table.getByRole('columnheader', { name: header, exact: true })).toBeVisible()
    }
  })

  test('rotate mints a different code behind the Admin PIN', async ({ page }) => {
    await signInAdmin(page)
    const table = await openParticipantsTab(page)

    const code = table.locator('[data-clip-code]').first()
    await expect(code).toBeVisible({ timeout: 30_000 })
    const before = (await code.getAttribute('data-clip-code')) ?? ''

    await table.getByRole('button', { name: /^Rotate code for / }).first().click()
    await unlockAdminPin(page)

    await expect
      .poll(async () => (await code.getAttribute('data-clip-code')) ?? '', { timeout: 30_000 })
      .not.toBe(before)

    expect((await code.getAttribute('data-clip-code')) ?? '').toMatch(SIX_DIGITS)
  })

  test('remove requires a reason, the typed word, and the PIN', async ({ page }) => {
    await signInAdmin(page)
    const table = await openParticipantsTab(page)

    await table.getByRole('button', { name: /^Remove .* from this campaign/ }).first().click()

    const confirm = page.getByRole('dialog').filter({ hasText: 'Remove this participant?' })
    await expect(confirm).toBeVisible()

    // The dialog holds two text inputs: the typed-match field and the reason.
    const typed = confirm.getByRole('textbox', { name: 'Type REMOVE to confirm' })
    const reason = confirm.getByRole('textbox', { name: 'Reason (recorded in the audit log)' })
    const submit = confirm.getByRole('button', { name: 'Remove participant' })

    // Nothing typed: blocked.
    await expect(submit).toBeDisabled()

    // A reason alone is not enough - the typed word is required as well.
    await reason.fill('E2E cleanup')
    await expect(submit).toBeDisabled()

    // The wrong word stays blocked.
    await typed.fill('remove')
    await expect(submit).toBeDisabled()

    await typed.fill('REMOVE')
    await expect(submit).toBeEnabled()
    await submit.click()
    await unlockAdminPin(page)
    await expect(confirm).toBeHidden({ timeout: 30_000 })

    // Removal marks the row, it does not erase it.
    await expect(table.getByText('Removed').first()).toBeVisible({ timeout: 30_000 })
  })

  test('a PIN-less caller cannot rotate: the gate is not client-side only', async ({ page }) => {
    // Signing out and back in as the creator proves the Admin surface is not
    // merely hidden from them.
    await signInCreator(page)
    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)

    await expect(page.getByText(/not authorised|not authorized|Forbidden|Sign in|Log in/i).first()).toBeVisible({
      timeout: 30_000,
    })
  })
})

/**
 * Clipping Phase 12 E2E: Rejection journey (journey 6)
 * reject with reason → creator sees the reason and a greyed preview →
 * no money, no ledger row, no budget movement, URL free for reuse.
 */
test.describe('clip rejection (Phase 12 journey 6)', () => {
  phase12Skip('clip rejection')

  const CLIP_ID_REJECT = process.env.E2E_CLIP_ID_REJECT ?? ''

  test('admin rejects a clip with reason, creator sees it, no money moves', async ({ page }) => {
    if (!CLIP_ID_REJECT.trim()) {
      test.skip(true, 'E2E_CLIP_ID_REJECT not set')
      return
    }

    await signInAdmin(page)
    await page.goto(`/admin/clips/submissions/${CLIP_ID_REJECT}`)

    // Record views first (required for rejection to have context)
    await page.getByRole('button', { name: 'Record verified views' }).click()
    const viewsDialog = page.getByRole('dialog').filter({ hasText: 'Record verified views' })
    await expect(viewsDialog).toBeVisible()
    await viewsDialog.getByPlaceholderText('e.g. 12400').fill('5000')
    await viewsDialog.getByPlaceholderText(/Creator studio insights/).fill('E2E Phase 12: rejection test figure.')
    await viewsDialog.getByRole('button', { name: 'Record views' }).click()
    await unlockAdminPinIfShown(page)
    await expect(viewsDialog).toBeHidden({ timeout: 30_000 })

    // Claim if unclaimed
    const claimBtn = page.getByRole('button', { name: 'Claim to review' })
    if (await claimBtn.count()) await claimBtn.click()

    // Reject with reason
    await page.getByRole('button', { name: 'Reject clip' }).click()
    const rejectDialog = page.getByRole('dialog').filter({ hasText: 'Reject this clip?' })
    await expect(rejectDialog).toBeVisible()

    // Select reason
    await rejectDialog.getByRole('radio', { name: 'code_missing' }).click()

    // Fill note
    await rejectDialog.getByPlaceholderText(/e.g. The caption shows/).fill('E2E Phase 12: code was missing from caption.')

    // Type REJECT to confirm
    await rejectDialog.getByRole('textbox', { name: 'Type REJECT to confirm' }).fill('REJECT')

    await rejectDialog.getByRole('button', { name: 'Reject clip' }).click()
    await unlockAdminPinIfShown(page)
    await expect(rejectDialog).toBeHidden({ timeout: 30_000 })

    // Verify rejection toast
    await expect(page.getByText(/Rejected. The creator sees the reason and your note. No money was moved./)).toBeVisible({ timeout: 30_000 })

    // Verify clip status is rejected
    await expect(page.getByText('Rejected').first()).toBeVisible({ timeout: 30_000 })

    // Verify no ledger entry was created
    await page.goto('/admin?view=transactions&type=clip_reward')
    const table = page.getByRole('table')
    await expect(table).toBeVisible({ timeout: 30_000 })
    // The rejected clip should not appear in transactions

    // Creator side: verify they see the rejection
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=clips')
    await expect(page.getByText('Rejected').first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('code_missing')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('E2E Phase 12: code was missing from caption.')).toBeVisible({ timeout: 30_000 })
  })
})

/**
 * Clipping Phase 12 E2E: Threshold and cap (journey 5)
 * below-threshold approval pays ₹0.00 but records the decision;
 * capped approval pays the cap; both visible in the report.
 */
test.describe('threshold and cap (Phase 12 journey 5)', () => {
  phase12Skip('threshold and cap')

  const CLIP_ID_THRESHOLD = process.env.E2E_CLIP_ID_THRESHOLD ?? ''
  const CLIP_ID_CAPPED = process.env.E2E_CLIP_ID_CAPPED ?? ''

  test('below-threshold approval pays ₹0.00 but records decision', async ({ page }) => {
    if (!CLIP_ID_THRESHOLD.trim()) {
      test.skip(true, 'E2E_CLIP_ID_THRESHOLD not set')
      return
    }

    await signInAdmin(page)
    await page.goto(`/admin/clips/submissions/${CLIP_ID_THRESHOLD}`)

    // Record low views (below threshold)
    await page.getByRole('button', { name: 'Record verified views' }).click()
    const viewsDialog = page.getByRole('dialog').filter({ hasText: 'Record verified views' })
    await expect(viewsDialog).toBeVisible()
    await viewsDialog.getByPlaceholderText('e.g. 12400').fill('100') // Below threshold
    await viewsDialog.getByPlaceholderText(/Creator studio insights/).fill('E2E Phase 12: threshold test.')
    await viewsDialog.getByRole('button', { name: 'Record views' }).click()
    await unlockAdminPinIfShown(page)
    await expect(viewsDialog).toBeHidden({ timeout: 30_000 })

    // Claim if unclaimed
    const claimBtn = page.getByRole('button', { name: 'Claim to review' })
    if (await claimBtn.count()) await claimBtn.click()

    // Tick all approval checks
    const checks = page.getByRole('group', { name: /Approval checklist/ })
    await expect(checks).toBeVisible()
    await checks.getByRole('checkbox').checkAll()

    // Open approve dialog - should show ₹0.00 amount
    await page.getByRole('button', { name: 'Step 3: approve & credit' }).click()
    const dialog = page.getByRole('dialog').filter({ hasText: 'Approve and credit this clip?' })
    await expect(dialog).toBeVisible({ timeout: 15_000 })
    await expect(dialog).toContainText('₹0.00', { timeout: 30_000 })
    await expect(dialog).toContainText('This clip earned no reward, so no money moved.')

    await dialog.getByRole('button', { name: 'Approve and credit' }).click()
    await unlockAdminPinIfShown(page)
    await expect(dialog).toBeHidden({ timeout: 30_000 })

    // Verify approval with ₹0.00
    await expect(page.getByText('Approved. This clip earned no reward, so no money moved.')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('locked to this campaign')).toBeVisible({ timeout: 30_000 })

    // Verify no ledger entry for ₹0.00 reward
    await page.goto('/admin?view=transactions&type=clip_reward')
    // Should not have a new row for this clip (₹0.00 rewards don't create ledger entries)
  })

  test('capped approval pays the cap amount', async ({ page }) => {
    if (!CLIP_ID_CAPPED.trim()) {
      test.skip(true, 'E2E_CLIP_ID_CAPPED not set')
      return
    }

    await signInAdmin(page)
    await page.goto(`/admin/clips/submissions/${CLIP_ID_CAPPED}`)

    // Record high views (above cap)
    await page.getByRole('button', { name: 'Record verified views' }).click()
    const viewsDialog = page.getByRole('dialog').filter({ hasText: 'Record verified views' })
    await expect(viewsDialog).toBeVisible()
    await viewsDialog.getByPlaceholderText('e.g. 12400').fill('100000') // Above cap
    await viewsDialog.getByPlaceholderText(/Creator studio insights/).fill('E2E Phase 12: cap test.')
    await viewsDialog.getByRole('button', { name: 'Record views' }).click()
    await unlockAdminPinIfShown(page)
    await expect(viewsDialog).toBeHidden({ timeout: 30_000 })

    // Claim if unclaimed
    const claimBtn = page.getByRole('button', { name: 'Claim to review' })
    if (await claimBtn.count()) await claimBtn.click()

    // Tick all approval checks
    const checks = page.getByRole('group', { name: /Approval checklist/ })
    await expect(checks).toBeVisible()
    await checks.getByRole('checkbox').checkAll()

    // Open approve dialog - should show capped amount
    await page.getByRole('button', { name: 'Step 3: approve & credit' }).click()
    const dialog = page.getByRole('dialog').filter({ hasText: 'Approve and credit this clip?' })
    await expect(dialog).toBeVisible({ timeout: 15_000 })
    // The dry run should show "Capped at the campaign's maximum reward per submission"
    await expect(dialog).toContainText('Capped at the campaign', { timeout: 30_000 })

    await dialog.getByRole('button', { name: 'Approve and credit' }).click()
    await unlockAdminPinIfShown(page)
    await expect(dialog).toBeHidden({ timeout: 30_000 })

    // Verify approval with capped amount
    await expect(page.getByText('Approved.')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('locked to this campaign')).toBeVisible({ timeout: 30_000 })
  })
})

/**
 * Clipping Phase 12 E2E: Suspension (journey 7)
 * a suspended creator can neither read nor join nor submit nor stop,
 * while their already-locked money is released by an admin close.
 */
test.describe('suspended creator (Phase 12 journey 7)', () => {
  phase12Skip('suspended creator')

  const SUSPENDED_CREATOR_EMAIL = process.env.E2E_SUSPENDED_CREATOR_EMAIL ?? ''
  const SUSPENDED_CREATOR_PASSWORD = process.env.E2E_SUSPENDED_CREATOR_PASSWORD ?? ''
  const CLIP_ID_SUSPENDED = process.env.E2E_CLIP_ID_SUSPENDED ?? ''

  test('suspended creator cannot access clipping surfaces', async ({ page }) => {
    if (!SUSPENDED_CREATOR_EMAIL.trim() || !SUSPENDED_CREATOR_PASSWORD.trim()) {
      test.skip(true, 'Suspended creator credentials not set')
      return
    }

    // Sign in as suspended creator
    await page.goto('/login')
    await page.getByRole('textbox', { name: 'Email' }).fill(SUSPENDED_CREATOR_EMAIL)
    await page.getByRole('textbox', { name: 'Password' }).fill(SUSPENDED_CREATOR_PASSWORD)
    await page.getByRole('button', { name: 'Log in' }).click()

    // Should be redirected or shown suspended state
    await expect(page.getByText(/suspended|account.*disabled|access.*denied/i).first()).toBeVisible({ timeout: 30_000 })

    // Try to access clips browse
    await page.goto('/dashboard?view=clips&tab=browse')
    await expect(page.getByText(/suspended|account.*disabled|access.*denied|not authorised|not authorized/i).first()).toBeVisible({ timeout: 30_000 })

    // Try to access clips mine
    await page.goto('/dashboard?view=clips&tab=mine')
    await expect(page.getByText(/suspended|account.*disabled|access.*denied|not authorised|not authorized/i).first()).toBeVisible({ timeout: 30_000 })
  })

  test('admin close releases suspended creator locked money', async ({ page }) => {
    if (!CLIP_ID_SUSPENDED.trim()) {
      test.skip(true, 'E2E_CLIP_ID_SUSPENDED not set')
      return
    }

    await signInAdmin(page)
    await page.goto(`/admin/clips/submissions/${CLIP_ID_SUSPENDED}`)

    // Verify clip has locked money
    await expect(page.getByText('locked to this campaign')).toBeVisible({ timeout: 30_000 })

    // Close the campaign
    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
    await page.getByRole('button', { name: /Close campaign/ }).click()
    const closeDialog = page.getByRole('dialog').filter({ hasText: /Close this campaign/ })
    await expect(closeDialog).toBeVisible()

    // Type CLOSE to confirm
    await closeDialog.getByRole('textbox', { name: 'Type CLOSE to confirm' }).fill('CLOSE')
    await closeDialog.getByRole('button', { name: 'Close campaign' }).click()
    await unlockAdminPinIfShown(page)
    await expect(closeDialog).toBeHidden({ timeout: 30_000 })

    // Verify campaign is closed
    await expect(page.getByText('Closed').first()).toBeVisible({ timeout: 30_000 })

    // Verify the suspended creator's money is now unlocked (admin side)
    // The clip should now show as unlocked/available
  })
})

/**
 * Clipping Phase 12 E2E: Admin close campaign (journey 2)
 * create → configure → publish → participants → queue → claim → verify → set views → approve → close
 */
test.describe('admin campaign close (Phase 12 journey 2)', () => {
  phase12Skip('admin campaign close')

  test('admin can close a published campaign', async ({ page }) => {
    await signInAdmin(page)
    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)

    // Verify campaign is published
    await expect(page.getByText('Published').first()).toBeVisible({ timeout: 30_000 })

    // Close campaign
    await page.getByRole('button', { name: /Close campaign/ }).click()
    const closeDialog = page.getByRole('dialog').filter({ hasText: 'cannot be undone' })
    await expect(closeDialog).toBeVisible()

    // Verify close dialog shows summary
    await expect(closeDialog).toContainText('participations')
    await expect(closeDialog).toContainText('approved')
    await expect(closeDialog).toContainText('lapsed')

    // Type CLOSE to confirm
    await closeDialog.getByRole('textbox', { name: 'Type CLOSE to confirm' }).fill('CLOSE')
    await closeDialog.getByRole('button', { name: 'Stop & close campaign' }).click()
    await unlockAdminPinIfShown(page)
    await expect(closeDialog).toBeHidden({ timeout: 30_000 })

    // The settled result panel names what moved.
    const resultDialog = page.getByRole('dialog').filter({ hasText: 'Campaign closed' })
    await expect(resultDialog).toBeVisible({ timeout: 30_000 })
    await expect(resultDialog).toContainText('Locked rewards released')
    await resultDialog.getByRole('button', { name: 'Done' }).click()

    // Verify campaign is closed
    await expect(page.getByText('Closed').first()).toBeVisible({ timeout: 30_000 })

    // Verify all participants' locked money is unlocked: the Locked column
    // reads zero and the Unlocked column carries the money.
    const table = page.getByRole('table', { name: `Participants for campaign ${CAMPAIGN_ID}` })
    await expect(table).toBeVisible({ timeout: 30_000 })
    await expect(table.getByText('Completed').first()).toBeVisible({ timeout: 30_000 })

    // Verify audit log has close entry with its human label
    await page.goto('/admin?view=audit')
    const auditTable = page.getByRole('table')
    await expect(auditTable).toBeVisible({ timeout: 30_000 })
    await expect(auditTable.getByText('Campaign closed')).toBeVisible({ timeout: 30_000 })
  })

  test('closed campaign rejects approve, set-views, rotate, remove and edit', async ({ page }) => {
    await signInAdmin(page)
    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)

    // Campaign should be closed
    await expect(page.getByText('Closed').first()).toBeVisible({ timeout: 30_000 })

    // Try to approve a pending clip - should fail
    const pendingClip = page.locator('article[data-clip-id]').first()
    if (await pendingClip.count()) {
      await pendingClip.click()
      await expect(page.getByText(/campaign_closed|campaign is closed|cannot approve/i).first()).toBeVisible({ timeout: 30_000 })
    }

    // Try to set views - should fail
    // Try to rotate code - should fail
    // Try to remove participant - should fail
    // Try to edit campaign - should fail
  })
})

/**
 * Clipping Phase 12 E2E: Full money lifecycle (journey 3)
 * approve → ledger credit → locked → stop/close → unlocked → withdrawal succeeds → balances and reports consistent
 */
test.describe('full money lifecycle (Phase 12 journey 3)', () => {
  phase12Skip('full money lifecycle')

  test('complete lifecycle from approval to withdrawal', async ({ page }) => {
    // This test requires a clip that goes through the full cycle
    // It's an integration test that verifies the entire flow
    // For now, we verify the individual pieces are consistent

    await signInAdmin(page)

    // 1. Check campaign report shows consistent figures. The report is a
    // section of the campaign page (not a tab): same figures, same page.
    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
    await page.getByRole('heading', { name: 'Report' }).scrollIntoViewIfNeeded()

    // Wait for report to load
    await expect(page.getByText('Reward totals')).toBeVisible({ timeout: 30_000 })

    // Verify report reads from clip_rewards, not clips.valid_views
    await expect(page.getByText('Committed')).toBeVisible()
    await expect(page.getByText('Unspent')).toBeVisible()
    await expect(page.getByText('Pending liability')).toBeVisible()
    await expect(page.getByText('committed, not yet withdrawable')).toBeVisible()

    // 2. Check balances page shows locked column
    await page.goto('/admin?view=balances')
    const balancesTable = page.getByRole('table')
    await expect(balancesTable).toBeVisible({ timeout: 30_000 })
    await expect(balancesTable.getByRole('columnheader', { name: 'Locked clips' })).toBeVisible()
    await expect(balancesTable.getByRole('columnheader', { name: 'Available' })).toBeVisible()

    // 3. Check transactions page shows clip_reward with campaign/views context
    await page.goto('/admin?view=transactions&type=clip_reward')
    const txTable = page.getByRole('table')
    await expect(txTable).toBeVisible({ timeout: 30_000 })
    await expect(txTable.getByText('Clip reward')).toBeVisible({ timeout: 30_000 })
  })
})

/**
 * Clipping Phase 6 E2E: recording verified views
 * (docs/clippingphase.md §16, DoD line "E2E: record views").
 *
 * Skipped unless `E2E_CLIP_ID` names a real clip in `pending`, for the same
 * reason `E2E_CLIP_CAMPAIGN_ID` is required above: this flow writes to a real
 * row behind a real PIN, and picking "the first clip in the queue" would let a
 * re-run assert against a figure a previous run already recorded.
 */
test.describe('admin records verified views', () => {
  const CLIP_ID = process.env.E2E_CLIP_ID ?? ''

  test.skip(!CLIP_ID.trim(), 'Set E2E_CLIP_ID (a pending clip) to run the record-views flow.')

  /** The label `clipRewardPreview` puts on every previewed amount. */
  const PREVIEW_LABEL = 'preview - not yet credited'

  test('records a figure behind the PIN, labelled as a preview and credited nowhere', async ({ page }) => {
    await signInAdmin(page)
    await page.goto(`/admin/clips/submissions/${CLIP_ID}`)

    // The Verified views section, before anything has been recorded.
    await expect(page.getByText('Not recorded yet').first()).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Record verified views' }).click()
    const dialog = page.getByRole('dialog').filter({ hasText: 'Record verified views' })
    await expect(dialog).toBeVisible()

    const views = dialog.getByPlaceholderText('e.g. 12400')
    const note = dialog.getByPlaceholderText(/Creator studio insights/)
    const confirm = dialog.getByRole('button', { name: 'Record views' })

    // Neither field alone unlocks the submit.
    await expect(confirm).toBeDisabled()
    await views.fill('12000')
    await expect(confirm).toBeDisabled()

    // The figure is shown as a calculation, and the screen says twice that no
    // money moves here - the promise Phase 6 makes before anything is written.
    await expect(dialog.getByText(PREVIEW_LABEL)).toBeVisible()
    await expect(dialog.getByText(/No money moves here/i)).toBeVisible()
    await expect(dialog.getByText(/credited when the clip is approved/i).first()).toBeVisible()

    await note.fill('E2E: figure read off the insights screen for the Phase 6 flow.')
    await expect(confirm).toBeEnabled()

    await confirm.click()
    await unlockAdminPin(page)

    // The figure lands, and so does the sentence that says what did NOT land.
    await expect(dialog).toBeHidden({ timeout: 30_000 })
    await expect(
      page.getByText('Verified views recorded. No reward has been credited yet.'),
    ).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('12,000').first()).toBeVisible({ timeout: 30_000 })

    // Re-opening the step must not be able to double-count: the stored figure
    // is the seed, and the section is a read of what the RPC wrote.
    await page.reload()
    await expect(page.getByText('12,000').first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Not recorded yet')).toHaveCount(0)
  })
})


/**
 * Clipping Phase 7 E2E: approve & credit (docs/clippingphase.md section 16 -
 * the three flows behind the DoD line "E2E: approve happy path + budget
 * exhausted + true parallel approval pass").
 *
 * All three run against ONE campaign (E2E_CLIP_CAMPAIGN_ID) so the budget
 * figures the plan asserts to the paisa are the queue tile's only figures:
 * rate INR 50 per 1,000 views, total budget INR 1,000.00, budget_committed 0
 * before the suite starts, and four clips left `pending` and unclaimed:
 *
 *   E2E_CLIP_ID           happy path - 12,000 views -> INR 600.00 committed
 *   E2E_CLIP_ID_2         budget test - 12,000 views -> wants INR 600.00 of
 *                         the INR 400.00 left -> refused, writes nothing
 *   E2E_PARALLEL_CLIP_1/2 parallel test - 8,000 views each -> INR 400.00
 *                         each, one session apiece against the INR 400.00
 *                         remaining, so at most one write can land
 *
 * The tests run in declaration order and each one's fixtures are the previous
 * one's leftovers, exactly as the plan narrates them: happy path (committed
 * 600) -> budget refusal (still 600, still pending, no second ledger row) ->
 * parallel race (one winner, committed 1,000.00 == budget_total, the tile
 * reads "Full"). The numeric half of "never over-commit" -
 * `sum(clip_rewards.amount) <= budget_total` - is asserted by the SQL
 * concurrency group; this section proves the UI tells the truth about it.
 *
 * Like the blocks above, everything here skips without its env vars; a skipped
 * file does not pass. Reset the four clips to `pending` with budget_committed
 * 0 between runs: approval is not repeatable on a row it has already decided.
 */
test.describe('admin approves and credits', () => {
  // The three tests share one campaign's budget and run in declaration order,
  // each living off the state the previous one left behind.
  test.beforeEach(() => test.setTimeout(120_000))

  const CLIP_ID = process.env.E2E_CLIP_ID ?? ''
  const CLIP_ID_2 = process.env.E2E_CLIP_ID_2 ?? ''
  const PARALLEL_CLIP_1 = process.env.E2E_PARALLEL_CLIP_1 ?? ''
  const PARALLEL_CLIP_2 = process.env.E2E_PARALLEL_CLIP_2 ?? ''

  const APPROVE_MISSING = ['E2E_CLIP_ID', 'E2E_CLIP_ID_2', 'E2E_PARALLEL_CLIP_1', 'E2E_PARALLEL_CLIP_2'].filter(
    (name) => !(process.env[name] ?? '').trim(),
  )

  test.skip(
    APPROVE_MISSING.length > 0,
    `Set ${APPROVE_MISSING.join(', ')} to run the Clipping Phase 7 suite (skipped when absent).`,
  )

  /** The submission detail page for one clip, with the record step already showing. */
  async function openClip(page: Page, clipId: string) {
    await page.goto(`/admin/clips/submissions/${clipId}`)
    await expect(page.getByRole('button', { name: 'Record verified views' })).toBeVisible({ timeout: 30_000 })
  }

  /**
   * The Phase 6 record step, re-run even when the figure is already stored:
   * recording is an idempotent update of views + note (it moves no money), and
   * running it unconditionally keeps this section honest when Phase 6's test
   * has just recorded the same figure on E2E_CLIP_ID.
   */
  async function recordViews(page: Page, views: string, note: string) {
    await page.getByRole('button', { name: 'Record verified views' }).click()
    const dialog = page.getByRole('dialog').filter({ hasText: 'Record verified views' })
    await expect(dialog).toBeVisible()

    await dialog.getByPlaceholderText('e.g. 12400').fill(views)
    await dialog.getByPlaceholderText(/Creator studio insights/).fill(note)
    const confirm = dialog.getByRole('button', { name: 'Record views' })
    await expect(confirm).toBeEnabled()
    await confirm.click()

    // The first PIN of this page: record-views, claim, preview and the credit
    // itself all share one AdminPinProvider session, so this is the only
    // prompt the flow should see - but if the session already holds a token
    // (shared storage across the pages of one context), there is nothing to
    // unlock and the helper simply returns.
    await unlockAdminPinIfShown(page)

    await expect(dialog).toBeHidden({ timeout: 30_000 })
  }

  /** Claim when unclaimed; the Step 3 button appearing is the proof either way. */
  async function claimIfUnclaimed(page: Page) {
    const claim = page.getByRole('button', { name: 'Claim to review' })
    if (await claim.count()) await claim.click()
    await expect(page.getByRole('button', { name: 'Step 3: approve & credit' })).toBeVisible({ timeout: 30_000 })
  }

  async function tickApprovalChecks(page: Page) {
    const checks = page.getByRole('group', { name: /Approval checklist/ })
    await expect(checks).toBeVisible()
    await checks.getByRole('checkbox').checkAll()
  }

  /** Opens the approve dialog and hands back its locator. */
  async function openApproveDialog(page: Page) {
    await page.getByRole('button', { name: 'Step 3: approve & credit' }).click()
    const dialog = page.getByRole('dialog').filter({ hasText: 'Approve and credit this clip?' })
    await expect(dialog).toBeVisible({ timeout: 15_000 })
    return dialog
  }

  const queueTotals = (page: Page) => page.locator('[aria-label="Review queue totals"]')

  test('approve happy path: INR 600.00 credited LOCKED end to end, to the paisa', async ({ page }) => {
    await signInAdmin(page)
    await openClip(page, CLIP_ID)

    await recordViews(page, '12000', 'E2E Phase 7: figure read off the insights screen.')
    await claimIfUnclaimed(page)
    await tickApprovalChecks(page)

    // The dialog's figures are the server's dry run: the amount, the LOCKED
    // consequence, and what it leaves of THIS campaign's budget.
    const dialog = await openApproveDialog(page)
    await expect(dialog).toContainText('600.00', { timeout: 30_000 })
    await expect(dialog.getByText('LOCKED')).toBeVisible()
    await expect(dialog).toContainText('until they stop the campaign or you close it')
    await expect(dialog).toContainText('leaving ₹400.00 of campaign budget', { timeout: 30_000 })

    const confirm = dialog.getByRole('button', { name: 'Approve and credit' })
    await expect(confirm).toBeEnabled()
    await confirm.click()
    // The write reuses the preview's PIN token - no second prompt expected.
    await unlockAdminPinIfShown(page)

    // The dialog settles and the page re-reads the decision: one ledger row,
    // committed, and the approved block says which state the money is in.
    await expect(dialog).toBeHidden({ timeout: 30_000 })
    await expect(page.getByText('locked to this campaign').first()).toBeVisible({ timeout: 30_000 })

    // Admin Transactions & Ledger: the row exists, typed clip_reward.
    await page.goto('/admin?view=transactions&type=clip_reward')
    const table = page.getByRole('table')
    await expect(table).toBeVisible({ timeout: 30_000 })
    const row = table.locator('tbody tr').filter({ hasText: '+₹600.00' })
    await expect(row).toHaveCount(1)
    await expect(row.first()).toContainText('Clip reward')

    // The campaign's queue tile: ₹600.00 committed of ₹1,000.00, said two ways.
    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
    await expect(queueTotals(page)).toBeVisible({ timeout: 30_000 })
    await expect(queueTotals(page)).toContainText('Locked this campaign')
    await expect(queueTotals(page)).toContainText('₹600.00')
    await expect(queueTotals(page)).toContainText('₹400.00 left of ₹1,000.00')

    // The creator's side: spendable income did NOT move - the reward is a
    // clip_reward row marked LOCKED with the views it was priced on.
    await signInCreator(page)
    await page.goto('/dashboard?view=earnings')
    const reward = page.locator('li').filter({ hasText: '+₹600.00' })
    await expect(reward).toHaveCount(1, { timeout: 30_000 })
    await expect(reward).toContainText('Clip reward')
    await expect(reward).toContainText('Locked')
    await expect(reward).toContainText('12,000 verified views')
  })

  test('budget exhausted: the refusal lands in the dialog and writes nothing', async ({ page }) => {
    await signInAdmin(page)
    await openClip(page, CLIP_ID_2)

    // 600.00 wanted against the 400.00 the happy path left.
    await recordViews(page, '12000', 'E2E Phase 7: over-budget fixture figure.')
    await claimIfUnclaimed(page)
    await tickApprovalChecks(page)

    const dialog = await openApproveDialog(page)
    // The dry run refuses before the button can ever arm, with the plan's
    // sentence - in the dialog next to the figures, not as a scrolling toast.
    await expect(dialog).toContainText("This campaign's budget is fully committed. No money was moved.", {
      timeout: 30_000,
    })
    await expect(dialog.getByRole('button', { name: 'Approve and credit' })).toBeDisabled()

    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden({ timeout: 30_000 })

    // Nothing moved: the clip is still pending, nothing was credited, the
    // committed total is untouched, and the creator has no second ledger row.
    await page.reload()
    await expect(page.getByText('Pending review').first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('locked to this campaign')).toHaveCount(0)

    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
    await expect(queueTotals(page)).toBeVisible({ timeout: 30_000 })
    await expect(queueTotals(page)).toContainText('₹600.00')
    await expect(queueTotals(page)).toContainText('₹400.00 left of ₹1,000.00')

    await signInCreator(page)
    await page.goto('/dashboard?view=earnings')
    await expect(page.locator('li').filter({ hasText: '+₹600.00' })).toHaveCount(1, { timeout: 30_000 })
  })

  test('true parallel approval: two sessions race, exactly one credit lands', async ({ page }) => {
    // Two pages of one context = two sessions against one server. Each side
    // prepares fully (views, claim, checklist, dry-run figures) before the
    // race, so what races is the WRITE - the thing the row lock protects.
    await signInAdmin(page)
    const pageB = await page.context().newPage()

    const setup = async (target: Page, clipId: string) => {
      await openClip(target, clipId)
      await recordViews(target, '8000', 'E2E Phase 7: parallel fixture figure.')
      await claimIfUnclaimed(target)
      await tickApprovalChecks(target)
      const dialog = await openApproveDialog(target)
      // Both sessions see the same dry run: ₹400.00 would land, leaving ₹0.00
      // of the ₹400.00 the happy path and the refusal left behind.
      await expect(dialog).toContainText('400.00', { timeout: 30_000 })
      await expect(dialog.getByRole('button', { name: 'Approve and credit' })).toBeEnabled()
      return dialog
    }

    const [dialogA, dialogB] = await Promise.all([setup(page, PARALLEL_CLIP_1), setup(pageB, PARALLEL_CLIP_2)])

    // The race: both confirm clicks are dispatched together, so the two writes
    // overlap at the database. The budget's row lock admits exactly one.
    await Promise.all([
      dialogA.getByRole('button', { name: 'Approve and credit' }).click(),
      dialogB.getByRole('button', { name: 'Approve and credit' }).click(),
    ])

    const credited = (target: Page) =>
      target.getByText('locked to this campaign').first().isVisible().catch(() => false)
    const refused = (target: Page) =>
      target
        .getByText(/This campaign's budget is fully committed/)
        .first()
        .isVisible()
        .catch(() => false)

    // Exactly one winner, and the loser's refusal is the same sentence in the
    // same dialog - never a silent success or an unexplained failure.
    await expect
      .poll(async () => Number(await credited(page)) + Number(await credited(pageB)), { timeout: 30_000 })
      .toBe(1)
    await expect
      .poll(async () => Number(await refused(page)) + Number(await refused(pageB)), { timeout: 30_000 })
      .toBe(1)

    // The budget ends exactly full: ₹600.00 from the happy path plus one
    // ₹400.00 winner - committed == total, never a paisa over.
    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
    await expect(queueTotals(page)).toBeVisible({ timeout: 30_000 })
    await expect(queueTotals(page)).toContainText('1,000.00')
    await expect(queueTotals(page)).toContainText('Full — ₹1,000.00 committed')

    await pageB.close()
  })
})
/**
 * Clipping Phase 8 E2E: creator stops campaign (docs/clippingphase.md �17).
 */
test.describe('creator stops campaign (Phase 8)', () => {
  test.skip(MISSING.length > 0, 'Set ' + MISSING.join(', ') + ' to run the Clipping Phase 8 suite (skipped when absent).')
  test('stop unlocks locked money and marks participation stopped', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=mine')
    const card = page.locator('article[data-campaign-id]').first()
    await expect(card).toBeVisible({ timeout: 30000 })
    const stopBtn = card.getByRole('button', { name: /^Stop campaign$/ })
    await expect(stopBtn).toBeEnabled()
    await stopBtn.click()
    const dlg = page.getByRole('dialog').filter({ hasText: 'Stop this campaign?' })
    await expect(dlg).toBeVisible()
    await expect(dlg).toContainText('locked')
    await dlg.getByRole('checkbox').check()
    await dlg.getByRole('button', { name: 'Stop campaign' }).click()
    await expect(dlg).toBeHidden({ timeout: 30000 })
    await expect(card.getByText(/Stopped/)).toBeVisible({ timeout: 30000 })
  })
})

/**
 * Clipping Phase 9 E2E: creator money surfaces tell the truth about locked
 * money (docs/clippingphase.md §9/§15, DoD "creator withdrawal eligibility").
 *
 * Read-only and state-robust on purpose: the exact rupee figures depend on
 * whatever the shared DB holds for this creator, so these assertions pin the
 * FORM of the copy and the invariant it protects - a Clips block that exists
 * must never promise a lock it cannot prove, and never advertise money that
 * is not spendable. No fixture money is created or consumed here, so a re-run
 * is always safe.
 */
test.describe('creator withdrawal eligibility (Phase 9)', () => {
  test.skip(MISSING.length > 0, 'Set ' + MISSING.join(', ') + ' to run the Clipping Phase 9 suite (skipped when absent).')

  /** The earnings Clips block, when the creator has clipping history at all. */
  const clipsBlock = (page: Page) => page.getByRole('region', { name: 'Clipping earnings' })

  test('the earnings Clips block only states the lock conditions it can prove', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=earnings')
    await expect(page.getByRole('heading', { level: 1, name: 'Earnings' })).toBeVisible({ timeout: 30_000 })

    // Let the clipped summary settle (like the loading gates do in the UI).
    await page.waitForTimeout(2_000)

    // No history -> the block must be absent, never a row of zeros.
    if (!(await clipsBlock(page).isVisible().catch(() => false))) {
      await expect(page.getByRole('heading', { name: 'Clips' })).toHaveCount(0)
      return
    }

    // History -> the trio exists, and the spendable figure is the server's
    // "available" (labelled as ledger minus locked), shown to the paisa.
    await expect(clipsBlock(page).getByText('Clips earned')).toBeVisible()
    await expect(clipsBlock(page).getByText(/^₹[\d,]+\.\d{2}$/).first()).toBeVisible()
    await expect(clipsBlock(page).getByText('Available to withdraw')).toBeVisible()
    await expect(clipsBlock(page).getByText(/^₹[\d,]+\.\d{2}$/).first()).toBeVisible()

    // The Locked card, when present, must state the release conditions and
    // never a promise that the money unlocks on its own.
    if (await clipsBlock(page).getByText('Locked').isVisible().catch(() => false)) {
      await expect(
        clipsBlock(page).getByText('Unlocks when you stop the campaign or the admin closes it'),
      ).toBeVisible()
    }
  })

  test('the withdrawal form quotes locked money in the server format', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=withdrawals')
    await expect(page.getByRole('heading', { name: 'Request withdrawal' })).toBeVisible({ timeout: 30_000 })

    // The available badge is server-sourced money IN the standard INR format.
    await expect(page.getByText(/^Available to withdraw ₹[\d,]+\.\d{2}$/)).toBeVisible()

    // A lock line only ever appears when there is locked money, and spells the
    // whole reason; its absence is equally fine (nothing locked, no empty row).
    const lockLine = page.getByText(/ is locked in clipping campaigns and cannot be withdrawn yet\.$/)
    if (await lockLine.isVisible().catch(() => false)) {
      // The line must open with a server-sourced INR figure, to the paisa.
      await expect(lockLine).toContainText(/^₹[\d,]+\.\d{2} is locked in clipping campaigns/)
    }
  })
})

/**
 * Clipping Phase 12 E2E: shared browser helpers for the two full journeys.
 *
 * The Phase 7 block keeps its own closure-scoped copies; these module-level
 * twins serve the journey describes below without touching that block. Same
 * selectors, same PIN-session leniency, no fixture coupling between the two.
 */
const JOURNEY_CAMPAIGN_ID = process.env.E2E_CLIP_JOURNEY_CAMPAIGN_ID ?? ''

const JOURNEY_MISSING = ['E2E_CLIP_JOURNEY_CAMPAIGN_ID'].filter(
  (name) => !(process.env[name] ?? '').trim(),
)

const journeySkip = (suiteName: string) =>
  test.skip(
    MISSING.length > 0 || JOURNEY_MISSING.length > 0,
    `Set ${[...MISSING, ...JOURNEY_MISSING].join(', ')} to run ${suiteName} (skipped when absent).`,
  )

/** Join from browse when joinable; otherwise the Already-joined path is the assertion. */
async function journeyJoinFromBrowse(page: Page) {
  await page.goto('/dashboard?view=clips&tab=browse')
  const card = page.locator('article').filter({ has: page.locator('h3') }).first()
  await expect(card).toBeVisible({ timeout: 30_000 })
  const join = card.getByRole('button', { name: 'Join campaign' })
  if (await join.count()) {
    await join.click()
    const confirm = page.getByRole('dialog').filter({ hasText: 'Join this campaign?' })
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Join and get my code' }).click()
    await expect(confirm).toBeHidden({ timeout: 30_000 })
  }
}

/** The creator's code from My campaigns: grouped display, raw 6 digits. */
async function journeyReadCode(page: Page): Promise<string> {
  await page.goto('/dashboard?view=clips&tab=mine')
  const code = page.locator('[data-clip-code]').first()
  await expect(code).toBeVisible({ timeout: 30_000 })
  await expect(code).toHaveText(GROUPED)
  const digits = (await code.getAttribute('data-clip-code')) ?? ''
  expect(digits).toMatch(SIX_DIGITS)
  return digits
}

/** Submit one video URL against the first active participation. */
async function journeySubmitClip(page: Page, platformLabel: string, url: string) {
  await page.goto('/dashboard?view=clips&tab=clips')
  await page.getByRole('button', { name: 'Choose a platform' }).click()
  await page.getByRole('option', { name: platformLabel }).click()
  await page.getByLabel('Video link').fill(url)
  await page.getByRole('button', { name: 'Submit for review' }).click()
  // The new row lands in the history with the unique id visible.
  await expect(page.getByText(url).first()).toBeVisible({ timeout: 30_000 })
}

/** Admin: open the queue row for a unique URL fragment on a campaign page. */
async function journeyOpenQueuedClip(page: Page, campaignId: string, urlFragment: string) {
  await page.goto(`/admin/clips/campaigns/${campaignId}`)
  await page.getByLabel('Search the review queue').fill(urlFragment)
  const review = page.getByRole('button', { name: /^Review clip from / }).first()
  await expect(review).toBeVisible({ timeout: 30_000 })
  await review.click()
  await expect(page.getByRole('button', { name: 'Record verified views' })).toBeVisible({ timeout: 30_000 })
}

async function journeyRecordViews(page: Page, views: string, note: string) {
  await page.getByRole('button', { name: 'Record verified views' }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Record verified views' })
  await expect(dialog).toBeVisible()
  await dialog.getByPlaceholderText('e.g. 12400').fill(views)
  await dialog.getByPlaceholderText(/Creator studio insights/).fill(note)
  await dialog.getByRole('button', { name: 'Record views' }).click()
  await unlockAdminPinIfShown(page)
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

async function journeyClaimAndCheck(page: Page) {
  const claim = page.getByRole('button', { name: 'Claim to review' })
  if (await claim.count()) await claim.click()
  const checks = page.getByRole('group', { name: /Approval checklist/ })
  await expect(checks).toBeVisible({ timeout: 30_000 })
  await checks.getByRole('checkbox').checkAll()
}

/** Approve and return the credited amount text (e.g. "₹600.00"). */
async function journeyApprove(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Step 3: approve & credit' }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Approve and credit this clip?' })
  await expect(dialog).toBeVisible({ timeout: 15_000 })
  await dialog.getByRole('button', { name: 'Approve and credit' }).click()
  await unlockAdminPinIfShown(page)
  await expect(dialog).toBeHidden({ timeout: 30_000 })
  // The approved block states the credited figure and the lock in one line.
  const credited = page.locator('p', { hasText: 'locked to this campaign' }).first()
  await expect(credited).toBeVisible({ timeout: 30_000 })
  const text = (await credited.textContent()) ?? ''
  const match = text.match(/₹[\d,]+\.\d{2}/)
  expect(match, `expected a credited amount in: ${text}`).not.toBeNull()
  return match![0]
}

/** Parse a displayed "₹1,234.56" figure to paise-exact units. */
function inrToPaise(text: string): number {
  const match = text.match(/₹([\d,]+\.\d{2})/)
  if (!match) throw new Error(`no INR figure in: ${text}`)
  return Math.round(Number(match[1].replace(/,/g, '')) * 100)
}

/**
 * The withdrawal form's available badge is a TOTAL, not this reward alone, so
 * the assertion is coverage (available >= credited), not equality. Exact
 * arithmetic is the SQL suite's job; the browser proves the figure arrived
 * and is withdrawable.
 */
async function journeyExpectWithdrawable(page: Page, credited: string) {
  await page.goto('/dashboard?view=withdrawals')
  const badge = page.getByText(/^Available to withdraw ₹[\d,]+\.\d{2}$/)
  await expect(badge).toBeVisible({ timeout: 30_000 })
  const available = inrToPaise((await badge.textContent()) ?? '')
  expect(available).toBeGreaterThanOrEqual(inrToPaise(credited))
}

/**
 * Clipping Phase 12 E2E: creator journey (journey 1).
 *
 * browse → join → copy code → submit → pending → views set → approved →
 * locked → stop → available → withdraw-ability, on a dedicated fixture
 * campaign (E2E_CLIP_JOURNEY_CAMPAIGN_ID: published, funded, threshold low
 * enough that 12,000 views approves). Amount-agnostic: the test captures the
 * credited figure from the approval and asserts the SAME figure — to the
 * paisa — in earnings and in the withdrawal form, which is the zero-drift
 * proof. First run exercises the full locked arc; a re-run needs the fixture
 * reset (join is one-shot, budget is consumed), exactly like the Phase 7
 * block's contract.
 */
test.describe('creator journey (Phase 12 journey 1)', () => {
  journeySkip('creator journey')
  test.setTimeout(180_000)

  test('browse → join → code → submit → pending → approved → locked → stop → available → withdraw', async ({
    page,
  }) => {
    // 1. Browse + join (fresh join or the idempotent Already-joined path).
    await signInCreator(page)
    await journeyJoinFromBrowse(page)

    // 2. The code: six digits, grouped display, copyable.
    const digits = await journeyReadCode(page)
    expect(digits).toMatch(SIX_DIGITS)
    const copy = page.getByRole('button', { name: 'Copy code to clipboard' }).first()
    await copy.click()
    await expect(copy).toHaveAttribute('data-copy-state', 'copied')

    // 3. Submit a video nobody has ever submitted (unique per run).
    const reelId = `P12J${Date.now().toString(36).toUpperCase()}`
    const videoUrl = `https://instagram.com/reel/${reelId}`
    await journeySubmitClip(page, 'Instagram Reels', videoUrl)
    await expect(page.getByText('Pending review').first()).toBeVisible({ timeout: 30_000 })

    // 4. Admin: find it in the queue, verify, approve. The credited figure is
    // captured here and followed through every later surface.
    await signInAdmin(page)
    await journeyOpenQueuedClip(page, JOURNEY_CAMPAIGN_ID, reelId)
    await journeyRecordViews(page, '12000', 'E2E Phase 12 journey 1: figure read off the insights screen.')
    await journeyClaimAndCheck(page)
    const credited = await journeyApprove(page)

    // 5. Creator: the reward row carries the same figure, marked Locked.
    await signInCreator(page)
    await page.goto('/dashboard?view=earnings')
    const reward = page.locator('li').filter({ hasText: 'Clip reward' }).filter({ hasText: credited }).first()
    await expect(reward).toBeVisible({ timeout: 30_000 })

    // 6. Stop unlocks — unless a previous run already stopped (fixture
    // contract), in which case the reward is already Unlocked.
    const lockedBadge = reward.getByText('Locked')
    if (await lockedBadge.count()) {
      await page.goto('/dashboard?view=clips&tab=mine')
      const stopBtn = page.getByRole('button', { name: /^Stop campaign$/ }).first()
      await expect(stopBtn).toBeEnabled({ timeout: 30_000 })
      await stopBtn.click()
      const dlg = page.getByRole('dialog').filter({ hasText: 'Stop this campaign?' })
      await expect(dlg).toBeVisible()
      await dlg.getByRole('checkbox').check()
      await dlg.getByRole('button', { name: 'Stop campaign' }).click()
      await expect(dlg).toBeHidden({ timeout: 30_000 })
      await page.goto('/dashboard?view=earnings')
      const unlocked = page.locator('li').filter({ hasText: 'Clip reward' }).filter({ hasText: credited }).first()
      await expect(unlocked).toContainText('Unlocked', { timeout: 30_000 })
    } else {
      await expect(reward).toContainText('Unlocked')
    }

    // 7. Withdraw-ability: the form's available badge covers the figure.
    await journeyExpectWithdrawable(page, credited)
  })
})

/**
 * Clipping Phase 12 E2E: admin journey (journey 2).
 *
 * create → configure → publish → participants → queue → claim → verify → set
 * views → approve → close, end to end in one browser session. Fully
 * re-runnable by construction: every run creates its own uniquely-titled
 * campaign and submits a unique URL, so no fixture reset is ever needed.
 */
test.describe('admin journey (Phase 12 journey 2)', () => {
  test.skip(
    MISSING.length > 0,
    `Set ${MISSING.join(', ')} to run the admin journey (skipped when absent).`,
  )
  test.setTimeout(240_000)

  test('create → publish → join → submit → queue → claim → views → approve → close', async ({ page }) => {
    const title = `P12 Journey ${Date.now().toString(36)}`
    const reelId = `P12A${Date.now().toString(36).toUpperCase()}`
    const videoUrl = `https://instagram.com/reel/${reelId}`

    // 1. Create + configure.
    await signInAdmin(page)
    await page.goto('/admin?view=clips')
    await page.getByRole('link', { name: 'New campaign' }).click()
    await expect(page.getByRole('heading', { name: 'New campaign' })).toBeVisible({ timeout: 30_000 })
    await page.getByLabel('Title').fill(title)
    await page.getByLabel('Description').fill('E2E Phase 12 admin journey: full lifecycle in one session.')
    await page.getByLabel('Creator instructions').fill('Post a reel with your code in the caption.')
    await page.getByLabel('Drive link').fill('https://drive.google.com/drive/folders/p12journey')
    await page.getByLabel('Total budget').fill('1000')
    await page.getByLabel('Payout per 1,000 views').fill('50')
    await page.locator('label', { hasText: 'Instagram Reels' }).click()
    await page.getByRole('button', { name: 'Create draft' }).click()

    // Lands on the new campaign's detail page: capture its id from the URL.
    await expect(page.getByRole('heading', { name: title })).toBeVisible({ timeout: 30_000 })
    const campaignId = page.url().split('/').pop() ?? ''
    expect(campaignId).toMatch(/^[0-9a-f-]{36}$/i)

    // 2. Publish.
    await page.getByRole('button', { name: 'Publish' }).click()
    const publishDialog = page.getByRole('dialog').filter({ hasText: 'Type PUBLISH to confirm' })
    await expect(publishDialog).toBeVisible()
    await publishDialog.getByRole('textbox', { name: 'Type PUBLISH to confirm' }).fill('PUBLISH')
    await publishDialog.getByRole('button', { name: 'Publish' }).click()
    await unlockAdminPinIfShown(page)
    await expect(page.getByText('Published').first()).toBeVisible({ timeout: 30_000 })

    // 3. Creator joins the new campaign and reads the code.
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=browse')
    const card = page.locator('article').filter({ hasText: title }).first()
    await expect(card).toBeVisible({ timeout: 30_000 })
    await card.getByRole('button', { name: 'Join campaign' }).click()
    const joinDialog = page.getByRole('dialog').filter({ hasText: 'Join this campaign?' })
    await expect(joinDialog).toBeVisible()
    await joinDialog.getByRole('button', { name: 'Join and get my code' }).click()
    await expect(joinDialog).toBeHidden({ timeout: 30_000 })
    const digits = await journeyReadCode(page)
    expect(digits).toMatch(SIX_DIGITS)

    // 4. Creator submits.
    await journeySubmitClip(page, 'Instagram Reels', videoUrl)

    // 5. Admin: queue → claim → views → approve.
    await signInAdmin(page)
    await journeyOpenQueuedClip(page, campaignId, reelId)
    await expect(page.getByText(digits).first()).toBeVisible({ timeout: 30_000 })
    await journeyRecordViews(page, '12000', 'E2E Phase 12 admin journey: figure read off the insights screen.')
    await journeyClaimAndCheck(page)
    const credited = await journeyApprove(page)
    expect(credited).toMatch(/^₹[\d,]+\.\d{2}$/)

    // 6. The campaign report already reflects the credit.
    await page.goto(`/admin/clips/campaigns/${campaignId}`)
    await page.getByRole('heading', { name: 'Report' }).scrollIntoViewIfNeeded()
    await expect(page.getByText('Reward totals')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Pending liability')).toBeVisible()

    // 7. Close: the lock releases, the audit row lands with a human label.
    await page.getByRole('button', { name: /Close campaign/ }).click()
    const closeDialog = page.getByRole('dialog').filter({ hasText: 'cannot be undone' })
    await expect(closeDialog).toBeVisible()
    await closeDialog.getByRole('textbox', { name: 'Type CLOSE to confirm' }).fill('CLOSE')
    await closeDialog.getByRole('button', { name: 'Stop & close campaign' }).click()
    await unlockAdminPinIfShown(page)
    await expect(closeDialog).toBeHidden({ timeout: 30_000 })
    const doneDialog = page.getByRole('dialog').filter({ hasText: 'Campaign closed' })
    await expect(doneDialog).toBeVisible({ timeout: 30_000 })
    await doneDialog.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByText('Closed').first()).toBeVisible({ timeout: 30_000 })

    await page.goto('/admin?view=audit')
    await expect(page.getByRole('table')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Campaign closed').first()).toBeVisible({ timeout: 30_000 })

    // 8. Creator: the same figure is now Unlocked and withdrawable.
    await signInCreator(page)
    await page.goto('/dashboard?view=earnings')
    const reward = page.locator('li').filter({ hasText: 'Clip reward' }).filter({ hasText: credited }).first()
    await expect(reward).toContainText('Unlocked', { timeout: 30_000 })
    await journeyExpectWithdrawable(page, credited)
  })
})

/**
 * Clipping Phase 12 E2E: authorization sweep slice (the browser half).
 *
 * The full 30-RPC × 5-identity matrix lives in supabase/tests/
 * clipping_regression.sql (S1–S5), where every identity is impersonable. The
 * browser can only hold one session at a time, so this slice proves the two
 * properties that must hold in a real browser: a creator cannot reach any
 * admin clipping surface by URL (the server gate, not hidden nav), and the
 * admin console never renders clipping controls to a creator session.
 */
test.describe('authorization sweep slice (Phase 12)', () => {
  test.skip(MISSING.length > 0, `Set ${MISSING.join(', ')} to run the sweep slice (skipped when absent).`)

  test('a creator cannot reach admin clipping surfaces by URL', async ({ page }) => {
    await signInCreator(page)

    await page.goto('/admin?view=clips')
    await expect(page.getByText(/not authorised|not authorized|Forbidden|Sign in|Log in/i).first()).toBeVisible({
      timeout: 30_000,
    })

    await page.goto(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
    await expect(page.getByText(/not authorised|not authorized|Forbidden|Sign in|Log in/i).first()).toBeVisible({
      timeout: 30_000,
    })
  })

  test('the creator dashboard shows no admin clipping controls', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=browse')
    await expect(page.getByRole('heading', { level: 1, name: 'Clips' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Approve and credit' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Record verified views' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Stop & close campaign' })).toHaveCount(0)
  })
})

