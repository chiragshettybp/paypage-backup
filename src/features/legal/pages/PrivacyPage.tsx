import type { ReactNode } from 'react'
import { APP_NAME } from '../../../lib/constants'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold leading-7 tracking-tight text-foreground">{title}</h2>
      <div className="space-y-2 text-sm leading-6 text-muted">{children}</div>
    </section>
  )
}

export function PrivacyPage() {
  return (
    <article className="space-y-8">
      <header className="space-y-1.5">
        <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
          Privacy Policy
        </h1>
        <p className="text-sm leading-5 text-muted">Last updated: 19 September 2026</p>
      </header>

      <Section title="1. What we collect">
        <p>
          When you create an account we collect your name, username, email address and phone number.
          When you sell or withdraw we collect the payout details you provide. We also record account
          activity such as products, sessions, orders, bookings and earnings needed to operate the
          platform.
        </p>
      </Section>

      <Section title="2. How we use it">
        <p>
          We use your information to provide and secure your account, process payments and
          withdrawals, deliver products and sessions, calculate fees and earnings, prevent fraud, and
          send you service messages such as verification and receipts. We do not sell your personal
          information.
        </p>
      </Section>

      <Section title="3. Payments">
        <p>
          Card, UPI and bank details are handled by our payment partner, Razorpay. {APP_NAME} does not
          store your full payment credentials. We receive the payment status and limited identifiers
          needed to confirm a sale and credit your balance.
        </p>
      </Section>

      <Section title="4. Sharing">
        <p>
          We share data with service providers that help us run {APP_NAME}, including our payment
          processor and our hosting and database provider, only to the extent needed to provide the
          service. We may disclose information where required by law or to protect the rights and
          safety of our users.
        </p>
      </Section>

      <Section title="5. Retention">
        <p>
          We keep account and transaction records for as long as your account is active and for the
          period afterwards required for legal, tax and accounting purposes. When data is no longer
          needed we delete or anonymise it.
        </p>
      </Section>

      <Section title="6. Your choices">
        <p>
          You can review and update your profile information from your account settings at any time.
          Subject to applicable law, you may request access to, correction of, or deletion of your
          personal data, and you can withdraw consent for optional communications. Some records must
          be retained for legal reasons.
        </p>
      </Section>

      <Section title="7. Security and contact">
        <p>
          We use encryption in transit, access controls and row-level security to protect your data.
          No system is perfectly secure, so please use a strong, unique password. For privacy
          questions or requests, contact us through the support channels listed on {APP_NAME}.
        </p>
      </Section>
    </article>
  )
}
