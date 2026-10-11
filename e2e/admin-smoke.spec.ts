import { expect, test, type Page } from '@playwright/test'

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? ''
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? ''

test.skip(
  !ADMIN_EMAIL || !ADMIN_PASSWORD,
  'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run the admin smoke suite (skipped when absent).',
)

interface DetailSpec {
  path: string
  empty: string
  error: string
}

const DETAIL_SPECS: Record<string, DetailSpec> = {
  creators: { path: '/admin/creators/', empty: 'No creators yet', error: "We couldn't load this creator" },
  orders: { path: '/admin/orders/', empty: 'No orders yet', error: "We couldn't load this order" },
  payments: { path: '/admin/payments/', empty: 'No payments yet', error: "We couldn't load this payment" },
  withdrawals: { path: '/admin/withdrawals/', empty: 'No withdrawal requests yet', error: "We couldn't load this withdrawal" },
  autodm: { path: '/admin/autodm/', empty: 'No AutoDM requests yet', error: "We couldn’t load AutoDM requests" },
}

async function signInAdmin(page: Page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(ADMIN_EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 30_000 })
}

async function openAdminView(page: Page, view: string) {
  await page.goto(view ? `/admin?view=${view}` : '/admin')
}

async function openFirstDetail(page: Page, key: string) {
  const spec = DETAIL_SPECS[key]
  await page.goto(`/admin?view=${key}`)

  const firstRowCell = page.locator(`tbody a[href*="${spec.path}"] td`).first()
  try {
    await firstRowCell.waitFor({ state: 'visible', timeout: 30_000 })
  } catch {
    await expect(page.getByText(spec.empty).first()).toBeVisible({ timeout: 10_000 })
    return
  }

  await firstRowCell.click()
  await page.waitForURL(
    new RegExp(`${spec.path.replace(/\/+/g, '\\/')}[0-9a-f-]+`),
    { timeout: 15_000 },
  )
  await expect(page.getByRole('heading', { level: 1, name: spec.error })).toBeHidden()
}

test('admin overview renders', async ({ page }) => {
  await signInAdmin(page)
  await openAdminView(page, '')
  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible()
})

test('creator detail renders', async ({ page }) => {
  await signInAdmin(page)
  await openFirstDetail(page, 'creators')
})

test('order detail renders', async ({ page }) => {
  await signInAdmin(page)
  await openFirstDetail(page, 'orders')
})

test('payment detail renders', async ({ page }) => {
  await signInAdmin(page)
  await openFirstDetail(page, 'payments')
})

test('withdrawal detail renders', async ({ page }) => {
  await signInAdmin(page)
  await openFirstDetail(page, 'withdrawals')
})

test('autodm detail renders', async ({ page }) => {
  await signInAdmin(page)
  await openFirstDetail(page, 'autodm')
})

test('reconciliation view renders', async ({ page }) => {
  await signInAdmin(page)
  await openAdminView(page, 'reconciliation')
  await expect(page.getByRole('heading', { level: 1, name: 'Reconciliation' })).toBeVisible()
})

test('settings view renders', async ({ page }) => {
  await signInAdmin(page)
  await openAdminView(page, 'settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Admin settings' })).toBeVisible()
})

test('audit log view renders', async ({ page }) => {
  await signInAdmin(page)
  await openAdminView(page, 'audit')
  await expect(page.getByRole('heading', { level: 1, name: 'Audit log' })).toBeVisible()
})

test('mobile nav reaches audit log', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAdmin(page)
  await page.goto('/admin')
  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible()

  const mobileNav = page.getByRole('navigation', { name: 'Primary mobile' })
  await expect(mobileNav).toBeVisible()
  await mobileNav.getByRole('button', { name: 'More', exact: true }).click()

  const drawer = page.getByRole('dialog', { name: 'Admin menu' })
  await expect(drawer).toBeVisible()
  await drawer.getByRole('link', { name: 'Audit Log' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Audit log' })).toBeVisible()
})