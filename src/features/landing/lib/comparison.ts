/**
 * Data for the landing "Side by side" comparison section ("Where PayPage pulls
 * ahead").
 *
 * Accuracy rules (see AGENTS.md + the task brief):
 * - PayPage cells come from the live `platform_settings` row and the shipped
 *   pricing page: an 8% platform fee per completed sale, with Razorpay payment
 *   processing (0–2% depending on method) charged separately. The two are never
 *   combined into one figure.
 * - Calendly and Gumroad cells come from their public pricing pages (verified
 *   October 2026). A cell is marked `cross` only when the absence is verifiable;
 *   otherwise it stays a neutral `dash` rather than a fabricated limitation.
 */
export type ComparisonCell =
  | { kind: 'text'; text: string }
  | { kind: 'check' }
  | { kind: 'cross' }
  | { kind: 'dash' }

export interface ComparisonRow {
  /** Left-hand feature label. */
  feature: string
  /** One cell per product column, in order: PayPage, Calendly, Gumroad. */
  cells: ComparisonCell[]
}

export interface ComparisonGroup {
  heading: string
  rows: ComparisonRow[]
}

export const COMPARISON_PRODUCTS = [
  { key: 'paypage', name: 'PayPage' },
  { key: 'calendly', name: 'Calendly' },
  { key: 'gumroad', name: 'Gumroad' },
] as const

const cross: ComparisonCell = { kind: 'cross' }
const text = (value: string): ComparisonCell => ({ kind: 'text', text: value })

export const COMPARISON_GROUPS: ComparisonGroup[] = [
  {
    heading: 'Pricing',
    rows: [
      {
        feature: 'Platform transaction fee',
        /**
         * PayPage: live platform_settings commission_rate = 8% per sale.
         * Calendly: no per-sale fee — it charges per-seat subscription plans.
         * Gumroad: 10% + $0.50 per direct sale (30% via its Discover marketplace).
         */
        cells: [text('8% per sale'), text('No per-sale fee'), text('10% + 50¢')],
      },
      {
        feature: 'Payment processing fee',
        /**
         * Processing is separate from the platform fee on all three.
         * PayPage: Razorpay — 0% UPI, 2% card/net banking, 1.5% wallet.
         * Calendly / Gumroad: card processing via Stripe at 2.9% + 30¢.
         */
        cells: [text('0–2% · Razorpay'), text('2.9% + 30¢'), text('2.9% + 30¢')],
      },
    ],
  },
  {
    heading: 'Creator tools',
    rows: [
      {
        feature: 'Storefront customization',
        /**
         * PayPage: full visual builder, saved themes and one accent colour.
         * Calendly: only its booking page is themeable, on paid plans.
         * Gumroad: only profile colours and a logo, not a full storefront.
         */
        cells: [text('Visual builder · themes'), text('Booking page only'), text('Profile colors only')],
      },
      {
        feature: 'Instagram auto DM',
        /**
         * PayPage: AutoDM, a separate product reached through an access request,
         * offered free to creators. Calendly / Gumroad: no Instagram DM
         * automation is offered.
         */
        cells: [text('AutoDm FREE'), cross, cross],
      },
    ],
  },
  {
    heading: 'Earnings & payouts',
    rows: [
      {
        feature: 'Earn by clipping',
        /**
         * PayPage: creators join admin clip campaigns and earn per 1k valid
         * views. Calendly and Gumroad ship no clipping reward programme.
         */
        cells: [text('Per 1K/views'), cross, cross],
      },
      {
        feature: 'Withdrawals within 12 hours',
        /**
         * PayPage: withdrawal processing target is within 12 hours.
         * Calendly: payouts run through Stripe/PayPal, not its own rail.
         * Gumroad: weekly payouts with a $100 minimum.
         */
        cells: [text('Within 12 hours'), cross, text('Weekly · $100 min')],
      },
    ],
  },
]
