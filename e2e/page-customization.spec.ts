import { expect, test, type Page } from '@playwright/test'

/**
 * Page Studio E2E: customize → save → publish → verify the real public page,
 * plus draft isolation and reset.
 *
 * Environment-gated like the other suites: the journey needs a real creator and
 * a real published product, so without credentials it skips (a skip is not a
 * pass).
 *
 *   E2E_CREATOR_EMAIL / E2E_CREATOR_PASSWORD   a creator who can publish
 *   E2E_CREATOR_USERNAME                       their storefront username
 *   E2E_PAGE_PRODUCT_ID                        one PUBLISHED product they own
 *
 * RESET CONTRACT (one-shot by construction): the spec ends by resetting the
 * design, so the product is left uncustomized for the next run. If a run aborts
 * mid-way the design can be left published; run the reset step (or the editor's
 * "Reset to default") before re-running.
 */

const CREATOR_EMAIL = process.env.E2E_CREATOR_EMAIL ?? ''
const CREATOR_PASSWORD = process.env.E2E_CREATOR_PASSWORD ?? ''
const CREATOR_USERNAME = process.env.E2E_CREATOR_USERNAME ?? ''
const PRODUCT_ID = process.env.E2E_PAGE_PRODUCT_ID ?? ''

const MISSING = [
  'E2E_CREATOR_EMAIL',
  'E2E_CREATOR_PASSWORD',
  'E2E_CREATOR_USERNAME',
  'E2E_PAGE_PRODUCT_ID',
].filter((name) => !(process.env[name] ?? '').trim())

test.skip(
  MISSING.length > 0,
  `Set ${MISSING.join(', ')} to run the Page Studio suite (skipped when absent).`,
)

test.use({ viewport: { width: 1600, height: 1000 } })

async function signInCreator(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(CREATOR_EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill(CREATOR_PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 })
}

test('customize, publish, verify the public page, then reset', async ({ page }) => {
  const publicUrl = `/${CREATOR_USERNAME}/product/${PRODUCT_ID}`

  await signInCreator(page)

  // Baseline: with no published design the public page keeps the default layout
  // (the canonical renderer is never mounted), and checkout is intact.
  await page.goto(publicUrl)
  await expect(page.getByRole('button', { name: 'Buy now' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-page-mode="public"]')).toHaveCount(0)

  // Open the editor for this product.
  await page.goto(`/pages/product/${PRODUCT_ID}`)
  const editor = page.getByRole('application', { name: 'Page editor' })
  await expect(editor).toBeVisible({ timeout: 30_000 })

  // A concrete edit: hide the first section. This must mark the draft dirty.
  await editor.getByRole('button', { name: /^Hide / }).first().click()
  await expect(editor.getByRole('button', { name: 'Save draft' })).toBeEnabled()

  // Draft isolation: saving a draft must NOT change the live public page.
  await editor.getByRole('button', { name: 'Save draft' }).click()
  await page.goto(publicUrl)
  await expect(page.locator('[data-page-mode="public"]')).toHaveCount(0)

  // Publish, then confirm the public page renders through the canonical renderer
  // while preserving the real purchase control.
  await page.goto(`/pages/product/${PRODUCT_ID}`)
  await expect(editor).toBeVisible({ timeout: 30_000 })
  await editor.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByText('Page published')).toBeVisible({ timeout: 30_000 })

  await page.goto(publicUrl)
  await expect(page.locator('[data-page-mode="public"]')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Buy now' })).toBeVisible()

  // Reset returns the page fully to the default layout.
  await page.goto(`/pages/product/${PRODUCT_ID}`)
  await expect(editor).toBeVisible({ timeout: 30_000 })
  await editor.getByRole('button', { name: 'More editor actions' }).click()
  await page.getByRole('menuitem', { name: 'Reset to default' }).click()
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.getByText('Reset to the default layout')).toBeVisible({ timeout: 30_000 })

  await page.goto(publicUrl)
  await expect(page.locator('[data-page-mode="public"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Buy now' })).toBeVisible()
})
