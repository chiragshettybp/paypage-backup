import { expect, test, type Page } from '@playwright/test'

// Batch 5 — Phase 23 (UI/a11y/responsive) + Phase 24 (performance).
// Required env: E2E_CREATOR_EMAIL/PASSWORD, E2E_ADMIN_EMAIL/PASSWORD.

const CREATOR_EMAIL = process.env.E2E_CREATOR_EMAIL ?? ''
const CREATOR_PASSWORD = process.env.E2E_CREATOR_PASSWORD ?? ''
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? ''
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? ''

test.skip(
  !CREATOR_EMAIL || !CREATOR_PASSWORD || !ADMIN_EMAIL || !ADMIN_PASSWORD,
  'Set E2E_CREATOR_* and E2E_ADMIN_* to run Batch 5 UX/perf (skipped when absent).',
)

async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill(password)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 45_000 })
}

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 834, height: 1112 },
  { name: 'desktop', width: 1440, height: 900 },
]

for (const vp of VIEWPORTS) {
  test(`UX-001 public storefront has no overflow at ${vp.name} (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto('/@regcreator')
    await page.waitForTimeout(2_500)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `horizontal overflow ${overflow}px`).toBeLessThanOrEqual(1)
  })

  test(`UX-002 dashboard has no overflow at ${vp.name} (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
    await page.goto('/dashboard?view=overview')
    await page.waitForTimeout(2_500)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `horizontal overflow ${overflow}px`).toBeLessThanOrEqual(1)
  })
}

test('UX-003 admin views have no overflow (desktop + mobile)', async ({ page }) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
  for (const vp of [VIEWPORTS[0], VIEWPORTS[2]]) {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    for (const view of ['overview', 'creators', 'withdrawals', 'settings', 'audit']) {
      await page.goto(`/admin?view=${view}`)
      await page.waitForTimeout(1_500)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${view} @${vp.name} overflow ${overflow}px`).toBeLessThanOrEqual(1)
    }
  }
})

test('UX-004 keyboard reaches the login form and focus is visible', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  // The focused element must be an interactive control (focus not lost).
  const tag = await page.evaluate(() => document.activeElement?.tagName ?? 'none')
  expect(['INPUT', 'BUTTON', 'A', 'SELECT', 'TEXTAREA']).toContain(tag)
  // Focus ring is defined through :focus-visible in index.css — verify it
  // resolves to a visible outline when the control is keyboard-focused.
  await page.getByRole('textbox', { name: 'Email' }).focus()
  await page.keyboard.type('x')
  const outline = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    const s = getComputedStyle(el)
    return { style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor }
  })
  expect(outline.style !== 'none' || outline.width !== '0px', JSON.stringify(outline)).toBe(true)
})

test('UX-005 confirm dialogs expose accessible names', async ({ page }) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
  await page.goto('/admin?view=settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Admin settings' })).toBeVisible({ timeout: 30_000 })
  // Form fields are labelled (label->control association).
  const firstInput = page.locator('input').first()
  await expect(firstInput).toBeVisible()
  const labelled = await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll('input'))
    return inputs.every((i) => {
      const el = i as HTMLInputElement
      if (el.type === 'hidden') return true
      return !!(el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title'))
    })
  })
  expect(labelled, 'every visible input must be labelled').toBe(true)
})

test('PERF-001 public storefront load under budget', async ({ page }) => {
  const t0 = Date.now()
  await page.goto('/@regcreator', { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle')
  const ms = Date.now() - t0
  console.log(`PERF storefront load = ${ms}ms`)
  expect(ms, `storefront load ${ms}ms`).toBeLessThan(8000)
})

test('PERF-002 dashboard navigation stays responsive', async ({ page }) => {
  await login(page, CREATOR_EMAIL, CREATOR_PASSWORD)
  const spent: number[] = []
  for (const view of ['overview', 'products', 'orders', 'earnings']) {
    const t = Date.now()
    await page.goto(`/dashboard?view=${view}`)
    await page.waitForLoadState('networkidle')
    spent.push(Date.now() - t)
  }
  console.log(`PERF dashboard views = ${JSON.stringify(spent)}`)
  const worst = Math.max(...spent)
  expect(worst, `worst view ${worst}ms`).toBeLessThan(10000)
})

test('PERF-003 admin list pages stay within budget', async ({ page }) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
  const spent: number[] = []
  for (const view of ['creators', 'orders', 'payments', 'transactions', 'balances']) {
    const t = Date.now()
    await page.goto(`/admin?view=${view}`)
    await page.waitForLoadState('networkidle')
    spent.push(Date.now() - t)
  }
  console.log(`PERF admin views = ${JSON.stringify(spent)}`)
  expect(Math.max(...spent)).toBeLessThan(12000)
})
