import { expect, test } from '@playwright/test'

// Workstreams H + I (accessibility entry point, SEO head management).
//
// Credential-free by design: these assertions only touch routes that render
// without a signed-in session or live storefront data (`/`, `/login`,
// `/privacy`). Everything else in the suite stays env-gated; this spec must
// never skip, because a broken skip link or a leaked canonical/noindex is
// exactly the regression nobody notices locally.

test('landing page exposes a working skip link to main content', async ({ page }) => {
  await page.goto('/')

  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeAttached()

  // Hidden until focused, then revealed.
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()

  await skip.press('Enter')
  await expect(page).toHaveURL(/#main-content$/)
  await expect(page.locator('main#main-content')).toBeVisible()
})

test('every public layout provides the #main-content target', async ({ page }) => {
  for (const path of ['/', '/privacy']) {
    await page.goto(path)
    await expect(page.locator('main#main-content')).toHaveCount(1)
  }
})

test('landing page sets title, description, canonical and Open Graph tags', async ({ page }) => {
  await page.goto('/')

  await expect(page).toHaveTitle(/PayPage/)

  const description = page.locator('meta[name="description"]')
  await expect(description).toHaveAttribute('content', /.+/)

  // Canonical is absolute so a scraped/copied URL cannot fragment ranking.
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /^https?:\/\/.+/)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /.+/)
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', /.+/)

  // Public pages must not carry a stale noindex from a previous private route.
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
})

test('private routes are marked noindex', async ({ page }) => {
  await page.goto('/login')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)
})

test('navigating from a private route to a public one clears noindex', async ({ page }) => {
  await page.goto('/login')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)

  await page.goto('/privacy')
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/privacy$/)
})

test('robots.txt and sitemap.xml are served and consistent', async ({ request }) => {
  const robots = await request.get('/robots.txt')
  expect(robots.status()).toBe(200)
  const robotsBody = await robots.text()
  expect(robotsBody).toContain('Sitemap:')
  expect(robotsBody).toContain('Disallow: /dashboard')
  expect(robotsBody).toContain('Disallow: /admin')

  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.status()).toBe(200)
  const sitemapBody = await sitemap.text()
  // Public marketing/legal routes are listed; private ones never are.
  expect(sitemapBody).toContain('<loc>https://paypage.app/</loc>')
  expect(sitemapBody).not.toContain('/dashboard')
  expect(sitemapBody).not.toContain('/admin')
})
