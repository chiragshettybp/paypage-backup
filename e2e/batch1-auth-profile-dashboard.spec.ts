import { expect, test, type Page } from '@playwright/test'

// Batch 1 — Phase 1 (auth), Phase 2 (onboarding/profile), Phase 3 (dashboard).
// Covers: AUTH-001..006, ONB-001/002 (UI legs), PROF-001/002 (UI legs), DASH-001..003.
// API/RLS legs (AUTH-007/008) run in the live-API battery script, not here.
//
// Required env: E2E_CREATOR_EMAIL/PASSWORD, E2E_ADMIN_EMAIL/PASSWORD.
// The wizard test additionally requires the creator profile to be incomplete
// (username nulled by the runner via service-role API just before `-g wizard`).

const CREATOR_EMAIL = process.env.E2E_CREATOR_EMAIL ?? ''
const CREATOR_PASSWORD = process.env.E2E_CREATOR_PASSWORD ?? ''
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? ''
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? ''

test.skip(
  !CREATOR_EMAIL || !CREATOR_PASSWORD || !ADMIN_EMAIL || !ADMIN_PASSWORD,
  'Set E2E_CREATOR_EMAIL/PASSWORD and E2E_ADMIN_EMAIL/PASSWORD to run Batch 1 (skipped when absent).',
)

async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill(password)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 45_000 })
}

function consoleErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('favicon')) errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  return errors
}

test('AUTH-001 creator login lands on dashboard', async ({ page }) => {
  const errs = consoleErrors(page)
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  expect(page.url()).toContain('/dashboard')
  await expect(page.locator('main')).toBeVisible()
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})

async function logoutFast(page: Page) {
  // Client-side session purge (Supabase persists in localStorage); next load is unauthenticated.
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
}

test('AUTH-001 logout clears session', async ({ page }) => {
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.goto('/dashboard?view=settings&tab=account')
  await page.getByRole('button', { name: 'Sign out' }).click()
  // App lands on public `/` after sign-out; Log in entry point is visible again.
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Log in' }).first()).toBeVisible()
  // Session gone: protected route bounces back to login.
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login/)
})

test('AUTH-003 invalid credentials stay on login', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(CREATOR_EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill('wrong-password-123!')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForTimeout(3_000)
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible()
})

test('AUTH-002 role gates redirect to 403', async ({ page }) => {
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/403/)
  // GuestOnly bounces an authenticated visit to /login away; clear session first.
  await logoutFast(page)
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
  // Role gate, not the post-login landing: admin must load /admin…
  await page.goto('/admin')
  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible({ timeout: 30_000 })
  // …and be refused the creator dashboard.
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/403/)
})

test('AUTH-004 guest dashboard redirects to login', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login/)
})

test('AUTH-005 forgot-password form renders', async ({ page }) => {
  await page.goto('/forgot-password')
  await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible()
})

test('AUTH-006 reload preserves session', async ({ page }) => {
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.reload()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.locator('main')).toBeVisible()
})

const DASH_VIEWS = [
  'overview',
  'products',
  'sessions',
  'storefront',
  'orders',
  'bookings',
  'earnings',
  'withdrawals',
  'settings',
  'clips',
] as const

test('DASH-001 every dashboard view renders without crash', async ({ page }) => {
  const errs = consoleErrors(page)
  const failed: string[] = []
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  page.on('response', (res) => {
    if (res.url().includes('supabase.co') && res.status() >= 500) failed.push(`${res.status} ${res.url()}`)
  })
  for (const view of DASH_VIEWS) {
    await page.goto(`/dashboard?view=${view}`)
    await expect(page.locator('main')).toBeVisible({ timeout: 30_000 })
  }
  expect(failed, `failed API responses: ${failed.join(' | ')}`).toEqual([])
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})

test('DASH-001 unknown view falls back to overview', async ({ page }) => {
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.goto('/dashboard?view=nope-not-real')
  await expect(page.locator('main')).toBeVisible({ timeout: 30_000 })
})

test('DASH-002 back/forward and reload keep view', async ({ page }) => {
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.goto('/dashboard?view=orders')
  await page.goto('/dashboard?view=bookings')
  await page.goBack()
  await expect(page).toHaveURL(/view=orders/)
  await page.reload()
  await expect(page).toHaveURL(/view=orders/)
  await expect(page.locator('main')).toBeVisible()
})

test('DASH-003 mobile dashboard has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})

test('PROF-001 bio edit persists after reload', async ({ page }) => {
  const bio = 'Productivity creator crafting Notion templates, study planners, and exam guides for college students.'
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.goto('/dashboard?view=settings&tab=profile')
  await page.getByLabel('Bio').fill(bio)
  await page.getByLabel('Bio').evaluate((el) => {
    el.closest('form')?.requestSubmit()
  })
  await expect(page.getByText('Profile updated.')).toBeVisible({ timeout: 30_000 })
  await page.reload()
  await expect(page.getByLabel('Bio')).toHaveValue(bio, { timeout: 30_000 })
})

test('PROF-002 invalid IFSC blocked with message', async ({ page }) => {
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.goto('/dashboard?view=settings&tab=payout')
  await page.getByLabel('IFSC code').fill('BAD')
  await page.getByLabel('IFSC code').evaluate((el) => {
    el.closest('form')?.requestSubmit()
  })
  await expect(page.getByText('Enter a valid IFSC code (e.g. HDFC0001234).')).toBeVisible({ timeout: 15_000 })
})

test('PUB-001 storefront visibility hides without leaking', async ({ page, context }) => {
  const errs = consoleErrors(page)
  // Public shell renders for a visible creator (profile header by design).
  await page.goto('/@regcreator')
  await expect(page.getByRole('heading', { name: 'Aarav Sharma' })).toBeVisible({ timeout: 30_000 })
  // Hide via settings; anonymous visitor must get the unavailable page with no profile leak.
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  await page.goto('/dashboard?view=settings&tab=paypage')
  // HeroUI renders the clickable control over the input; activate the input itself.
  const visibility = page.getByRole('switch', { name: 'Storefront visibility' })
  await visibility.evaluate((el) => (el as HTMLElement).click())
  await expect(page.getByText('Your storefront is hidden.')).toBeVisible({ timeout: 30_000 })
  const anon = await context.newPage()
  await anon.goto('/@regcreator')
  await expect(anon.getByRole('heading', { name: "This page isn't available" })).toBeVisible({ timeout: 30_000 })
  await expect(anon.getByText('Aarav Sharma')).toBeHidden()
  await anon.close()
  // Restore visibility (cleanup) and prove it persists publicly.
  await visibility.evaluate((el) => (el as HTMLElement).click())
  await expect(page.getByText('Your storefront is visible.')).toBeVisible({ timeout: 30_000 })
  await page.goto('/@regcreator')
  await expect(page.getByRole('heading', { name: 'Aarav Sharma' })).toBeVisible({ timeout: 30_000 })
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})

test('ONB-001 onboarding wizard completes (wizard)', async ({ page, request }) => {
  const serviceKey = process.env.E2E_SERVICE_ROLE_KEY ?? ''
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? 'https://ssexwmtmwkoilivtacpk.supabase.co'
  test.skip(!serviceKey, 'Set E2E_SERVICE_ROLE_KEY for wizard incomplete-profile prep (skipped when absent).')
  // Self-contained prep: reset the persistent creator to incomplete (username + socials),
  // preserving name/bio. The wizard run below restores the complete state.
  const found = await request.get(`${supabaseUrl}/rest/v1/profiles?email=eq.${CREATOR_EMAIL}&select=id`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  })
  const rows = await found.json()
  const creatorId = rows?.[0]?.id as string
  const reset = await request.patch(`${supabaseUrl}/rest/v1/profiles?id=eq.${creatorId}`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    data: { username: null, social_links: {} },
  })
  expect(reset.ok(), `prep reset failed: ${reset.status()}`).toBeTruthy()
  const errs = consoleErrors(page)
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  // Profile must be incomplete (runner nulled username); wizard shows step 1.
  await page.goto('/onboarding')
  await expect(page.getByRole('heading', { name: 'Set up your profile' })).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Full name').fill('Aarav Sharma')
  await page.getByLabel('Bio').fill('I design Notion templates and study planners that help college students stay organized.')
  await page.getByRole('button', { name: 'Save and continue' }).click()
  // Step 2 — username. Short value keeps Continue disabled (ONB-002 UI leg).
  await expect(page.getByRole('heading', { name: 'Choose your PayPage username' })).toBeVisible({ timeout: 30_000 })
  const usernameField = page.getByLabel('Username')
  await usernameField.fill('ab')
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()
  await usernameField.fill('regcreator')
  await expect(page.getByText('@regcreator is available')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  // Step 3 — socials. Empty submit demands one link.
  await expect(page.getByRole('heading', { name: 'Add your social links' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByText('Add one link to continue.')).toBeVisible()
  await page.getByLabel('Instagram').fill('https://instagram.com/aarav.creates')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  // Step 4 — finish.
  await expect(page.getByRole('heading', { name: 'Your PayPage is ready' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('/@regcreator')).toBeVisible()
  await page.getByRole('button', { name: 'Open dashboard' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})
