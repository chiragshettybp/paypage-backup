const RAZORPAY_API = 'https://api.razorpay.com/v1'

const encoder = new TextEncoder()

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function razorpayBasicAuth(keyId: string, keySecret: string): string {
  return `Basic ${btoa(`${keyId}:${keySecret}`)}`
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return toHex(signature)
}

export async function verifyHmacSha256(
  secret: string,
  message: string,
  signatureHex: string,
): Promise<boolean> {
  if (!signatureHex || !/^[0-9a-fA-F]+$/.test(signatureHex)) return false
  const expected = await hmacSha256Hex(secret, message)
  if (expected.length !== signatureHex.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ signatureHex.toLowerCase().charCodeAt(i)
  }
  return diff === 0
}

export interface RazorpayOrder {
  id: string
  amount: number
  currency: string
  status: string
  receipt: string | null
}

export interface RazorpayPayment {
  id: string
  order_id: string | null
  amount: number
  currency: string
  status: string
  captured: boolean
  email?: string | null
  contact?: string | null
}

export interface RazorpayPayout {
  id: string
  entity: string
  amount: number
  currency: string
  status: string
  fund_account_id: string
  mode: string
  purpose: string
  reference_id: string
  narration: string
  notes: Record<string, string>
  created_at: number
  fees: number
  tax: number
  utm: unknown
}

export interface RazorpayPayoutWebhookEvent {
  event: string
  payload: {
    payout: {
      entity: RazorpayPayout
    }
  }
}

export async function razorpayRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; keyId: string; keySecret: string },
): Promise<T> {
  const response = await fetch(`${RAZORPAY_API}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: razorpayBasicAuth(options.keyId, options.keySecret),
      'Content-Type': 'application/json',
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })

  const text = await response.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }

  if (!response.ok) {
    const description =
      (parsed as { error?: { description?: string } } | null)?.error?.description ??
      `Razorpay request failed with status ${response.status}`
    throw new Error(description)
  }

  return parsed as T
}
