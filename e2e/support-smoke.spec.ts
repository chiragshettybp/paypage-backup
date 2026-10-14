import { test, expect, type Page } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174'
const UID = '00000000-0000-4000-8000-000000000001'
const T1 = '00000000-0000-4000-8000-000000000011'

const TICKET = {
  id: T1,
  ticket_number: 'SUP-00042',
  creator_id: UID,
  category_id: null,
  subject: 'Withdrawal question',
  description: 'When will my payout arrive?',
  status: 'new',
  priority: 'normal',
  assigned_agent_id: null,
  last_message_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  first_response_at: null,
  resolved_at: null,
  closed_at: null,
  sla_due_at: null,
  is_spam: false,
  is_merged: false,
  created_at: new Date(Date.now() - 86400_000).toISOString(),
  updated_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  deleted_at: null,
  support_categories: { name: 'Payouts & Withdrawals', icon: 'Banknote' },
}

const MSG = {
  id: '00000000-0000-4000-8000-000000000021',
  ticket_id: T1,
  sender_id: UID,
  sender_role: 'creator',
  message_type: 'public',
  body: 'When will my payout arrive?',
  client_message_id: null,
  edited_at: null,
  deleted_at: null,
  created_at: new Date(Date.now() - 3600_000).toISOString(),
  updated_at: new Date(Date.now() - 3600_000).toISOString(),
  sender: { id: UID, name: 'QA', username: 'qa', avatar_url: null },
}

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

async function mock(page: Page) {
  await page.route('**/rest/v1/support_tickets*', async (route) => {
    const url = route.request().url()
    if (url.includes('id=eq.')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TICKET) })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([TICKET]) })
  })
  await page.route('**/rest/v1/support_messages*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([MSG]) })
  })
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

test('support views switch: home, list, chat, create', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await seed(page)
  await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-support')))
  await expect(page.getByRole('dialog', { name: 'Support' })).toBeVisible({ timeout: 15000 })

  // Home shows the real ticket (new badge, preview, relative time).
  await expect(page.getByText('SUP-00042')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('Withdrawal question').first()).toBeVisible()
  await expect(page.getByText('5m ago')).toBeVisible()

  // Expand via toggle, then open the ticket -> persisted conversation.
  await page.getByRole('button', { name: 'Expand support panel' }).click()
  await page.getByRole('button', { name: /Withdrawal question/ }).click()
  await expect(page.getByText('When will my payout arrive?')).toBeVisible({ timeout: 15000 })
  await expect(page.getByPlaceholder('Type your message...')).toBeVisible()

  // Back -> list view shows full history.
  await page.getByRole('button', { name: 'Back to support home' }).click()
  await page.getByRole('button', { name: /My tickets/ }).click()
  await expect(page.getByText('SUP-00042')).toBeVisible({ timeout: 15000 })

  // Back -> create flow loads categories (empty list here -> category grid empty, form usable).
  await page.getByRole('button', { name: 'Back to support home' }).click()
  await page.getByRole('button', { name: /Start a conversation/ }).click()
  await expect(page.getByPlaceholder('Brief description of your issue')).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByText('How can we help?')).toBeVisible()

  expect(errors).toEqual([])
})
