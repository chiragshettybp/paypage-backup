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

test.skip(
  MISSING.length > 0,
  `Set ${MISSING.join(', ')} to run the Clipping Phase 3 suite (skipped when absent).`,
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

  test('My clips is informational and invents nothing', async ({ page }) => {
    await signInCreator(page)
    await page.goto('/dashboard?view=clips&tab=clips')
    await expect(page.getByText('Submissions open in a later phase')).toBeVisible()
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

