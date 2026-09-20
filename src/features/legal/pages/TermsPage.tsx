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

export function TermsPage() {
  return (
    <article className="space-y-8">
      <header className="space-y-1.5">
        <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
          Terms &amp; Conditions
        </h1>
        <p className="text-sm leading-5 text-muted">Last updated: 19 September 2026</p>
      </header>

      <Section title="1. Agreement">
        <p>
          These Terms &amp; Conditions govern your access to and use of {APP_NAME}, a platform that
          lets creators list and sell digital products and paid sessions, and lets buyers purchase
          them. By creating an account or using the platform you agree to these terms.
        </p>
      </Section>

      <Section title="2. Accounts">
        <p>
          You must provide accurate information, keep your credentials secure, and be responsible for
          all activity under your account. You must be at least 18 years old to sell on {APP_NAME}.
          We may suspend or close accounts that violate these terms, break the law, or pose a risk to
          other users.
        </p>
      </Section>

      <Section title="3. Selling as a creator">
        <p>
          You retain ownership of the content you upload. You grant {APP_NAME} the licence needed to
          host, display and deliver your products and sessions to buyers. You are responsible for the
          legality, accuracy and quality of what you sell, for honouring the sessions you accept, and
          for the taxes that apply to your sales.
        </p>
      </Section>

      <Section title="4. Fees and payments">
        <p>
          Payments are processed by our payment partner, Razorpay. Each sale deducts a platform
          commission and a payment processing fee, shown to you before you publish a product or
          session and again in your earnings. Earnings are credited to your {APP_NAME} balance after a
          successful payment and can be withdrawn to a supported bank account, subject to our review
          and applicable limits.
        </p>
      </Section>

      <Section title="5. Refunds and disputes">
        <p>
          Because digital products and sessions are delivered instantly, sales are generally final.
          Where a payment fails, is disputed, or is reversed by the payment provider, we may reverse
          the related earnings, and repeated issues may result in account review. Contact support if
          you believe a charge is incorrect.
        </p>
      </Section>

      <Section title="6. Acceptable use">
        <p>
          You may not use {APP_NAME} to sell illegal content, infringe intellectual property, mislead
          buyers, or attempt to defraud the platform or its payment systems. You may not attempt to
          bypass fees by taking payments off-platform for goods or services first discovered on{' '}
          {APP_NAME}.
        </p>
      </Section>

      <Section title="7. Availability and liability">
        <p>
          We work to keep {APP_NAME} available, but the service is provided on an &quot;as is&quot;
          basis without warranties of any kind. To the extent permitted by law, we are not liable for
          indirect or consequential losses, and our total liability is limited to the fees we earned
          from your account in the preceding three months.
        </p>
      </Section>

      <Section title="8. Changes and contact">
        <p>
          We may update these terms from time to time. Material changes will be communicated through
          the platform or by email. Continued use after an update means you accept the revised terms.
          For questions, contact us through the support channels listed on {APP_NAME}.
        </p>
      </Section>
    </article>
  )
}
