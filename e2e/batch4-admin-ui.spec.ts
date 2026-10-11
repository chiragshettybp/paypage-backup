import { expect, test, type Page } from '@playwright/test'

// Batch 4 — Phase 15/16/17/18 UI legs (read-only): every admin view renders,
// empty states behave, detail routes resolve, no console errors.
// PIN-gated writes are exercised via API scripts, not here.
// Required env: E2E_ADMIN_EMAIL/PASSWORD.

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? ''
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? ''

test.skip(
  !ADMIN_EMAIL || !ADMIN_PASSWORD,
  'Set E2E_ADMIN_EMAIL/PASSWORD to run Batch 4 admin UI (skipped when absent).',
)

async function loginAdmin(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(ADMIN_EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill(ADMIN_PASSWORD)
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

const ADMIN_VIEWS = [
  'overview',
  'creators',
  'products',
  'sessions',
  'withdrawals',
  'themes',
  'orders',
  'bookings',
  'payments',
  'transactions',
  'balances',
  'reconciliation',
  'revenue',
  'profit',
  'settings',
  'audit',
  'autodm',
  'clips',
] as const

test('ADMO/ADM views all render without crash', async ({ page }) => {
  test.setTimeout(300_000)
  const errs = consoleErrors(page)
  const failed: string[] = []
  await loginAdmin(page)
  page.on('response', (res) => {
    if (res.url().includes('supabase.co') && res.status() >= 500) failed.push(`${res.status()} ${res.url()}`)
  })
  for (const view of ADMIN_VIEWS) {
    await page.goto(`/admin?view=${view}`)
    // Overview renders no <main> landmark; h1 presence proves the view mounted.
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 })
  }
  expect(failed, `failed API responses: ${failed.join(' | ')}`).toEqual([])
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})

test('ADMC creator detail resolves for regression creator', async ({ page }) => {
  const errs = consoleErrors(page)
  await loginAdmin(page)
  await page.goto('/admin?view=creators')
  await page.getByText('regression-creator@paypage.test').first().click()
  await expect(page).toHaveURL(/\/admin\/creators\/[0-9a-f-]+/, { timeout: 30_000 })
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})

test('ADMSET settings panel shows live fee values', async ({ page }) => {
  await loginAdmin(page)
  await page.goto('/admin?view=settings')
  await expect(page.locator('input[value="8"]').first()).toBeVisible({ timeout: 30_000 })
})
