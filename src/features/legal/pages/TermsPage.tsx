import {
  Banknote,
  FileWarning,
  Landmark,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { APP_NAME, MIN_WITHDRAWAL, PRODUCT_FILE_MAX_BYTES } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  KeyValueList,
  LegalShell,
  LinkCardGrid,
  NumberedList,
  P,
  Section,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'

const toc: TocItem[] = [
  { id: 'acceptance', label: 'Acceptance' },
  { id: 'eligibility', label: 'Eligibility and accounts' },
  { id: 'what-you-sell', label: 'What a creator sells' },
  { id: 'listings-and-conduct', label: 'Listings and conduct' },
  { id: 'buyer-terms', label: 'Buyer-facing terms' },
  { id: 'fees-and-settlement', label: 'Fees and settlement' },
  { id: 'payouts-holds-reserves', label: 'Payouts, holds and reserves' },
  { id: 'refunds-and-disputes', label: 'Refunds and disputes' },
  { id: 'taxes', label: 'Taxes' },
  { id: 'prohibited-conduct', label: 'Prohibited conduct' },
  { id: 'ip-and-dmca', label: 'Intellectual property' },
  { id: 'third-party-services', label: 'Third-party services' },
  { id: 'confidentiality', label: 'Confidentiality and publicity' },
  { id: 'suspension-and-termination', label: 'Suspension and termination' },
  { id: 'disclaimers', label: 'Disclaimers' },
  { id: 'liability', label: 'Limitation of liability' },
  { id: 'indemnity', label: 'Indemnity' },
  { id: 'governing-law', label: 'Governing law' },
  { id: 'changes', label: 'Changes to these terms' },
  { id: 'notices', label: 'Notices and contact' },
]

export function TermsPage() {
  return (
    <LegalShell
      eyebrow="Legal"
      title="Terms & Conditions"
      description={
        <>
          These terms are the agreement between you and {APP_NAME} for using the platform to buy or
          sell digital products and paid one-to-one sessions. They are written to be read. Where a
          clause is unconditional, it applies; where it is conditional, the condition is stated.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{
        title: 'Developer Documentation',
        description: 'APIs, webhooks and integrations',
        to: '/developers',
      }}
      next={{
        title: 'Privacy Policy',
        description: 'What data we collect and why',
        to: '/privacy',
      }}
    >
      <div className="space-y-12">
        <Section
          id="acceptance"
          eyebrow="01"
          title="Acceptance of these terms"
          description={`These Terms & Conditions govern your access to and use of ${APP_NAME}, a platform that lets creators list and sell digital products and paid sessions, and lets buyers purchase them.`}
        >
          <P>
            By creating an account, publishing a listing, or completing a purchase, you agree to these
            terms. If you do not agree, do not use the platform — we would rather have no account than
            a reluctant one.
          </P>
          <BulletList
            items={[
              <>
                Creators also agree to the <a className="font-medium text-foreground underline underline-offset-2" href="/merchant-agreement">Merchant Agreement</a>, which is the commercial contract between us. Where the Merchant Agreement is more specific about money, it prevails over these terms.
              </>,
              <>
                Buyers are bound by these terms at checkout. Buyers are not required to create an account, so a purchase is treated as acceptance by whoever made it.
              </>,
              <>
                Behaviour on the platform is also governed by the <a className="font-medium text-foreground underline underline-offset-2" href="/acceptable-use">Acceptable Use Policy</a>. Breaking that policy is a breach of these terms.
              </>,
              'Nothing in these terms excludes rights you cannot waive under Indian law.',
            ]}
          />
        </Section>

        <Section
          id="eligibility"
          eyebrow="02"
          title="Eligibility and accounts"
          description="One account per person or business. Accounts are not transferable, and you are responsible for everything that happens under yours."
        >
          <SubSection title="Who can hold an account">
            <BulletList
              items={[
                <>You must be at least <span className="font-medium text-foreground">18 years old</span> to sell on {APP_NAME}. There is no exception for minors selling on behalf of a parent.</>,
                'You must be legally able to enter a contract. If you sell as a business, you must be registered to do so in your jurisdiction.',
                'You must have an Indian bank account in your own name, or the name of the business you are selling as.',
                'Buyers may purchase without an account, but must be 18 or over where the product or session is age-restricted.',
              ]}
            />
          </SubSection>
          <SubSection title="Account security">
            <BulletList
              items={[
                'Keep your password and any sign-in method unique to you. Shared logins are treated as a security breach.',
                'Tell us immediately at paypageapp@yahoo.com if you believe your account has been accessed by someone else.',
                'Keep your email address current. Every notice we send under these terms goes to the email on the account.',
                'Verify your email and, where we ask for it, your phone number. Unverified accounts cannot receive payouts.',
              ]}
            />
          </SubSection>
          <SubSection title="What happens if you stop using the account">
            <P>
              Closing an account does not delete your transaction history. Records required for tax,
              accounting and dispute purposes are retained on the terms set out in the{' '}
              <a className="font-medium text-foreground underline underline-offset-2" href="/privacy">Privacy Policy</a>.
            </P>
          </SubSection>
        </Section>

        <Section
          id="what-you-sell"
          eyebrow="03"
          title="What a creator sells"
          description="You keep ownership of what you upload. You grant us the narrow licence we need to run a storefront and deliver what a buyer paid for."
        >
          <KeyValueList
            items={[
              {
                term: 'Ownership stays with you',
                description:
                  'Your product files, session content, name, images and copy remain your property. We claim no ownership of them.',
              },
              {
                term: 'Licence you grant us',
                description:
                  'A non-exclusive, worldwide, royalty-free licence to host, store, copy, display, transmit and deliver your content to buyers, solely to operate and support the transaction you made.',
              },
              {
                term: 'What that licence covers',
                description:
                  'Serving previews and thumbnails, generating download links, streaming paid session assets, showing receipts and order history, and backing up your storefront so it can be restored.',
              },
              {
                term: 'What it does not cover',
                description:
                  'It does not let us resell your content, license it to third parties, train models on it, or use your name and likeness in our own marketing without asking you first.',
              },
              {
                term: 'Delivery limits',
                description: `A single product file can be up to ${Math.round(PRODUCT_FILE_MAX_BYTES / (1024 * 1024))} MB. Storefront and thumbnail images are limited to 5 MB each.`,
              },
              {
                term: 'When the licence ends',
                description:
                  'It ends when you delete the listing, except that records of sales already made keep the licence for as long as buyers may still download or dispute the order.',
              },
            ]}
          />
          <Callout tone="note" title="You are the seller, not the publisher">
            {APP_NAME} provides the storefront, the checkout and the delivery. The responsibility for
            the product — its legality, its accuracy, whether it works, whether it matches the
            description — sits with you.
          </Callout>
        </Section>

        <Section
          id="listings-and-conduct"
          eyebrow="04"
          title="Listings, conduct and review"
          description="We publish what you upload, and we can take it down. That second half matters as much as the first."
        >
          <SubSection title="What we may remove">
            <P>
              We may unpublish, edit or restrict a listing without notice where we reasonably believe
              it breaks these terms, the Acceptable Use Policy, or Indian law. Where the situation is
              urgent — a legal demand, a chargeback pattern, a credible safety report — we act first
              and talk afterwards.
            </P>
            <BulletList
              items={[
                'A listing that infringes intellectual property, until the claim is resolved.',
                'A listing with materially inaccurate descriptions, fake screenshots or fabricated testimonials.',
                'A listing that has been reported by buyers and fails review.',
                'A listing whose price or content changes in a way that misleads buyers after publication.',
              ]}
            />
          </SubSection>
          <SubSection title="What a misleading listing means">
            <BulletList
              items={[
                'Describing a product as original when it is a rebrand, translation or compilation of someone else’s work.',
                'Showing preview images or sample content you do not have the right to use.',
                'Claiming guarantees, income figures or results you cannot substantiate.',
                'Using another person’s name, likeness or credentials to imply endorsement.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="Reviews are a safety net, not a service">
            We review new and reported listings by hand. We do not pre-clear every upload, so a
            listing that is live has been checked only to the extent we describe here.
          </Callout>
        </Section>

        <Section
          id="buyer-terms"
          eyebrow="05"
          title="Buyer-facing terms"
          description="A buyer accepts these terms the moment checkout completes. Sellers should not promise buyers anything that contradicts them."
        >
          <BulletList
            items={[
              'The buyer pays the listed price. No platform fee is added to a buyer’s total.',
              'Digital products are released as soon as payment is confirmed. A download that has been generated counts as delivery.',
              'Sessions are delivered at the agreed time. The buyer and the creator agree the slot directly.',
              'The buyer may not resell, redistribute or publicly share a purchased product, except where the creator has licensed it that way in the listing.',
              'We do not warrant that a digital product will meet the buyer’s specific purpose. That judgement belongs to the creator and the buyer.',
            ]}
          />
          <P>
            Creators must not collect buyer data outside {APP_NAME} for the purpose of completing a
            sale unless the buyer has separately agreed to it. Order references and delivery
            receipts stay on the platform.
          </P>
        </Section>

        <Section
          id="fees-and-settlement"
          eyebrow="06"
          title="Fees, payment processing and settlement"
          description={`Payments are processed by Razorpay. Fees are shown to you before you publish, and again in the earnings breakdown for every order.`}
        >
          <TermTable
            caption="What comes out of a sale"
            head={['Item', 'Who pays', 'When it applies']}
            rows={[
              ['Platform fee of 5%', 'Creator', 'Every completed order'],
              ['Razorpay processing fee by method', 'Creator by default', 'Every captured payment'],
              ['Refund of the full order amount', 'Platform reverses its own fee', 'When a refund is approved'],
              ['Withdrawal to bank or UPI', 'Free above the minimum', `From ₹${MIN_WITHDRAWAL}`],
            ]}
          />
          <SubSection title="How settlement works">
            <NumberedList
              items={[
                'A buyer completes checkout and Razorpay captures the payment.',
                <>The order appears in your dashboard as <span className="font-medium text-foreground">Paid</span>, net of the platform fee and processing fee.</>,
                <>Funds become withdrawable after the settlement period, which is <span className="font-medium text-foreground">3 business days</span> from capture.</>,
                <>You withdraw to a supported Indian bank account from a minimum of <span className="font-medium text-foreground">₹{MIN_WITHDRAWAL}</span>.</>,
              ]}
            />
          </SubSection>
          <Callout tone="info" title="Processing fees are Razorpay’s to set">
            The platform fee is ours and does not change without notice to you in writing. Processing
            fees are set by Razorpay and can change at any time. The current table is on the{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href="/pricing">pricing page</a>.
          </Callout>
        </Section>

        <Section
          id="payouts-holds-reserves"
          eyebrow="07"
          title="Payouts, holds and reserves"
          description="Money that has been earned is yours. Money that is mid-dispute is not yet, and that is the only reason we hold it."
        >
          <TermTable
            head={['Situation', 'What we do', 'Your remedy']}
            rows={[
              ['Open refund request', 'Debit the order amount from your balance', 'Respond within 3 business days'],
              ['Chargeback filed against an order', 'Hold the disputed amount', 'Submit evidence through support'],
              ['New account or first 10 orders', 'Standard 3-business-day settlement applies', 'No action needed'],
              ['Processor flags a payout', 'Pause that withdrawal pending review', 'Email to speed it up'],
              ['Repeated unresolved disputes', 'Reserve up to 10% of balance for 30 days', 'Contact your account reviewer'],
            ]}
          />
          <BulletList
            items={[
              'A hold applies to a specific amount for a specific period. It is not an open-ended freeze on your whole balance.',
              'We will always tell you which order caused a hold and what would clear it.',
              'If a hold is not cleared within 60 days, it is released automatically.',
            ]}
          />
        </Section>

        <Section
          id="refunds-and-disputes"
          eyebrow="08"
          title="Refunds and disputes"
          description="Because digital products and sessions are delivered instantly, sales are generally final. Refunds are handled against the criteria set out in the Refund Policy."
        >
          <P>
            Where a payment fails, is disputed, or is reversed by the payment provider, we may reverse
            the related earnings. Repeated reversals change your dispute ratio and can trigger a
            reserve or a review of the account.
          </P>
          <BulletList
            items={[
              'A refund returns the full order amount to the buyer. We reverse the platform fee on that order as well.',
              'We never refund to a different account, UPI ID or wallet than the one charged.',
              'A chargeback is decided by the buyer’s bank, not by us. We log the outcome against your account either way.',
              'Contact support if you believe a charge is incorrect. Refund decisions are made by a human reviewer against the published criteria.',
            ]}
          />
          <Callout tone="note" title="Read this alongside the Refund Policy">
            The Refund Policy lists exactly which situations are eligible and which are not. It is
            the operative document for refund decisions; this section only tells you how it interacts
            with your earnings.
          </Callout>
        </Section>

        <Section
          id="taxes"
          eyebrow="09"
          title="Taxes"
          description="You are the business. We are the plumbing. That split decides who files what."
        >
          <BulletList
            items={[
              'You are responsible for registering for and remitting tax on your own sales, including GST where it applies to you.',
              <>Prices you set are treated as inclusive of GST unless you state otherwise in the product description.</>,
              `${APP_NAME} may collect and report tax information where the law requires it, and will tell you before it does.`,
              'We may withhold tax at the rate the law requires if you have not provided tax details we need.',
              'Fees we charge to you are our revenue and we account for them ourselves. We do not add tax to the fee.',
            ]}
          />
        </Section>

        <Section
          id="prohibited-conduct"
          eyebrow="10"
          title="Prohibited conduct"
          description={`You may not use ${APP_NAME} to sell illegal content, infringe intellectual property, mislead buyers, or attempt to defraud the platform or its payment systems. The full list is in the Acceptable Use Policy.`}
        >
          <P>
            The single most common breach we see is taking payment off-platform for goods or services
            first discovered on {APP_NAME}. That is not a grey area: it removes the buyer protections,
            the fee and the dispute process, and it is grounds for immediate suspension.
          </P>
          <BulletList
            items={[
              'Diverting a buyer to another payment method after they have found your listing here.',
              'Creating a second account to work around a limit, a suspension or a review.',
              'Using the platform to launder money, or to receive payments on behalf of a third party.',
              'Attacking, overloading or probing the platform — including scraping and credential stuffing.',
            ]}
          />
        </Section>

        <Section
          id="ip-and-dmca"
          eyebrow="11"
          title="Intellectual property and takedown"
          description="You are responsible for what you upload. If someone owns it, they can ask us to take it down, and we will usually act quickly."
        >
          <SubSection title="A takedown notice must include">
            <BulletList
              items={[
                'The URL of the listing or storefront in question.',
                'Identification of the work claimed, with enough detail for us to find it.',
                'Your name, contact details and a statement that you have authority to act.',
                'A statement made under penalty of perjury that the use is not authorised by the owner or the law.',
              ]}
            />
          </SubSection>
          <SubSection title="What we do with a valid notice">
            <BulletList
              items={[
                'We remove or restrict the listing and notify the creator, usually the same business day.',
                'We forward the notice to the creator so they can respond.',
                'Where the creator disputes it, we will consider counter-notice and restore the listing if the dispute is made out.',
                'Repeat infringement by the same creator leads to termination of the account, not just removal of the listing.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="Know your licensing before you upload">
            Templates, fonts, music, stock footage, course material from another platform and
            AI-generated output all have licence terms. If you cannot point to a licence, do not sell it
            here.
          </Callout>
        </Section>

        <Section
          id="third-party-services"
          eyebrow="12"
          title="Third-party services"
          description="Payments run through Razorpay. Session delivery may run through a calling or messaging tool you choose. We do not control those services."
        >
          <BulletList
            items={[
              'Razorpay sets its own terms for payment. Its acceptance of a payment, or its decision on a chargeback, is its own and we cannot overturn it.',
              'If you use a third-party tool to run a session, its terms apply to that tool, including its own data handling.',
              'We are not responsible for the availability, security or conduct of any third-party service you link to from a listing.',
              'We may change processors. If we do, we will tell you before the change affects your payouts.',
            ]}
          />
        </Section>

        <Section
          id="confidentiality"
          eyebrow="13"
          title="Confidentiality and publicity"
          description="What you tell us in confidence, we keep. What you want us to shout about, we will ask about first."
        >
          <BulletList
            items={[
              'Non-public information you share with us — pricing negotiations, launch plans, unreleased products — is treated as confidential and is not published.',
              'We do not publish your name, storefront or revenue without asking. If you ask us to, that consent covers reasonable use in our own materials.',
              'You may withdraw consent for publicity at any time by writing to paypageapp@yahoo.com. We will stop using new material within 30 days.',
              'These obligations do not apply to information that is already public, that we are required to disclose by law, or that we must share to prevent fraud.',
            ]}
          />
        </Section>

        <Section
          id="suspension-and-termination"
          eyebrow="14"
          title="Suspension and termination"
          description="We act on serious breaches. For minor ones, we ask you to fix it first."
        >
          <TermTable
            head={['Action', 'When we use it', 'What happens to your balance']}
            rows={[
              ['Warning', 'First breach of a minor rule', 'Unaffected'],
              ['Listing removal', 'A single listing breaks the rules', 'Unaffected unless the listing was fraudulent'],
              ['Feature limitation', 'Pattern of buyer complaints or slow responses', 'Withdrawals continue'],
              ['Suspension', 'Repeated or serious breach, or a valid legal demand', 'Frozen until resolved'],
              ['Termination', 'Fraud, counterfeit goods, severe or repeated infringement', 'Undisputed balance paid out after review'],
            ]}
          />
          <P>
            You may close your account at any time from your settings. We aim to respond to an
            appeal within 5 business days, and we do not charge a fee for closing an account.
          </P>
        </Section>

        <Section
          id="disclaimers"
          eyebrow="15"
          title="Disclaimers"
          description={`${APP_NAME} is provided on an "as is" and "as available" basis. We work hard to keep it running, but we do not promise it will never be down.`}
        >
          <BulletList
            items={[
              'We disclaim all warranties, express or implied, including merchantability, fitness for a particular purpose and non-infringement.',
              'We do not warrant that the platform will be uninterrupted, error-free, or available at any particular time.',
              'We do not warrant the quality, accuracy or fitness of anything a creator sells. That warranty, if any, is between the creator and the buyer.',
              'We do not endorse any creator, listing or product by hosting it.',
              'Nothing in these terms excludes a warranty or liability that cannot be excluded under Indian law.',
            ]}
          />
          <P>
            Service credits for downtime are discretionary and are not a contractual entitlement. If
            we offer one, it is applied to your balance and cannot be withdrawn as cash.
          </P>
        </Section>

        <Section
          id="liability"
          eyebrow="16"
          title="Limitation of liability"
          description="We set one hard ceiling: what we earned from you in the three months before the claim. Nothing more."
        >
          <TermTable
            caption="The liability cap"
            head={['Position', 'Rule']}
            rows={[
              ['Total liability cap', 'Fees we earned from your account in the 3 months before the event giving rise to the claim'],
              ['Per-event cap', 'The same amount, applied once per event rather than per claim'],
              ['Indirect loss', 'Excluded — lost profit, lost opportunity, loss of data, loss of goodwill, business interruption'],
              ['Consequential loss', 'Excluded, including the cost of sourcing the product elsewhere'],
              ['Buyers', 'Capped at the amount the buyer paid for the order in question'],
              ['Nothing limits', 'Death or personal injury caused by negligence, fraud, or anything else that cannot lawfully be limited'],
            ]}
          />
          <P>
            These limitations apply even if we were told the possibility of loss existed, and even if
            the loss was foreseeable. They apply to our officers, employees, agents and processors
            as much as to us.
          </P>
        </Section>

        <Section
          id="indemnity"
          eyebrow="17"
          title="Indemnity"
          description="If your listing gets us into trouble with a third party, you cover us — and we will tell you what happened."
        >
          <P>
            You agree to indemnify {APP_NAME}, its officers and employees against claims, losses,
            damages and reasonable costs arising from your content, your breach of these terms, your
            breach of law, or your misuse of the payment system.
          </P>
          <BulletList
            items={[
              'This covers the cost of responding to a claim, including legal advice we reasonably need.',
              'We will notify you promptly of any claim that touches you and give you a reasonable opportunity to respond.',
              'You may not settle or admit a claim on our behalf without our written consent.',
            ]}
          />
        </Section>

        <Section
          id="governing-law"
          eyebrow="18"
          title="Governing law and jurisdiction"
          description="These terms are governed by the laws of India, and the courts at the company’s registered place of business have exclusive jurisdiction."
        >
          <BulletList
            items={[
              'These terms are governed by the laws of India, without regard to conflict-of-law rules.',
              <>Subject to the dispute process in the <a className="font-medium text-foreground underline underline-offset-2" href="/merchant-agreement">Merchant Agreement</a>, disputes between a creator and {APP_NAME} are subject to the exclusive jurisdiction of the courts at our registered place of business in India.</>,
              'Claims by a buyer against a creator about the content or quality of a product are a matter between the buyer and the creator. We will provide the records needed to resolve such a claim.',
              'Nothing prevents either party from seeking urgent interim relief from a court of competent jurisdiction.',
            ]}
          />
          <Callout tone="note" title="Where notices are served">
            We do not publish a street address for service of process. Notices to us are valid when
            sent to paypageapp@yahoo.com in the manner set out in section 20.
          </Callout>
        </Section>

        <Section
          id="changes"
          eyebrow="19"
          title="Changes to these terms"
          description="We can update these terms. We will tell you when a change actually matters to you."
        >
          <Callout tone="warning" title="How we notify a material change">
            A material change is anything that affects your money, your liability, your content rights
            or your ability to sell. We give at least 30 days notice by email to the address on your
            account and by an in-app notice, and we publish the revised text with a new last-updated
            date. Continuing to use {APP_NAME} after that notice means you accept the change.
          </Callout>
          <BulletList
            items={[
              'Clarifications and typographical corrections take effect when published.',
              'Changes that are clearly favourable to you — a lower fee, a wider right — apply from publication without a notice period.',
              'If you do not accept a material change, you may close your account and withdraw your undisputed balance before it takes effect.',
              'Every version is archived. Ask us for the copy that applied on the date of a specific order.',
            ]}
          />
        </Section>

        <Section
          id="notices"
          eyebrow="20"
          title="Contact and how to file notices"
          description="One email address reaches a human. Use it, and include the order or listing reference so we do not have to guess."
        >
          <TermTable
            caption="Notice mechanics"
            head={['Type of notice', 'Where it goes', 'Effective when']}
            rows={[
              [
                'General queries, refunds, appeals',
                'paypageapp@yahoo.com',
                'On receipt',
              ],
              [
                'Legal notice, takedown or subpoena',
                'paypageapp@yahoo.com with “Legal notice” in the subject line',
                'On receipt by a company representative',
              ],
              [
                'Email notices to you',
                'The email address on your account',
                '12 hours after sending',
              ],
              [
                'In-app notices',
                'Your dashboard notification list',
                'Immediately',
              ],
              [
                'Change to these terms',
                'Email plus in-app notice, 30 days ahead',
                'On the date stated in the notice',
              ],
            ]}
          />
          <NumberedList
            items={[
              <>Email <a className="font-medium text-foreground underline underline-offset-2" href="mailto:paypageapp@yahoo.com?subject=PayPage%20legal%20notice">paypageapp@yahoo.com</a> from the address registered on your account so we can verify who you are.</>,
              'Include your account email, the order reference or listing URL, and the specific clause or right you are relying on.',
              'We acknowledge within 2 business days and aim to resolve within 10.',
              'You can also use the contact form, but email is faster for anything with a legal deadline attached.',
            ]}
          />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Merchant Agreement',
                description: 'The commercial contract behind your seller account.',
                to: '/merchant-agreement',
                icon: Landmark,
              },
              {
                title: 'Refund Policy',
                description: 'When money comes back, and who it comes back to.',
                to: '/refund',
                icon: Banknote,
              },
              {
                title: 'Acceptable Use Policy',
                description: 'What cannot be sold here, with consequences attached.',
                to: '/acceptable-use',
                icon: FileWarning,
              },
              {
                title: 'Security & Compliance',
                description: 'How the platform is protected and reviewed.',
                to: '/security',
                icon: ShieldCheck,
              },
              {
                title: 'Pricing & Fees',
                description: 'The complete fee table these terms refer to.',
                to: '/pricing',
                icon: Scale,
              },
              {
                title: 'Contact Us',
                description: 'Reach a person, or file a formal notice.',
                to: '/contact',
                icon: Users,
              },
            ]}
          />
        </Section>
      </div>
    </LegalShell>
  )
}