import { expect, test, type Page } from '@playwright/test'

// Batch 4 — creator money views reflect the funded Batch-4 ledger (sale,
// debits, reversal): earnings balances + withdrawal history render server data.
// Required env: E2E_CREATOR_EMAIL/PASSWORD.

const CREATOR_EMAIL = process.env.E2E_CREATOR_EMAIL ?? ''
const CREATOR_PASSWORD = process.env.E2E_CREATOR_PASSWORD ?? ''

test.skip(
  !CREATOR_EMAIL || !CREATOR_PASSWORD,
  'Set E2E_CREATOR_EMAIL/PASSWORD to run Batch 4 money views (skipped when absent).',
)

async function loginCreator(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(CREATOR_EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill(CREATOR_PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 45_000 })
}

test('EARN-UI balances match ledger (332.22 available)', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await loginCreator(page)
  await page.goto('/dashboard?view=earnings')
  await expect(page.getByText('332.22').first()).toBeVisible({ timeout: 30_000 })
  expect(errs).toEqual([])
})

test('WDR-UI history shows completed and rejected rows', async ({ page }) => {
  await loginCreator(page)
  await page.goto('/dashboard?view=withdrawals')
  await expect(page.getByText('UTRREG4TEST001')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('UTRREG4TEST002')).toBeVisible()
  await expect(page.getByText(/reject/i).first()).toBeVisible()
})
