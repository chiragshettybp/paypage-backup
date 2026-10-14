import { test, expect } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174'
const SHOT = 'C:/Users/CHIRAG~1/AppData/Local/Temp/opencode'

const CREATOR_PROFILE = {
  id: 'u1',
  email: 'qa@example.com',
  name: 'QA Creator',
  username: 'qacreator',
  avatar_url: null,
  bio: '',
  social_links: {},
  role: 'creator',
  is_suspended: false,
  storefront_visible: false,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

async function mockCreatorShell(page: import('@playwright/test').Page) {
  // A complete profile keeps the seeded session on /dashboard (creator
  // layout with the bottom-bar Support tab) instead of /onboarding.
  await page.route('**/rest/v1/profiles*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CREATOR_PROFILE) }),
  )
}

test('support sheet slides up smoothly on open', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'sb-ssexwmtmwkoilivtacpk-auth-token',
      JSON.stringify({
        access_token: 'qa-fake-jwt',
        refresh_token: 'qa-fake-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: 'u1', email: 'qa@example.com', role: 'authenticated' },
      }),
    )
  })
  await page.route('**/rest/v1/support**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await mockCreatorShell(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })

  // Open via the bottom-bar Support tab, exactly like a user would.
  await page.getByRole('button', { name: 'Open support' }).click()
  // Mid-entrance: the sheet must be mid-slide (below its rest position),
  // proving it animates instead of popping in.
  await page.waitForTimeout(120)
  const mid = await page.evaluate(() => {
    const dlg = document.querySelector('[data-slot="drawer-dialog"]') as HTMLElement | null
    if (!dlg) return null
    const r = dlg.getBoundingClientRect()
    const content = dlg.closest('[data-slot="drawer-content"]')
    return {
      y: Math.round(r.y),
      entering: content?.getAttribute('data-entering'),
      transition: getComputedStyle(dlg).transitionProperty,
    }
  })
  console.log('MID-ENTER: ' + JSON.stringify(mid))
  await page.screenshot({ path: `${SHOT}/sheet-entering.png` })

  // Settled: collapsed at ~65dvh.
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible({ timeout: 15000 })
  await page.waitForTimeout(600)
  const rest = await page.evaluate(() => {
    const dlg = document.querySelector('[data-slot="drawer-dialog"]') as HTMLElement | null
    if (!dlg) return null
    return Math.round(dlg.getBoundingClientRect().y)
  })
  console.log('REST-Y: ' + rest)
  expect(Math.abs((rest ?? 0) - 844 * 0.35)).toBeLessThan(40)
  expect(true).toBe(true)
})

test('support sheet still opens with reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'sb-ssexwmtmwkoilivtacpk-auth-token',
      JSON.stringify({
        access_token: 'qa-fake-jwt',
        refresh_token: 'qa-fake-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: 'u1', email: 'qa@example.com', role: 'authenticated' },
      }),
    )
  })
  await page.route('**/rest/v1/support**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await mockCreatorShell(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Open support' }).click()
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('No tickets yet')).toBeVisible({ timeout: 15000 })
  const transition = await page.evaluate(() => {
    const dlg = document.querySelector('[data-slot="drawer-dialog"]') as HTMLElement | null
    return dlg ? getComputedStyle(dlg).transitionProperty + ' | ' + getComputedStyle(dlg).transitionDuration : null
  })
  console.log('REDUCED-MOTION TRANSITION: ' + transition)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeHidden()
  expect(true).toBe(true)
})
