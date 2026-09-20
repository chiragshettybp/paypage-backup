// Webhook signature verification test — mirrors
// supabase/functions/_shared/razorpay.ts verifyHmacSha256 exactly
// (WebCrypto HMAC-SHA256, hex compare, constant-time loop).
// Run: node scripts/webhook-signature-test.mjs
import { webcrypto } from 'node:crypto'

const encoder = new TextEncoder()

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function hmacSha256Hex(secret, message) {
  const key = await webcrypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return toHex(await webcrypto.subtle.sign('HMAC', key, encoder.encode(message)))
}

async function verifyHmacSha256(secret, message, signatureHex) {
  if (!signatureHex || !/^[0-9a-fA-F]+$/.test(signatureHex)) return false
  const expected = await hmacSha256Hex(secret, message)
  if (expected.length !== signatureHex.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ signatureHex.toLowerCase().charCodeAt(i)
  }
  return diff === 0
}

// Cross-check against Node's native HMAC (independent implementation).
import { createHmac } from 'node:crypto'

let pass = 0
let fail = 0
async function check(name, actual, expected = true) {
  const ok = actual === expected
  if (ok) pass++
  else fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`)
}

const secret = 'test_webhook_secret_123'
const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_TEST123' } } } })
const validSig = createHmac('sha256', secret).update(body).digest('hex')

await check('valid signature verifies', await verifyHmacSha256(secret, body, validSig))
await check('matches Node native HMAC', (await hmacSha256Hex(secret, body)) === validSig)
await check('tampered body rejected', await verifyHmacSha256(secret, body + ' ', validSig), false)
await check('wrong secret rejected', await verifyHmacSha256('wrong', body, validSig), false)
await check('empty signature rejected', await verifyHmacSha256(secret, body, ''), false)
await check('non-hex signature rejected', await verifyHmacSha256(secret, body, 'zzzz'), false)
await check('uppercase hex accepted', await verifyHmacSha256(secret, body, validSig.toUpperCase()))
await check('truncated signature rejected', await verifyHmacSha256(secret, body, validSig.slice(0, 32)), false)
await check('parsed-then-restringified body rejected (raw-body rule)',
  await verifyHmacSha256(secret, JSON.stringify(JSON.parse(body)), validSig.replace(/.$/, '0')), false)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
