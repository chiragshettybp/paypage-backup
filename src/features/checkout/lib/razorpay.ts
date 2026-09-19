export interface RazorpayCheckoutResult {
  razorpay_payment_id: string
  razorpay_order_id: string
  razorpay_signature: string
}

interface RazorpayOptions {
  key: string
  amount: number
  currency: string
  name: string
  description?: string
  order_id: string
  prefill?: { name?: string; email?: string; contact?: string }
  notes?: Record<string, string>
  theme?: { color?: string }
  handler?: (response: RazorpayCheckoutResult) => void
  modal?: { ondismiss?: () => void; escape?: boolean; backdropclose?: boolean }
}

interface RazorpayInstance {
  open: () => void
  on: (event: string, handler: (response: unknown) => void) => void
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance
  }
}

const SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js'
let loader: Promise<boolean> | null = null

export function loadRazorpay(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (window.Razorpay) return Promise.resolve(true)
  if (loader) return loader

  loader = new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = SCRIPT_SRC
    script.async = true
    script.onload = () => resolve(Boolean(window.Razorpay))
    script.onerror = () => {
      loader = null
      resolve(false)
    }
    document.body.appendChild(script)
  })
  return loader
}

export type RazorpayOpenResult =
  | { status: 'success'; result: RazorpayCheckoutResult }
  | { status: 'failed'; reason: string }
  | { status: 'dismissed' }
  | { status: 'unavailable' }

export function openRazorpayCheckout(
  options: Omit<RazorpayOptions, 'handler' | 'modal'>,
): Promise<RazorpayOpenResult> {
  return new Promise((resolve) => {
    const Razorpay = window.Razorpay
    if (!Razorpay) {
      resolve({ status: 'unavailable' })
      return
    }

    let settled = false
    const instance = new Razorpay({
      ...options,
      handler: (result) => {
        settled = true
        resolve({ status: 'success', result })
      },
      modal: {
        escape: true,
        backdropclose: false,
        ondismiss: () => {
          if (!settled) resolve({ status: 'dismissed' })
        },
      },
    })
    instance.on('payment.failed', (response: unknown) => {
      if (settled) return
      settled = true
      const error = (response as { error?: { description?: string; reason?: string } })?.error
      resolve({ status: 'failed', reason: error?.description ?? error?.reason ?? 'Payment failed' })
    })
    instance.open()
  })
}
