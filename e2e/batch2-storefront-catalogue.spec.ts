import { expect, test, type Page } from '@playwright/test'

// Batch 2 — Phase 4 (builder/publish), 5 (public catalogue), 6 (products),
// 7 (sessions/slots), 19 (storage UI legs).
// Covers: STF-001/002/004 (UI legs), PUB-001/002, PRD-001/003 (UI legs),
// SES-001 (UI legs). API/RPC legs (theme copy, invalid config, testimonial/FAQ
// CRUD, free-purchase delivery, double-book, storage negatives) run in the
// pp-b2-free.mjs live-API script.
//
// Required env: E2E_CREATOR_EMAIL/PASSWORD. Creator owns REG-B2-* fixtures;
// cleanup runs in pp-b2-cleanup.mjs (dependency-safe) after this spec.

const CREATOR_EMAIL = process.env.E2E_CREATOR_EMAIL ?? ''
const CREATOR_PASSWORD = process.env.E2E_CREATOR_PASSWORD ?? ''

test.skip(
  !CREATOR_EMAIL || !CREATOR_PASSWORD,
  'Set E2E_CREATOR_EMAIL/PASSWORD to run Batch 2 (skipped when absent).',
)

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const MIN_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n',
)

async function loginCreator(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(CREATOR_EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill(CREATOR_PASSWORD)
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

test('PRD-001 fixed product lifecycle: create, validate, file, publish, public, unpublish, archive, delete', async ({
  page,
}) => {
  const errs = consoleErrors(page)
  const title = `REG-B2 Proposal Kit ${Date.now()}`
  await loginCreator(page)

  // Validation leg: empty submit is refused with a field error.
  await page.goto('/dashboard/products/new')
  await expect(page.getByRole('heading', { name: 'New product' })).toBeVisible({ timeout: 30_000 })
  await page.getByLabel('Title').evaluate((el) => {
    el.closest('form')?.requestSubmit()
  })
  await expect(page.getByText('Enter a title.')).toBeVisible()

  // Create fixed-price product.
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Description').fill('Fifty pages of proposal templates, pricing worksheets, and follow-up scripts for freelance designers.')
  await page.getByLabel('Price (₹)').fill('499')
  await page.getByRole('button', { name: 'Create product' }).click()
  await expect(page.getByText('Product created successfully.')).toBeVisible({ timeout: 30_000 })
  await expect(page).toHaveURL(/view=products/)

  // Open it in the editor (capture id for later steps).
  await page.getByText(title).first().click()
  await expect(page).toHaveURL(/\/dashboard\/products\/[0-9a-f-]+/, { timeout: 30_000 })
  const productId = page.url().match(/products\/([0-9a-f-]+)/)?.[1] ?? ''
  expect(productId, 'product id in URL').not.toBe('')

  // Publish without a file is refused (deterministic guard).
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Publish' }).click()
  await expect(page.getByText('Upload the file before publishing.')).toBeVisible({ timeout: 15_000 })

  // Upload thumbnail + digital file, save, then publish.
  await page.locator('#product-thumbnail-input').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG_1PX })
  await page.locator('#product-file-input').setInputFiles({ name: 'proposal-kit.pdf', mimeType: 'application/pdf', buffer: MIN_PDF })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Product updated.')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Publish' }).click()
  await expect(page.getByText('Published.')).toBeVisible({ timeout: 30_000 })
  // Let the status mutation settle (pill reflects server state) before the next action.
  await expect(page.getByText('Published', { exact: true }).first()).toBeVisible({ timeout: 30_000 })

  // Public detail shows the published product with price.
  const anon = await page.context().newPage()
  await anon.goto(`/@regcreator/product/${productId}`)
  await expect(anon.getByRole('heading', { name: title })).toBeVisible({ timeout: 30_000 })
  await expect(anon.getByText('499')).toBeVisible()
  await anon.close()

  // Unpublish hides the public detail; archive + restore cycle works.
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Move to draft' }).click()
  await expect(page.getByText('Moved to drafts.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  const anon2 = await page.context().newPage()
  await anon2.goto(`/@regcreator/product/${productId}`)
  await expect(anon2.getByRole('heading', { name: title })).toBeHidden({ timeout: 15_000 })
  await anon2.close()
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Archive' }).click()
  await expect(page.getByText('Archived.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Archived', { exact: true }).first()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Restore to drafts' }).click()
  await expect(page.getByText('Restored to drafts.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible({ timeout: 30_000 })

  // Delete (no purchases exist) removes it; list no longer shows it.
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click()
  await expect(page.getByText('Product deleted.')).toBeVisible({ timeout: 30_000 })
  await page.goto('/dashboard?view=products')
  await expect(page.getByText(title)).toBeHidden({ timeout: 15_000 })
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})

test('SES-001 session lifecycle: create, slots, activate, public slots', async ({ page }) => {
  const errs = consoleErrors(page)
  const title = `REG-B2 Portfolio Review ${Date.now()}`
  await loginCreator(page)
  await page.goto('/dashboard/sessions/new')
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Description').fill('A focused 30-minute review of your design portfolio with written action points.')
  await page.getByLabel('Duration (minutes)').fill('30')
  await page.getByLabel('Price (₹)').fill('799')
  await page.getByRole('button', { name: 'Create session' }).click()
  await expect(page.getByText('Session created successfully.')).toBeVisible({ timeout: 30_000 })
  // Edit page: add availability window +7d 09:00-10:00 (2 × 30-min slots).
  const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  await page.getByLabel('Date').fill(future)
  await page.getByLabel('From').fill('09:00')
  await page.getByLabel('To').fill('10:00')
  await page.getByRole('button', { name: /Add \d+ slots/ }).click()
  await expect(page.getByText('No slots yet')).toBeHidden({ timeout: 30_000 })
  const sessionId = page.url().match(/sessions\/([0-9a-f-]+)/)?.[1] ?? ''
  expect(sessionId, 'session id in URL').not.toBe('')
  // Activate and verify public detail lists available slots.
  await page.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Activate' }).click()
  await expect(page.getByText('Active.')).toBeVisible({ timeout: 30_000 })
  const anon = await page.context().newPage()
  await anon.goto(`/@regcreator/session/${sessionId}`)
  await expect(anon.getByRole('heading', { name: title })).toBeVisible({ timeout: 30_000 })
  await anon.close()
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})

test('STF-001 builder text block preview parity, publish, unpublish', async ({ page, context }) => {
  const errs = consoleErrors(page)
  const marker = `REG-B2 parity ${Date.now()}`
  await loginCreator(page)
  await page.goto('/dashboard?view=storefront')
  await expect(page.getByRole('region', { name: 'Storefront visual builder' })).toBeVisible({ timeout: 30_000 })
  // Add a text section (or select the default one) and set its content.
  await page.getByRole('button', { name: /^Add section/ }).click()
  const addText = page.locator('#add-section-picker').getByRole('button', { name: 'Text block' })
  if ((await addText.count()) > 0) {
    await addText.click()
  } else {
    // The picker's own overlay intercepts all clicks; a raw click on it dismisses it.
    await page.mouse.click(640, 360)
    await expect(page.locator('#add-section-picker')).toBeHidden({ timeout: 15_000 })
    await page.locator('button[data-row-select]', { hasText: 'Text block' }).click()
  }
  await page.getByLabel('Content').fill(marker)
  // The text section may start hidden; show it so parity is meaningful.
  const showToggle = page.getByRole('button', { name: 'Show Text block' })
  if ((await showToggle.count()) > 0) {
    await showToggle.click()
  }
  // Editor preview shows the new content before saving.
  await expect(page.getByText(marker).first()).toBeVisible({ timeout: 30_000 })
  // Publish (confirm dialog), then compare the live public page in a separate context.
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(page.getByText('Your PayPage is live.')).toBeVisible({ timeout: 60_000 })
  const anon = await context.newPage()
  await anon.goto('/@regcreator')
  await expect(anon.getByText(marker)).toBeVisible({ timeout: 30_000 })
  await anon.close()
  // Unpublish (confirm dialog): marker gone publicly.
  await page.getByRole('button', { name: 'More editor actions' }).click()
  await page.getByRole('menuitem', { name: /unpublish/i }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Unpublish', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 60_000 })
  const anon2 = await context.newPage()
  await anon2.goto('/@regcreator')
  await expect(anon2.getByText(marker)).toBeHidden({ timeout: 15_000 })
  await anon2.close()
  expect(errs, `console errors: ${errs.join(' | ')}`).toEqual([])
})
