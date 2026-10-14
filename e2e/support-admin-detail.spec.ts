import { test, expect, type Page } from '@playwright/test'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174'
const ADMIN_ID = '00000000-0000-4000-8000-000000000002'
const T1 = '00000000-0000-4000-8000-000000000011'

const PROFILE = {
  id: ADMIN_ID,
  email: 'admin@example.com',
  name: 'QA Admin',
  username: 'qaadmin',
  avatar_url: null,
  bio: '',
  social_links: {},
  role: 'admin',
  is_suspended: false,
  storefront_visible: false,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}

const TICKET = {
  id: T1,
  ticket_number: 'SUP-00042',
  creator_id: '00000000-0000-4000-8000-000000000001',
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
  profiles: {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'QA Creator',
    username: 'qacreator',
    email: 'creator@example.com',
    avatar_url: null,
  },
}

const CREATOR_MSG = {
  id: '00000000-0000-4000-8000-000000000021',
  ticket_id: T1,
  sender_id: '00000000-0000-4000-8000-000000000001',
  sender_role: 'creator',
  message_type: 'public',
  body: 'When will my payout arrive?',
  client_message_id: null,
  edited_at: null,
  deleted_at: null,
  created_at: new Date(Date.now() - 3600_000).toISOString(),
  updated_at: new Date(Date.now() - 3600_000).toISOString(),
  sender: { id: '00000000-0000-4000-8000-000000000001', name: 'QA Creator', username: 'qacreator', avatar_url: null },
}

async function seedAdmin(page: Page) {
  await page.addInitScript((uid: string) => {
    window.localStorage.setItem(
      'sb-ssexwmtmwkoilivtacpk-auth-token',
      JSON.stringify({
        access_token: 'qa-fake-jwt',
        refresh_token: 'qa-fake-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: uid, email: 'admin@example.com', role: 'authenticated' },
      }),
    )
  }, ADMIN_ID)
}

async function mockAdmin(page: Page) {
  const sent: typeof CREATOR_MSG[] = []
  let status = 'new'
  await page.route('**/rest/v1/profiles*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PROFILE) }),
  )
  await page.route('**/rest/v1/support_tickets*', async (route) => {
    const method = route.request().method()
    const url = route.request().url()
    if (method === 'PATCH') {
      status = 'resolved'
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...TICKET, status }),
      })
      return
    }
    if (url.includes('id=eq.')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...TICKET, status }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ ...TICKET, status }]),
    })
  })
  await page.route('**/rest/v1/support_messages*', async (route) => {
    if (route.request().method() === 'POST') {
      const reply = { ...CREATOR_MSG, id: `m-sent-${sent.length}`, sender_id: ADMIN_ID, sender_role: 'admin', body: 'On its way today.' }
      sent.push(reply)
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(reply) })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CREATOR_MSG, ...sent]) })
  })
  await page.route('**/rest/v1/support_ticket_read_states*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/rest/v1/support_categories*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
}

test('admin opens ticket from inbox, replies, changes status', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await seedAdmin(page)
  await mockAdmin(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${BASE}/admin?view=support`, { waitUntil: 'networkidle' })

  // Inbox lists the ticket; the card links to the detail page.
  await expect(page.getByText('SUP-00042')).toBeVisible({ timeout: 15000 })
  await page.getByRole('link', { name: /Withdrawal question/ }).click()
  await expect(page).toHaveURL(/\/admin\/support\/.+/, { timeout: 15000 })

  // Detail shows subject, creator message, reply composer and controls.
  const conversation = page.getByRole('list', { name: 'Ticket conversation' })
  await expect(conversation.getByText('When will my payout arrive?')).toBeVisible({ timeout: 15000 })
  await expect(page.getByPlaceholder('Write a reply…')).toBeVisible()

  // Send a public reply.
  await page.getByPlaceholder('Write a reply…').fill('On its way today.')
  await page.getByRole('button', { name: 'Send reply' }).click()
  await expect(conversation.getByText('On its way today.')).toBeVisible({ timeout: 15000 })

  // Change status to resolved.
  await page.getByRole('button', { name: 'Ticket status' }).click()
  await page.getByRole('option', { name: 'Resolved' }).click()
  await expect(page.getByText('Status set to resolved')).toBeVisible({ timeout: 15000 })

  // Back to inbox.
  await page.getByRole('link', { name: 'Back to support inbox' }).click()
  await expect(page).toHaveURL(/\/admin\?view=support/, { timeout: 15000 })
  await expect(page.getByText('SUP-00042')).toBeVisible({ timeout: 15000 })

  expect(errors).toEqual([])
})
