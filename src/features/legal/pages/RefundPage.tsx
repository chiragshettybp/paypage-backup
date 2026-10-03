import {
  BulletList,
  Callout,
  LegalShell,
  LinkCardGrid,
  NumberedList,
  P,
  Section,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'
import { APP_NAME, MIN_WITHDRAWAL } from '../../../lib/constants'

const toc: TocItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'buyer-eligibility', label: 'Buyer eligibility' },
  { id: 'digital-products', label: 'Digital products' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'how-to-request', label: 'How to request' },
  { id: 'timelines', label: 'Timelines' },
  { id: 'chargebacks', label: 'Chargebacks' },
  { id: 'creator-impact', label: 'Effect on earnings' },
  { id: 'exceptions', label: 'Exceptions' },
  { id: 'appeals', label: 'Appeals' },
]

export function RefundPage() {
  return (
    <LegalShell
      eyebrow="Policy"
      title="Refund Policy"
      description={
        <>
          {APP_NAME} delivers digital products immediately and sessions at a fixed agreed time. That
          makes most sales final, but buyers keep meaningful protections and creators keep clear
          expectations. This page explains exactly when money comes back.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Privacy Policy', description: 'What data we collect and why', to: '/privacy' }}
      next={{ title: 'Acceptable Use', description: 'What cannot be sold on PayPage', to: '/acceptable-use' }}
    >
      <div className="space-y-12">
        <Section
          id="overview"
          eyebrow="01"
          title="Overview"
          description="Because a digital product is delivered the moment payment clears, a buyer cannot return it the way they would return a physical parcel. Refunds therefore exist for specific, listed situations rather than as a general right to change your mind."
        >
          <Callout tone="note" title="Where the processor's rules win">
            Where a chargeback or reversal is filed through your bank or card issuer, those rules apply
            instead of this policy. We still log the outcome against your account.
          </Callout>
          <BulletList
            items={[
              'Refunds are issued to the original payment method only.',
              'A refund returns the full order amount to the buyer, including any platform fee.',
              'We never refund to a different account, UPI ID or wallet than the one charged.',
              'Requests are assessed by a human reviewer, not automatically.',
            ]}
          />
        </Section>

        <Section
          id="buyer-eligibility"
          eyebrow="02"
          title="When a buyer can request a refund"
        >
          <TermTable
            caption="Eligibility"
            head={['Situation', 'Eligible', 'Window']}
            rows={[
              ['Payment captured but product file never became accessible', 'Yes', '14 days'],
              ['Payment captured but session was never delivered by the creator', 'Yes', '14 days'],
              ['Session cancelled by the creator', 'Yes, automatic', 'Automatic'],
              ['Duplicate charge for the same order', 'Yes, automatic', '7 days'],
              ['Buyer selected the wrong listing in error', 'Yes, at creator discretion', '48 hours'],
              ['Delivered product was materially not as described', 'Yes, on review', '7 days'],
              ['Buyer changed their mind after downloading', 'No', '—'],
              ['Product delivered but the buyer used it extensively', 'No', '—'],
              ['Low quality or subjective dissatisfaction', 'No', '—'],
            ]}
          />
        </Section>

        <Section
          id="digital-products"
          eyebrow="03"
          title="Digital products"
          description="Files are released as soon as the payment is confirmed. A purchase that has been downloaded is treated as delivered."
        >
          <SubSection title="Automatic refunds">
            <BulletList
              items={[
                'The file could not be downloaded at all within 24 hours of purchase.',
                'The file you received is corrupt, truncated, or opens with an error we cannot fix.',
                'You were charged twice for the same listing within a short window.',
              ]}
            />
          </SubSection>
          <SubSection title="Reviewed on request">
            <BulletList
              items={[
                'You bought the wrong listing — tell us which one you meant and we will confirm the seller agrees.',
                'The listing described a different product from the one delivered, and the difference is material rather than cosmetic.',
                'The file is inaccessible from your region or device and the creator cannot resolve it.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="Downloads count as delivery">
            Once the download link has been generated for you, a refund will normally be declined. If
            something is wrong with the file, contact support first — most issues are resolved without
            a refund.
          </Callout>
        </Section>

        <Section id="sessions" eyebrow="04" title="Sessions">
          <BulletList
            items={[
              'If the creator cancels, you are refunded in full automatically and the slot is released.',
              'If you cancel at least 24 hours before the start time, you are refunded in full.',
              'If you cancel inside 24 hours, no automatic refund applies, but you can ask the creator directly — many will agree.',
              'If the creator is late or fails to show up, contact support within 48 hours and the session is refunded.',
              'If the session happened and you are unhappy with it, that is not a refundable situation.',
            ]}
          />
        </Section>

        <Section
          id="how-to-request"
          eyebrow="05"
          title="How to request a refund"
          description="Refunds are handled by the support team. There is no self-serve refund button, because most requests need a decision against the criteria above."
        >
          <NumberedList
            items={[
              <>
                Email <a className="font-medium text-foreground underline underline-offset-2" href="mailto:paypageapp@yahoo.com?subject=Refund%20request">paypageapp@yahoo.com</a> from the address
                used at checkout.
              </>,
              <>Include the order reference, the listing name, and a short description of what went wrong.</>,
              'Attach proof only if the issue is technical — a screenshot of the error or a failed download receipt is usually enough.',
              'We acknowledge within 2 business days and issue a decision within 7 days.',
              'If approved, the refund is submitted to the processor the same day and reaches the buyer in 5–10 business days.',
            ]}
          />
          <Callout tone="info" title="Creator responses">
            For cases where the buyer's and creator's accounts conflict, we may contact the creator.
            Creators are expected to reply within 3 business days.
          </Callout>
        </Section>

        <Section id="timelines" eyebrow="06" title="Timelines">
          <TermTable
            head={['Stage', 'Target']}
            rows={[
              ['Acknowledgement of the request', '2 business days'],
              ['Decision', '7 days'],
              ['Refund submitted to the processor', 'Same day as approval'],
              ['Funds visible to the buyer', '5–10 business days'],
              ['Refund window from purchase', '14 days'],
            ]}
          />
          <P>
            Refunds requested after the 14-day window are declined unless the product was never
            delivered or a technical fault was proven.
          </P>
        </Section>

        <Section
          id="chargebacks"
          eyebrow="07"
          title="Chargebacks and reversals"
          description="A chargeback is initiated by the buyer's bank, not by us. It bypasses this policy entirely."
        >
          <BulletList
            items={[
              'A chargeback requires no contact with PayPage and is decided by the issuer.',
              'The disputed amount is debited from your available balance while the dispute is open.',
              'Winning or losing a chargeback changes your dispute ratio, which can affect future settlement speed.',
              'Repeated losses may lead to withdrawal holds or account review under the Merchant Agreement.',
            ]}
          />
        </Section>

        <Section
          id="creator-impact"
          eyebrow="08"
          title="What a refund means for the creator"
        >
          <TermTable
            head={['Item', 'Effect']}
            rows={[
              ['Your earnings on that order', 'Reversed in full, including the platform fee'],
              ['Your balance', `Debited by the order amount (cash) or the net amount (wallet)`],
              ['Refund processing fee charged to you', 'None'],
              ['Your public refund rate', `Counted against you; visible to you in the dashboard`],
              ['Withdrawal availability', `Unaffected unless the balance cannot cover the reversal`],
            ]}
          />
          <Callout tone="note" title="If your balance cannot cover a reversal">
            The outstanding amount carries forward and is deducted from your next payout. If it is still
            outstanding after two payouts, we contact you before applying any further action, up to the
            minimum withdrawal of ₹{MIN_WITHDRAWAL}.
          </Callout>
        </Section>

        <Section id="exceptions" eyebrow="09" title="Exceptions">
          <BulletList
            items={[
              'Refunds required by law, by a consumer-protection order, or by the payment processor are always honoured regardless of this page.',
              'Where this policy is silent, we decide on fairness and apply the decision consistently across accounts of the same size and history.',
              'PayPage may refund a buyer outside this policy as a goodwill gesture; that does not set a precedent.',
            ]}
          />
        </Section>

        <Section id="appeals" eyebrow="10" title="Appeals">
          <NumberedList
            items={[
              'Reply to the decision email within 14 days with new evidence or a clarification.',
              'A second reviewer who was not involved in the original decision reassesses the appeal.',
              'The appeal outcome is final for that order.',
            ]}
          />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Pricing & Fees',
                description: 'How the fee is calculated on a refunded order.',
                to: '/pricing',
              },
              {
                title: 'Terms & Conditions',
                description: 'The agreement these policies sit inside.',
                to: '/terms',
              },
              {
                title: 'Contact us',
                description: 'Where to send a refund request.',
                to: '/contact',
              },
            ]}
          />
        </Section>
      </div>
    </LegalShell>
  )
}