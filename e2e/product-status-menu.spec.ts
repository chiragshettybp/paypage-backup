import { expect, test, type Page } from '@playwright/test'

// D-004 regression: rapid product status changes must not crash the edit page.
// Root cause was React Aria's "Cannot change the id of an item": the actions
// menu swaps its items with product.status, and a mutation resolving while the
// menu was open mutated collection ids mid-flight → error boundary (500).
// Fix: Dropdown.Menu remounts per status (key={product.status}).
// Required env: E2E_CREATOR_EMAIL/PASSWORD.

const CREATOR_EMAIL = process.env.E2E_CREATOR_EMAIL ?? ''
const CREATOR_PASSWORD = process.env.E2E_CREATOR_PASSWORD ?? ''

test.skip(
  !CREATOR_EMAIL || !CREATOR_PASSWORD,
  'Set E2E_CREATOR_EMAIL/PASSWORD to run the D-004 spec (skipped when absent).',
)

async function loginCreator(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(CREATOR_EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill(CREATOR_PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 45_000 })
}

test('D-004 rapid publish/unpublish cycles never hit the error boundary', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon')) errs.push(`console: ${m.text().slice(0, 300)}`)
  })
  const title = `REG-B2 Race Guard ${Date.now()}`
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n')
  await loginCreator(page)
  await page.goto('/dashboard/products/new')
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Price (₹)').fill('49')
  await page.getByRole('button', { name: 'Create product' }).click()
  await expect(page.getByText('Product created successfully.')).toBeVisible({ timeout: 30_000 })
  await page.getByText(title).first().click()
  await expect(page).toHaveURL(/\/dashboard\/products\/[0-9a-f-]+/, { timeout: 30_000 })
  await page.locator('#product-file-input').setInputFiles({ name: 'guard.pdf', mimeType: 'application/pdf', buffer: pdf })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Product updated.')).toBeVisible({ timeout: 30_000 })
  // Three fast publish/unpublish rounds; the menu remounts per status.
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: `Actions for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Publish', exact: true }).click()
    await expect(page.getByText('Published.', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: `Actions for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Move to draft', exact: true }).click()
    await expect(page.getByText('Moved to drafts.', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  }
  await expect(page.getByText('Something went wrong')).toBeHidden()
  // Self-cleanup: delete the probe product (no purchases exist).
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click()
  await expect(page.getByText('Product deleted.')).toBeVisible({ timeout: 30_000 })
  expect(errs, `captured errors: ${errs.join(' | ')}`).toEqual([])
})
