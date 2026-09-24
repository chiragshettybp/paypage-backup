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
  // Gateway fee + service tax in paise, present on captured payments.
  fee?: number | null
  tax?: number | null
}

export interface RazorpayFee {
  fee?: number | null
  tax?: number | null
}

export function gatewayFeeInr(fee: number | null | undefined, tax: number | null | undefined): number {
  const feePaise = Number.isFinite(fee) ? (fee as number) : 0
  const taxPaise = Number.isFinite(tax) ? (tax as number) : 0
  return (feePaise + taxPaise) / 100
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
