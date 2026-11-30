import { expect, test } from '@playwright/test'

// Credential-free smoke suite (runs in CI with placeholder Supabase env).
//
// These cover the critical *public* entry points and their client-side
// validation, which is exactly the surface a deployment can silently break
// (blank auth pages, a dead error route, a form that no longer validates before
// it calls the network). Nothing here signs in, creates records, or touches
// money — so it is deterministic and safe to run on every push.
//
// The authenticated journeys (checkout, delivery, withdrawals, admin PIN) stay
// env-gated in their own specs; a skip there is not a pass (see AGENTS.md).

test('landing page renders the SPA shell and main landmark', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#root')).toBeAttached()
  await expect(page.locator('main#main-content')).toBeVisible()
  await expect(page).toHaveTitle(/PayPage/)
})

const AUTH_ROUTES = ['/login', '/signup', '/forgot-password']

for (const path of AUTH_ROUTES) {
  test(`${path} renders its form`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator('main#main-content')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible()
  })
}

test('login validates client-side before any network call', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()

  await expect(page.getByText('Enter a valid email address.')).toBeVisible()
  await expect(page.getByText('Enter your password.')).toBeVisible()

  await page.getByRole('textbox', { name: 'Email' }).fill('not-an-email')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page.getByText('Enter a valid email address.')).toBeVisible()
})

test('signup enforces required fields and the terms checkbox', async ({ page }) => {
  await page.goto('/signup')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()

  await expect(page.getByText('Enter your name.')).toBeVisible()
  await expect(page.getByText('Enter a 10-digit mobile number starting with 6-9.')).toBeVisible()
  await expect(page.getByText('Accept the Terms and Privacy Policy to continue.')).toBeVisible()
})

test('forgot-password rejects a malformed email', async ({ page }) => {
  await page.goto('/forgot-password')
  await page.getByRole('textbox', { name: 'Email' }).fill('nope')
  await page.getByRole('button', { name: 'Send reset link', exact: true }).click()
  await expect(page.getByText('Enter a valid email address.')).toBeVisible()
})

test('error routes render their status pages', async ({ page }) => {
  await page.goto('/404')
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()

  await page.goto('/403')
  await expect(page.getByRole('heading', { level: 1, name: 'Access denied' })).toBeVisible()
})

for (const path of ['/terms', '/privacy']) {
  test(`${path} legal page renders with a heading`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator('main#main-content')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })
}
