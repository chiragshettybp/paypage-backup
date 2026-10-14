import { test, expect } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174'
const SHOT = 'C:/Users/CHIRAG~1/AppData/Local/Temp/opencode'

test('capture support headers', async ({ page }) => {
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

  // Desktop drawer header.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-support')))
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible({ timeout: 15000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${SHOT}/header-desktop.png` })
  await page.keyboard.press('Escape')

  // Mobile sheet header.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-support')))
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible({ timeout: 15000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${SHOT}/header-mobile.png`, clip: { x: 0, y: 300, width: 390, height: 350 } })
  expect(true).toBe(true)
})
