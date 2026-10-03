import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, Banknote, LineChart, PiggyBank, ReceiptIndianRupee, Sparkles } from 'lucide-react'
import { APP_NAME, MIN_WITHDRAWAL } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CtaBanner,
  FaqList,
  FeatureGrid,
  LegalShell,
  LinkCardGrid,
  P,
  Section,
  StatGrid,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'

const toc: TocItem[] = [
  { id: 'platform-fee', label: 'Platform fee' },
  { id: 'plans', label: 'Plans' },
  { id: 'payment-fees', label: 'Payment fees' },
  { id: 'payouts', label: 'Payouts' },
  { id: 'pay-what-you-want', label: 'Pay what you want' },
  { id: 'taxes', label: 'Taxes' },
  { id: 'no-hidden-fees', label: 'No hidden fees' },
  { id: 'faq', label: 'FAQ' },
]

export function PricingPage() {
  const navigate = useNavigate()

  return (
    <LegalShell
      eyebrow="Pricing"
      title="One fee, shown before you publish"
      description={
        <>
          {APP_NAME} charges a single platform fee on completed transactions. No listing fees, no
          monthly minimums, no charge for a creator account that has not sold. Everything below is
          the complete fee structure.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      next={{ title: 'Features', description: 'What creators get on PayPage', to: '/features' }}
    >
      <div className="space-y-12">
        <Section
          id="platform-fee"
          eyebrow="01"
          title="The platform fee"
          description="A single percentage taken from the sale price when a buyer completes checkout. Your buyer pays exactly the listed price."
        >
          <StatGrid
            items={[
              { value: '5%', label: 'Platform fee', hint: 'Per completed transaction' },
              { value: '₹0', label: 'Account fee', hint: 'Free to list unlimited products' },
              { value: '₹0', label: 'Monthly minimum', hint: 'No revenue threshold' },
              { value: 'T+3', label: 'Payout cycle', hint: 'Bank transfer after settlement' },
            ]}
          />
          <Callout tone="info" title="How the fee is calculated">
            On a ₹1,000 sale you keep ₹950 before payment-processing costs. The exact figure is shown
            in your earnings breakdown for every order, including refunds and disputes.
          </Callout>
        </Section>

        <Section
          id="plans"
          eyebrow="02"
          title="Creator plans"
          description="Every plan includes unlimited products, unlimited sessions and the full feature set. Plans differ only in settlement speed and support."
        >
          <TermTable
            caption="Plan comparison"
            head={['Plan', 'Platform fee', 'Payouts', 'Support']}
            rows={[
              [
                'Starter',
                '5%',
                'Weekly, every Monday',
                'Email, within 2 business days',
              ],
              [
                <>
                  <span className="font-semibold text-foreground">Pro</span>
                  <span className="ml-2 rounded-full bg-brand-100 px-2 py-0.5 text-[0.6875rem] font-semibold text-brand-950">
                    Most popular
                  </span>
                </>,
                '5%',
                'Daily, next business day',
                'Priority email, within 24 hours',
              ],
              [
                'Studio',
                '4%',
                'Daily, same business day',
                'Named contact, same business day',
              ],
            ]}
          />
          <FeatureGrid
            items={[
              {
                title: 'Unlimited listings',
                description: 'Publish as many products and sessions as you like. There is no cap and no listing fee.',
                icon: Sparkles,
              },
              {
                title: 'Paid consultations',
                description: 'Book 1:1 sessions with per-slot pricing, automated reminders and your own cancellation window.',
                icon: ReceiptIndianRupee,
              },
              {
                title: 'Pay-what-you-want',
                description: 'Let buyers set their own price above your minimum, and keep the full amount over that minimum.',
                icon: PiggyBank,
              },
              {
                title: 'Earnings dashboard',
                description: 'Every order, fee, refund and payout reconciled in one ledger you can export.',
                icon: LineChart,
              },
            ]}
          />
        </Section>

        <Section
          id="payment-fees"
          eyebrow="03"
          title="Payment processing fees"
          description="Processing is handled by our payment partner, Razorpay. Their fees are charged on top of the platform fee and vary by payment method."
        >
          <TermTable
            caption="Razorpay processing fees (India)"
            head={['Method', 'Platform fee', 'Razorpay fee', 'Buyer pays']}
            rows={[
              ['UPI', '5%', '0%', 'Listed price'],
              ['Debit / credit card', '5%', '2%', 'Listed price'],
              ['Net banking', '5%', '2%', 'Listed price'],
              ['Wallet', '5%', '1.5%', 'Listed price'],
            ]}
          />
          <Callout tone="note" title="Who pays the processing fee">
            You choose in your payout settings whether processing fees are deducted from your earnings
            or added to the buyer's total at checkout. The default is deduction from earnings.
          </Callout>
        </Section>

        <Section
          id="payouts"
          eyebrow="04"
          title="Payouts and settlement"
        >
          <SubSection title="How money reaches you">
            <BulletList
              items={[
                'A buyer completes checkout and the payment is captured by Razorpay.',
                <>The sale appears in your dashboard as <span className="font-medium text-foreground">Paid</span>, net of platform and processing fees.</>,
                <>Funds become withdrawable after the settlement window, which is <span className="font-medium text-foreground">3 business days</span> from capture.</>,
                `You withdraw to any supported Indian bank account from a minimum of ₹${MIN_WITHDRAWAL}.`,
                'Payouts initiated before 4:00 PM IST on a business day are processed the same day.',
              ]}
            />
          </SubSection>
          <SubSection title="Withdrawals">
            <TermTable
              head={['Method', 'Minimum', 'Arrival', 'Fee']}
              rows={[
                ['Bank account (IMPS / NEFT)', `₹${MIN_WITHDRAWAL}`, '1–2 business days', 'Free'],
                ['UPI', `₹${MIN_WITHDRAWAL}`, 'Same business day', 'Free'],
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="Withdrawals are reviewed">
            Withdrawals are checked against your completed sales before release. Reviews are automated
            for established accounts and manual only when a payment is flagged by the processor.
          </Callout>
        </Section>

        <Section
          id="pay-what-you-want"
          eyebrow="05"
          title="Pay-what-you-want pricing"
        >
          <P>
            For a pay-what-you-want listing you set the minimum you need. Buyers choose any amount at
            or above it. The platform fee is charged on what the buyer actually pays, so the 5% still
            applies to the full amount, not just the minimum.
          </P>
          <BulletList
            items={[
              'Buyers below your minimum cannot complete checkout.',
              'You can change or remove your minimum at any time; it applies to new orders only.',
              'No suggested price is shown unless you add one, so your brand sets the tone.',
            ]}
          />
        </Section>

        <Section id="taxes" eyebrow="06" title="Taxes">
          <BulletList
            items={[
              <>
                Prices you set on {APP_NAME} are treated as inclusive of GST unless you state otherwise
                in your product description.
              </>,
              'You are responsible for registering for and remitting tax on your own sales.',
              `${APP_NAME} may collect and report tax information where the law requires it, and will tell you before it does.`,
              'Payouts to your bank account do not include tax withholding unless we are required to apply it.',
            ]}
          />
        </Section>

        <Section
          id="no-hidden-fees"
          eyebrow="07"
          title="What we never charge for"
        >
          <BulletList
            items={[
              'Creating or closing a creator account.',
              'Publishing or unpublishing a product or session.',
              'Buyers messaging you, or you messaging buyers.',
              'Failed, reversed or disputed payments.',
              'Refunds we issue — the full order amount returns to the buyer.',
            ]}
          />
        </Section>

        <Section id="faq" eyebrow="08" title="Frequently asked questions">
          <FaqList
            items={[
              {
                question: 'Is there a monthly subscription?',
                answer:
                  'No. PayPage has no recurring charge. Pro and Studio differ in payout speed and support level, and you can change tier from your dashboard without a new contract.',
              },
              {
                question: 'What happens to the fee if a buyer requests a refund?',
                answer:
                  'If we approve the refund, the full order amount returns to the buyer and the platform fee on that order is reversed with it. You are not charged a refund fee.',
              },
              {
                question: 'Do you charge buyers a fee?',
                answer:
                  'No. Buyers pay exactly the listed price. Processing fees are absorbed by PayPage unless a creator explicitly opts to pass them on.',
              },
              {
                question: 'Can I change my fee tier later?',
                answer:
                  'Yes. Tier changes apply to future orders. Orders already captured keep the rate that was in effect when the buyer checked out.',
              },
              {
                question: 'Are international buyers supported?',
                answer:
                  'Checkout is available for buyers whose issuing bank or UPI handle is in India. Cards issued outside India are declined by the processor.',
              },
            ]}
          />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Refund Policy',
                description: 'When a buyer can get money back, and how to request it.',
                to: '/refund',
              },
              {
                title: 'Merchant Agreement',
                description: 'The contract between you and PayPage as a seller.',
                to: '/merchant-agreement',
              },
              {
                title: 'Earnings & payouts help',
                description: 'Step-by-step guide to your first withdrawal.',
                to: '/help',
                icon: Banknote,
              },
            ]}
          />
        </Section>

        <CtaBanner
          title="Start selling with a 5% fee"
          description="Create a free account, publish your first product, and keep ₹950 of every ₹1,000 sale."
          primary={{ label: 'Create free account', onPress: () => navigate('/signup') }}
          secondary={{ label: 'Read the terms', onPress: () => navigate('/terms') }}
        />

        <p className="flex items-center gap-1.5 text-xs leading-5 text-muted">
          Fees last reviewed 3 October 2026. Processor fees are set by Razorpay and can change.
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </p>
      </div>
    </LegalShell>
  )
}