import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF ?? 'ssexwmtmwkoilivtacpk'
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!SERVICE_ROLE) {
  console.error('Set SUPABASE_SERVICE_ROLE_KEY (supabase projects api-keys --project-ref <ref>).')
  process.exit(1)
}

const EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'e2e-admin@paypage.test'
const PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? randomBytes(15).toString('base64url')

const AUTH_API = `https://${PROJECT_REF}.supabase.co/auth/v1/admin`
const REST_API = `https://${PROJECT_REF}.supabase.co/rest/v1`

async function api(base, path, init) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_ROLE,
      Authorization: `Bearer ${SERVICE_ROLE}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
  const text = await res.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = text
  }
  return { status: res.status, json }
}

async function findUserIdByEmail() {
  const { status, json } = await api(AUTH_API, '/users?per_page=1000', { method: 'GET' })
  if (status !== 200 || !Array.isArray(json?.users)) {
    throw new Error(`Could not list auth users to locate ${EMAIL} (status ${status}).`)
  }
  const match = json.users.find((user) => user.email === EMAIL)
  return match?.id ?? null
}

async function main() {
  let uid = null
  let created = false

  const create = await api(AUTH_API, '/users', {
    method: 'POST',
    body: JSON.stringify({
      email: EMAIL,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { source: 'e2e-smoke' },
    }),
  })

  if (create.status >= 200 && create.status < 300 && create.json?.id) {
    uid = create.json.id
    created = true
  } else {
    uid = await findUserIdByEmail()
    if (!uid) {
      console.error(`Create failed (status ${create.status}) and no existing user with ${EMAIL} was found.`)
      console.error(JSON.stringify(create.json))
      process.exit(1)
    }
    const update = await api(AUTH_API, `/users/${uid}`, {
      method: 'PUT',
      body: JSON.stringify({ password: PASSWORD }),
    })
    if (update.status !== 200) {
      console.error(`Reset password failed (status ${update.status}): ${JSON.stringify(update.json)}`)
      process.exit(1)
    }
  }

  const patch = await api(REST_API, `/profiles?id=eq.${uid}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ role: 'admin' }),
  })
  const admin = patch.status >= 200 && patch.status < 300 && patch.json?.[0]?.role === 'admin'
  if (!admin) {
    console.error(`Promote to admin failed (status ${patch.status}): ${JSON.stringify(patch.json)}`)
    process.exit(1)
  }

  const creds = { email: EMAIL, password: PASSWORD, uid }
  const credsPath = join(tmpdir(), 'supabase-e2e.json')
  writeFileSync(credsPath, JSON.stringify(creds, null, 2))
  console.log(`${created ? 'Created' : 'Ensured'} e2e admin: ${EMAIL}`)
  console.log(`uid: ${uid}`)
  console.log(`password: ${PASSWORD}`)
  console.log(`stored at: ${credsPath}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})