import { test, expect, type Page } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174'
const SHOT = 'C:/Users/CHIRAG~1/AppData/Local/Temp/opencode'
const UID = '00000000-0000-4000-8000-000000000001'

async function seed(page: Page) {
  await page.addInitScript((uid: string) => {
    window.localStorage.setItem(
      'sb-ssexwmtmwkoilivtacpk-auth-token',
      JSON.stringify({
        access_token: 'qa-fake-jwt',
        refresh_token: 'qa-fake-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: uid, email: 'qa@example.com', role: 'authenticated' },
      }),
    )
  }, UID)
}

async function mockEmpty(page: Page) {
  await page.route('**/rest/v1/support_tickets*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/rest/v1/support_ticket_read_states*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/rest/v1/support_categories*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/rest/v1/support_faq_articles*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
}

async function openPanel(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-support')))
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible({ timeout: 15000 })
}

// Transform-aware geometry: what the user actually sees on screen.
async function dialogBox(page: Page) {
  const rect = await page.getByRole('dialog', { name: 'Support' }).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  })
  const viewport = page.viewportSize()
  if (!viewport) throw new Error('no viewport')
  return { ...rect, visibleHeight: viewport.height - rect.y, viewport }
}

async function dragHandleCenter(page: Page) {
  const handle = page.locator('[data-slot="drawer-handle"]')
  await expect(handle).toBeVisible()
  const box = await handle.boundingBox()
  if (!box) throw new Error('no handle box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function drag(page: Page, fromY: number, toY: number, x = 195) {
  await page.mouse.move(x, fromY)
  await page.mouse.down()
  await page.mouse.move(x, toY, { steps: 12 })
  await page.mouse.up()
}

// Slow drag (~0.2px/ms): distance rules decide, velocity must not fling.
async function slowDrag(page: Page, fromY: number, toY: number, x = 195) {
  await page.mouse.move(x, fromY)
  await page.mouse.down()
  const steps = 12
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(x, fromY + ((toY - fromY) * i) / steps)
    await page.waitForTimeout(50)
  }
  await page.mouse.up()
}

test('sheet is edge-to-edge and collapsed at ~65dvh on mobile widths', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await seed(page)
  await mockEmpty(page)

  for (const [width, height] of [[320, 640], [360, 800], [390, 844], [430, 932]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
    await openPanel(page)
    await expect(page.getByText('No tickets yet')).toBeVisible({ timeout: 15000 })
    const box = await dialogBox(page)
    // Edge-to-edge: no left/right gap.
    expect(Math.abs(box.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.x + box.width - width)).toBeLessThanOrEqual(1)
    // Collapsed to ~65% of viewport height visible.
    expect(Math.abs(box.visibleHeight - height * 0.65)).toBeLessThan(60)
    // Bottom-anchored (dialog bottom edge at/below the viewport bottom).
    expect(box.y + box.height).toBeGreaterThanOrEqual(height - 2)
    // No page-level horizontal overflow.
    const overflow = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth,
      c: document.documentElement.clientWidth,
    }))
    expect(overflow.w).toBeLessThanOrEqual(overflow.c + 1)
    await page.screenshot({ path: `${SHOT}/sheet-collapsed-${width}.png` })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Support' })).toBeHidden()
  }
  expect(errors).toEqual([])
})

test('swipe up expands, swipe down collapses, swipe down dismisses', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await seed(page)
  await mockEmpty(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await openPanel(page)
  await expect(page.getByText('No tickets yet')).toBeVisible({ timeout: 15000 })

  const start = await dragHandleCenter(page)

  // Slow small drag down from collapsed -> snaps back (does not dismiss).
  await slowDrag(page, start.y, start.y + 60, start.x)
  await page.waitForTimeout(500)
  let box = await dialogBox(page)
  expect(Math.abs(box.visibleHeight - 844 * 0.65)).toBeLessThan(60)
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible()

  // Fast fling down from collapsed -> dismisses.
  const restart = await dragHandleCenter(page)
  await drag(page, restart.y, restart.y + 450, restart.x)
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeHidden({ timeout: 5000 })

  // Swipe up -> fullscreen.
  await openPanel(page)
  await expect(page.getByText('No tickets yet')).toBeVisible({ timeout: 15000 })
  const up = await dragHandleCenter(page)
  await drag(page, up.y, up.y - 400, up.x)
  await page.waitForTimeout(500)
  box = await dialogBox(page)
  expect(box.visibleHeight).toBeGreaterThan(844 * 0.9)
  expect(Math.abs(box.y)).toBeLessThanOrEqual(2)
  await page.screenshot({ path: `${SHOT}/sheet-expanded.png` })

  // Slow drag down from expanded -> collapses (does not dismiss).
  const top = (await dialogBox(page)).y + 60
  await slowDrag(page, top, top + 150, 195)
  await page.waitForTimeout(500)
  box = await dialogBox(page)
  expect(Math.abs(box.visibleHeight - 844 * 0.65)).toBeLessThan(60)
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible()

  // Toggle button expands/collapses without gestures.
  await openPanel(page)
  await page.getByRole('button', { name: 'Expand support panel' }).click()
  await page.waitForTimeout(500)
  box = await dialogBox(page)
  expect(box.visibleHeight).toBeGreaterThan(844 * 0.9)
  await page.getByRole('button', { name: 'Collapse support panel' }).click()
  await page.waitForTimeout(500)
  box = await dialogBox(page)
  expect(Math.abs(box.visibleHeight - 844 * 0.65)).toBeLessThan(60)
  await page.keyboard.press('Escape')

  expect(errors).toEqual([])
})

test('content scroll does not drag the sheet; desktop stays a right drawer', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await seed(page)
  await mockEmpty(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await openPanel(page)
  await expect(page.getByText('No tickets yet')).toBeVisible({ timeout: 15000 })

  // Wheel over the body must not move the sheet.
  const before = await dialogBox(page)
  await page.mouse.move(195, 600)
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(400)
  const after = await dialogBox(page)
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(2)
  await page.keyboard.press('Escape')

  // Desktop: right-side drawer, no sheet transform.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await openPanel(page)
  await expect(page.getByText('No tickets yet')).toBeVisible({ timeout: 15000 })
  const desk = await dialogBox(page)
  expect(desk.x).toBeGreaterThan(1280 / 2)
  expect(Math.abs(desk.width - 420)).toBeLessThan(30)
  expect(desk.height).toBeGreaterThan(700)
  await page.screenshot({ path: `${SHOT}/sheet-desktop.png` })
  await page.keyboard.press('Escape')

  expect(errors).toEqual([])
})
