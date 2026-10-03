import {
  Banknote,
  FileSearch,
  Landmark,
  Scale,
  ScrollText,
  ShieldCheck,
} from 'lucide-react'
import { APP_NAME, MIN_WITHDRAWAL } from '../../../lib/constants'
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
  { id: 'parties', label: 'Parties and scope' },
  { id: 'definitions', label: 'Definitions' },
  { id: 'appointment', label: 'Appointment and licence' },
  { id: 'eligibility', label: 'Accounts and eligibility' },
  { id: 'onboarding', label: 'Onboarding obligations' },
  { id: 'listing-warranties', label: 'Listings and IP warranties' },
  { id: 'orders', label: 'Orders and acceptance' },
  { id: 'fees', label: 'Fees' },
  { id: 'settlement', label: 'Settlement and withdrawals' },
  { id: 'reserves', label: 'Refunds, chargebacks and reserves' },
  { id: 'taxes', label: 'Taxes and withholding' },
  { id: 'warranties', label: 'Representations and warranties' },
  { id: 'indemnities', label: 'Indemnities' },
  { id: 'term', label: 'Term and termination' },
  { id: 'post-termination', label: 'Post-termination obligations' },
  { id: 'liability', label: 'Limitation of liability' },
  { id: 'disputes', label: 'Dispute resolution' },
  { id: 'notices', label: 'Notices' },
  { id: 'assignment', label: 'Assignment and subcontracting' },
  { id: 'governing-law', label: 'Governing law' },
  { id: 'general', label: 'General' },
]

export function MerchantAgreementPage() {
  return (
    <LegalShell
      eyebrow="Legal"
      title="Merchant Agreement"
      description={
        <>
          This is the contract between {APP_NAME} and you as a creator. It sets out what you
          appoint us to do, what you promise in return, what we charge, and when money moves. It
          sits alongside the Terms & Conditions; where this document is more specific, it prevails.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{
        title: 'Acceptable Use Policy',
        description: 'What cannot be sold here',
        to: '/acceptable-use',
      }}
      next={{
        title: 'Trust & Safety',
        description: 'How we vet creators and handle reports',
        to: '/trust-safety',
      }}
    >
      <div className="space-y-12">
        <Section
          id="parties"
          eyebrow="01"
          title="Parties and scope"
          description="A short clause, because everything after it depends on it."
        >
          <P>
            This Merchant Agreement is made between {APP_NAME}, operated from India
            (“PayPage”, “we”), and the individual or business who creates a creator account and
            publishes a listing (“you”, the “Creator”). We and you are each a “Party”.
          </P>
          <BulletList
            items={[
              'This Agreement takes effect the moment you publish your first listing, and continues until terminated under clause 14.',
              'It applies to every listing you publish, every order a buyer places with you, and every payout we make to you.',
              'It incorporates the Terms & Conditions and the Acceptable Use Policy. If a clause here contradicts a policy, this document governs the commercial relationship; the policy governs permitted conduct.',
              'Creators who are not merchants in a legal sense are not excluded — this Agreement is written to apply equally to an individual creator and to a registered business, with the differences set out in clauses 4 and 11.',
            ]}
          />
          <Callout tone="info" title="Read this as a whole">
            The fee table in clause 8, the settlement rules in clause 9 and the liability cap in clause
            16 are the three clauses most likely to affect you. The rest mostly defines what everyone
            already assumes.
          </Callout>
        </Section>

        <Section
          id="definitions"
          eyebrow="02"
          title="Definitions"
          description="These words have the meanings below wherever they appear in this document."
        >
          <KeyValueList
            items={[
              {
                term: 'Creator',
                description: 'The individual or business holding a seller account and publishing listings.',
              },
              {
                term: 'Buyer',
                description: 'The person who purchases a Product or Session through a Storefront. A Buyer does not need an account.',
              },
              {
                term: 'Product',
                description:
                  'A digital file or bundle of files a Creator publishes for sale, together with its listing text, thumbnail and price.',
              },
              {
                term: 'Session',
                description:
                  'A booked one-to-one appointment with a Creator at an agreed time, duration and price, delivered by means the two parties agree.',
              },
              {
                term: 'Order',
                description: 'A single completed purchase of one Product or one Session, identified by an order reference.',
              },
              {
                term: 'Gross Amount',
                description:
                  'The full amount the Buyer pays for an Order, including any amount above a pay-what-you-want minimum, before any deduction.',
              },
              {
                term: 'Platform Fee',
                description: 'PayPage’s fee on the Gross Amount, currently 5%, set out in clause 8.',
              },
              {
                term: 'Processing Fee',
                description:
                  'The amount charged by Razorpay to capture and settle the payment, varying by payment method and set out in clause 8.',
              },
              {
                term: 'Net Amount',
                description:
                  'Gross Amount less the Platform Fee, less the Processing Fee where the Creator has elected to bear it, less any applicable deduction.',
              },
              {
                term: 'Settlement Period',
                description:
                  'The 3 business days from capture during which an Order remains pending before its Net Amount becomes withdrawable.',
              },
              {
                term: 'Available Balance',
                description:
                  'The Net Amount of settled Orders, less reversals, refunds, chargebacks and other deductions, which is the amount you may withdraw.',
              },
              {
                term: 'Storefront',
                description:
                  'The public page at your PayPage link, including your profile, bio, images, listings and social links.',
              },
              {
                term: 'Payout',
                description: 'A transfer from your Available Balance to your nominated Indian bank account.',
              },
            ]}
          />
        </Section>

        <Section
          id="appointment"
          eyebrow="03"
          title="Appointment and licence"
          description="You appoint us to run the transaction. We appoint nothing, and we do not buy from you."
        >
          <SubSection title="The appointment">
            <P>
              You appoint PayPage, non-exclusively and revocably, to host your Storefront, present your
              listings to Buyers, process Orders on your behalf, collect the Gross Amount, deduct the
              fees in clause 8, and remit the Net Amount to you under clause 9.
            </P>
          </SubSection>
          <SubSection title="The licence you grant">
            <BulletList
              items={[
                'A non-exclusive, worldwide, revocable, royalty-free licence to host, store, reproduce, display and transmit your Product files, session assets, listing text and images to Buyers who have paid.',
                'The licence is limited to operating and supporting a transaction. It does not permit resale, sublicensing, or use of your content for any purpose outside delivering what a Buyer has paid for.',
                'The licence survives deletion of a listing for as long as a Buyer may still download the Product or dispute the Order.',
                'You warrant that you own or hold a licence sufficient to grant this licence.',
              ]}
            />
          </SubSection>
          <SubSection title="What we do not acquire">
            <BulletList
              items={[
                'No ownership of your content, brand name or likeness.',
                'No right to sell your products ourselves.',
                'No right to bundle your content into a subscription or bundle that we offer.',
                'No claim on your Gross Amount beyond the fees in clause 8 and any deduction permitted under this Agreement.',
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="eligibility"
          eyebrow="04"
          title="Accounts and eligibility"
          description="We verify before you sell. That is a condition of the appointment, not a favour."
        >
          <TermTable
            caption="Eligibility requirements"
            head={['Requirement', 'Detail']}
            rows={[
              ['Age', '18 years or older. No account for under-18s, and no account operated on an under-18’s behalf.'],
              [
                'Know Your Customer',
                'Pan card, a government photo identity document, and a selfie or liveness match. We collect the minimum needed to satisfy the processor and Indian law, and nothing more.',
              ],
              [
                'Bank account',
                'An Indian bank account in your own name, or in the name of the business you are trading as, with IFSC or UPI details you can verify.',
              ],
              [
                'Entity type',
                'Sole proprietor or individual only at present. Companies, partnerships, LLPs and trusts can sell, but must tell us and supply entity documents before verification will complete.',
              ],
              [
                'Mobile number',
                'A number you control, used for verification and payout alerts only. It is not published on your Storefront.',
              ],
              [
                'Tax details',
                'Where we request them, your GSTIN if registered, or a declaration that you are not registered.',
              ],
              [
                'Prohibited categories',
                'You may not sell anything listed as prohibited in the Acceptable Use Policy, including regulated and age-restricted goods.',
              ],
            ]}
          />
          <Callout tone="note" title="Verification is not a certification">
            Completing KYC allows us to pay you. It is not a statement by PayPage that your business,
            your qualifications or your products have been approved by any authority.
          </Callout>
          <BulletList
            items={[
              'You must keep your verification information current and tell us within 30 days if any of it changes — a name change, a new bank account, a change of entity.',
              'Payouts are suspended if verification lapses. They restart once verification completes, for new sales; a hold applies to amounts earned during the lapse.',
              'You may only have one account. Operating a second account is a breach of the Terms & Conditions.',
            ]}
          />
        </Section>

        <Section
          id="onboarding"
          eyebrow="05"
          title="Onboarding obligations and profile accuracy"
          description="Your Storefront is a representation you make to buyers. It has to be true."
        >
          <NumberedList
            items={[
              <>Choose an accurate display name and username. Usernames that impersonate PayPage, another creator, or a brand are reserved and will be rejected.</>,
              'Write a bio and tagline that describe what you actually sell. Do not claim credentials, results or clients you cannot evidence.',
              'Use images you own or have licensed. Profile avatars are limited to 5 MB; storefront and listing images are limited to 5 MB each.',
              'Publish listings with an accurate title, description and price. A description that materially misrepresents the Product is a breach of the warranty in clause 12.',
              'Keep your contact and payout details current, and respond to a Buyer message within 3 business days where one is left for you.',
            ]}
          />
          <SubSection title="Storefront review">
            <P>
              Before your Storefront is published we review it by hand. After that, any listing you
              publish may be reviewed — at onboarding, on a buyer report, on a pattern of complaints,
              or at random. You will not be told which trigger applied, but you will always be told
              what we changed and why.
            </P>
          </SubSection>
        </Section>

        <Section
          id="listing-warranties"
          eyebrow="06"
          title="Listings and intellectual property warranties"
          description="You warrant every listing. This is the clause buyers rely on when they complain."
        >
          <SubSection title="You warrant, for each listing, that">
            <BulletList
              items={[
                'You own the Product or hold a licence that permits you to sell it, and that the licence survives resale.',
                'The Product is original to you or properly licensed, and is not copied from a course, book, preset, template or dataset you did not create.',
                'Publishing it does not infringe any patent, trademark, copyright, design right or moral right.',
                'The description is accurate. Screenshots, previews and sample content shown are yours to show.',
                'The Product is free of malware, and its file type is one we permit.',
                'Selling it does not breach any law applicable in India, including advertising standards and consumer protection law.',
                'The price is a genuine price for the Product, and not a route to a higher figure agreed elsewhere.',
              ]}
            />
          </SubSection>
          <SubSection title="How we act on a warranty failure">
            <BulletList
              items={[
                'We remove the listing immediately and notify you with the reason.',
                'We may suspend the Account while we assess.',
                'A valid intellectual property claim from a third party is handled under the takedown process in the Terms & Conditions, and PayPage will comply with a properly evidenced notice.',
                'Two substantiated failures across separate listings are treated as a pattern and lead to termination under clause 14.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="Translation and compilation is not authorship">
            Summarising, excerpting, translating or reformatting someone else’s material does not make
            it yours to sell. If your listing depends on somebody else’s work, get a licence in writing
            first.
          </Callout>
        </Section>

        <Section
          id="orders"
          eyebrow="07"
          title="Orders, checkout and Buyer acceptance"
          description="What happens between the Buyer clicking pay and you being told about it."
        >
          <SubSection title="The sequence">
            <NumberedList
              items={[
                'The Buyer completes checkout through Razorpay. Details you set — title, description, price, and for a Session the slot and duration — are shown before payment.',
                'Payment is captured and Razorpay confirms to us.',
                'The Order appears in your dashboard as pending during the Settlement Period, then as settled.',
                <>For a Product, the download link is generated for the Buyer. A generated link counts as delivery. For a Session, the booking is confirmed and both parties receive the time and the joining instructions.</>,
                'If payment fails or is abandoned, no Order is created and nothing is owed to you.',
              ]}
            />
          </SubSection>
          <SubSection title="What the Buyer accepts at checkout">
            <BulletList
              items={[
                'The Terms & Conditions and the Refund Policy.',
                'That digital Products are delivered immediately and are generally final on download.',
                'That sessions are delivered at the agreed time, and that you set your own cancellation window as part of the listing.',
                'That PayPage is the platform of record for the transaction and the point of contact for a dispute.',
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="fees"
          eyebrow="08"
          title="Fees"
          description="One fee for us, one set by Razorpay for them, and tax that is yours to account for."
        >
          <TermTable
            caption="Fees on an order"
            head={['Item', 'Rate', 'Who bears it', 'Notes']}
            rows={[
              ['Platform Fee', '5% of the Gross Amount', 'Creator', 'Charged on the full amount, including any pay-what-you-want amount above your minimum'],
              ['Razorpay processing — UPI', '0%', 'Not applicable', 'No processing cost on UPI'],
              ['Razorpay processing — debit or credit card', '2%', 'Creator by default', 'You may elect to pass this to the Buyer instead'],
              ['Razorpay processing — net banking', '2%', 'Creator by default', 'You may elect to pass this to the Buyer instead'],
              ['Razorpay processing — wallet', '1.5%', 'Creator by default', 'You may elect to pass this to the Buyer instead'],
              ['GST on fees', 'As applicable', 'PayPage', 'PayPage charges fees inclusive of GST'],
              ['GST on your sale', 'As applicable', 'Creator', 'You are responsible for charging and remitting it correctly'],
              ['Payout to bank or UPI', 'Nil', 'PayPage', `Free above ₹${MIN_WITHDRAWAL}`],
              ['Refund', 'Nil', 'PayPage', 'We reverse our Platform Fee on a refunded Order'],
            ]}
          />
          <SubSection title="Your elections">
            <BulletList
              items={[
                'You may choose whether the Processing Fee is deducted from your earnings or added to the Buyer’s total at checkout. The default is deduction from earnings.',
                'Your election applies to new Orders only. An Order already captured keeps the election in force when the Buyer checked out.',
                'Elections are changed from your payout settings and take effect immediately; we do not charge for changing them.',
              ]}
            />
          </SubSection>
          <SubSection title="Worked example">
            <P>
              On a ₹1,000 Product paid by card with the Processing Fee borne by the Creator, the Buyer
              pays ₹1,000. PayPage deducts ₹50 Platform Fee and ₹20 Processing Fee, leaving ₹930 in
              your Available Balance after the Settlement Period.
            </P>
          </SubSection>
          <Callout tone="note" title="Fee changes">
            We give at least 30 days notice by email before changing the Platform Fee, and it applies
            only to Orders placed after it takes effect. Processing Fees are set by Razorpay and can
            change without notice from us; the current table is on the{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href="/pricing">pricing page</a>.
          </Callout>
        </Section>

        <Section
          id="settlement"
          eyebrow="09"
          title="Settlement, Available Balance and withdrawals"
          description="Three business days from capture, then the money is yours to withdraw."
        >
          <SubSection title="The settlement cycle">
            <BulletList
              items={[
                <>Capture is day zero. The Net Amount sits in a pending state for the <span className="font-medium text-foreground">Settlement Period</span>, which is <span className="font-medium text-foreground">3 business days</span>.</>,
                'On the next business day after the Settlement Period, the Net Amount moves to your Available Balance.',
                'From your Available Balance you may withdraw any time, subject to the minimum and any active hold.',
                'Your dashboard shows every Order, fee, reversal and Payout in a ledger you can export.',
              ]}
            />
          </SubSection>
          <SubSection title="Withdrawals">
            <TermTable
              head={['Item', 'Detail']}
              rows={[
                ['Minimum withdrawal', `₹${MIN_WITHDRAWAL}`],
                ['Destinations', 'Indian bank account by IMPS or NEFT, or a UPI ID'],
                ['Arrival time', '1–2 business days for a bank transfer, same business day for UPI'],
                ['Fee', 'Nil'],
                ['Cut-off', 'Withdrawals requested before 4:00 PM IST on a business day are initiated the same day'],
                ['Recurring payouts', 'Optional, on a schedule you set'],
              ]}
            />
          </SubSection>
          <Callout tone="info" title="Withdrawals are checked">
            Every withdrawal is reconciled against your completed sales before release. For an
            established account this is automatic; a manual review happens only where the processor has
            flagged the payment.
          </Callout>
        </Section>

        <Section
          id="reserves"
          eyebrow="10"
          title="Refunds, chargebacks and reserves"
          description="Money in dispute is held, not taken. The rules below set out how much and for how long."
        >
          <TermTable
            caption="Deductions and reserves"
            head={['Situation', 'Amount deducted or held', 'Duration', 'Released when']}
            rows={[
              ['Approved refund', 'The Gross Amount, and the Platform Fee with it', 'Immediate', 'Nothing — it is returned to the Buyer'],
              ['Chargeback lost', 'The Gross Amount', 'Immediate', 'Nothing'],
              ['Chargeback pending', 'The Gross Amount', 'Until the issuer decides, normally 60–120 days', 'The dispute closes in your favour'],
              ['Open refund request', 'The Gross Amount', 'Until decided or 14 days pass', 'The request is declined or closed'],
              ['Dispute-rate review', 'Up to 10% of your Available Balance', 'Up to 30 days', 'Automatically, or earlier on request'],
              ['Account under investigation', 'Up to 100% of Available Balance', 'Up to 60 days', 'The investigation closes'],
              ['Undisputed balance on termination', 'None', '—', 'Paid out under clause 15'],
            ]}
          />
          <BulletList
            items={[
              'A reserve is always tied to a specific reason, amount and end date. It is not an indefinite freeze.',
              'We tell you which Order caused a hold and what would clear it.',
              'Amounts owed to PayPage and carried forward are deducted from your next Payout. If still outstanding after two Payouts, we contact you before taking further action.',
              'A refund or chargeback is not a breach by you unless it was obtained fraudulently. We do not treat buyers reversing a charge as a policy violation on your part.',
            ]}
          />
        </Section>

        <Section
          id="taxes"
          eyebrow="11"
          title="Taxes and withholding"
          description="You are responsible for your own tax. We will withhold only when the law says we must."
        >
          <SubSection title="Your obligations">
            <BulletList
              items={[
                <>Prices you set are treated as <span className="font-medium text-foreground">inclusive of GST</span> unless your listing states otherwise.</>,
                'You must register for GST if your turnover or the nature of your sales requires it, and remit tax on your own sales.',
                'You must issue a valid invoice or receipt to a Buyer on request. We provide a downloadable order receipt as a starting point, not as a tax document on your behalf.',
                'You must keep records supporting your sales and tax position for the statutory period.',
              ]}
            />
          </SubSection>
          <SubSection title="Ours">
            <BulletList
              items={[
                'We account for GST on our own fees and provide a GST invoice to you on request.',
                'Where the law requires us to withhold tax from a Payout, we will withhold at the statutory rate, credit it, and tell you before it first applies.',
                'Where tax documentation we hold is insufficient, we may pause Payouts rather than pay the wrong amount. We will tell you exactly what is missing.',
                'We do not provide tax advice. Speak to your own accountant about how your sales should be treated.',
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="warranties"
          eyebrow="12"
          title="Representations and warranties"
          description="You make these to us. Each one is relied on when we pay you."
        >
          <SubSection title="You represent and warrant that">
            <BulletList
              items={[
                'You are at least 18 and legally able to enter this Agreement.',
                'The information you supplied for KYC and payout is true, complete and belongs to you.',
                'The nominated bank account is yours, or belongs to the business you are trading as, and you are authorised to direct funds to it.',
                'You are not acting for, and on behalf of, an undisclosed third party.',
                'Each listing complies with clause 6 and with the Acceptable Use Policy.',
                'You will not use PayPage to receive money for anything unlawful, and you will comply with all Indian law applicable to your sales.',
                'You will not attempt to charge back an Order in order to avoid a refund obligation you owe.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="If a warranty is false">
            A false warranty is a breach of this Agreement. We may suspend immediately, terminate under
            clause 14, and reverse amounts that we can show were obtained on the basis of it. Where
            fraud is involved, we will preserve records and may report it.
          </Callout>
        </Section>

        <Section
          id="indemnities"
          eyebrow="13"
          title="Indemnities"
          description="Who pays when a third party sues."
        >
          <P>
            You indemnify PayPage, its founders, officers and employees against any claim, loss,
            damage, penalty, fine and reasonable legal cost arising out of or connected with your
            Account, your listings, your Product content, your breach of this Agreement or of law, your
            misuse of the payment system, or any misrepresentation you make to a Buyer.
          </P>
          <BulletList
            items={[
              'This covers responding to a claim, including legal advice we reasonably need to obtain.',
              'PayPage may control the defence of a claim that touches the platform as a whole. You may not settle or admit a claim on our behalf without our written consent.',
              'We will notify you promptly of any claim that touches you and give you a reasonable opportunity to participate.',
              'Where the claim arises from our own act or omission, this indemnity does not apply, and we will handle it ourselves.',
            ]}
          />
        </Section>

        <Section
          id="term"
          eyebrow="14"
          title="Term and termination"
          description="Either side can end it. Some reasons end it immediately."
        >
          <TermTable
            head={['Event', 'Effect', 'Notice']}
            rows={[
              ['Either Party terminates for convenience', 'Agreement ends 30 days after written notice; existing Orders continue to settle', '30 days'],
              ['You close your account from settings', 'Agreement ends immediately; existing Orders continue to settle', 'None required'],
              ['PayPage terminates for convenience', 'Agreement ends on 60 days notice, except where an investigation is open', '60 days'],
              ['Breach not capable of remedy', 'Termination', 'None — immediate'],
              [
                'Breach capable of remedy',
                'Termination if not remedied',
                '14 days to remedy',
              ],
              ['Insolvency, winding up or your death', 'Termination', 'Immediate'],
              ['Repeated or material breach, fraud, or the Acceptable Use Policy enforcement ladder reaching termination', 'Termination and Account closure', 'None'],
            ]}
          />
          <P>
            Termination does not affect an Order already placed by a Buyer before termination. You
            remain responsible for delivering those Orders and for responding to the Buyer under them.
          </P>
        </Section>

        <Section
          id="post-termination"
          eyebrow="15"
          title="Post-termination obligations"
          description="What still applies after the Agreement ends."
        >
          <SubSection title="Money">
            <BulletList
              items={[
                'We pay out the undisputed portion of your Available Balance. Any amount under an open refund, chargeback or investigation is withheld until that matter closes.',
                'Where the Account was terminated for fraud, a data breach or counterfeit goods, the balance is held for 60 days pending investigation before release or forfeiture.',
                'We do not pay out amounts you owe to PayPage that are still outstanding after that period.',
              ]}
            />
          </SubSection>
          <SubSection title="Clauses that survive">
            <BulletList
              items={[
                'Definitions (clause 2).',
                'The licence in clause 3, for as long as a Buyer may download or dispute.',
                'Listing and IP warranties (clause 6) and representations (clause 12), for claims arising from Orders placed before termination.',
                'Fees, settlement and reserves (clauses 8, 9 and 10) for any Order placed before termination.',
                'Taxes (clause 11), for the statutory period.',
                'Indemnities (clause 13).',
                'Limitation of liability (clause 16).',
                'Dispute resolution (clause 17), governing law (clause 20), and general (clause 21).',
              ]}
            />
          </SubSection>
          <P>
            We may delete your Product files and Storefront 30 days after termination. Records required
            for tax, audit and dispute purposes are retained on the terms in the{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href="/privacy">Privacy Policy</a>.
          </P>
        </Section>

        <Section
          id="liability"
          eyebrow="16"
          title="Limitation of liability and cap"
          description="The cap is total fees earned from your account in the three months before the claim."
        >
          <TermTable
            caption="Liability position"
            head={['Position', 'Rule']}
            rows={[
              ['Aggregate cap', 'The total fees PayPage earned from your Account in the 3 months preceding the event giving rise to the claim'],
              ['Per-event cap', 'The same figure applied once per event, not once per Order in that event'],
              ['Excluded loss', 'Indirect and consequential loss, including lost profit, lost opportunity, loss of data, loss of goodwill, business interruption, and the cost of replacing your Product elsewhere'],
              ['Excluded claims', 'Any claim arising from your own breach of clause 6 or clause 12, or from your unauthorised use of the payment system'],
              ['Excluded parties', 'No claim may be brought against our processors, hosting or email providers as if they were parties to this Agreement'],
              ['Not excluded', 'Death or personal injury caused by negligence, fraud or fraudulent misrepresentation, and any liability that cannot lawfully be limited'],
            ]}
          />
          <P>
            These limits apply whether or not we were advised that the loss was possible, and whether
            the claim sounds in contract, tort, statute or otherwise. They bind our officers,
            employees and agents as well as PayPage itself.
          </P>
          <Callout tone="note" title="Where the cap does not bite">
            If your Available Balance is smaller than the cap, we pay what we owe you under clause 15
            in full. The cap limits what PayPage can be liable for in excess of that; it does not
            reduce the amount we already owe you.
          </Callout>
        </Section>

        <Section
          id="disputes"
          eyebrow="17"
          title="Dispute resolution"
          description="Three steps, in order, before anyone sees a judge."
        >
          <NumberedList
            items={[
              'Good-faith negotiation. Write to paypageapp@yahoo.com with the Order reference and what you would like to happen. We aim to respond within 5 business days and to resolve within 15.',
              'Mediation by mutual agreement. If we cannot agree, both sides may appoint a mutually acceptable independent mediator and share the cost equally. Mediation is private, non-binding, and does not stop either side from pursuing a court claim.',
              'Courts in India. If mediation does not resolve the matter, either Party may bring proceedings in accordance with clause 20.',
            ]}
          />
          <P>
            Neither Party is obliged to mediate, and a Party may skip mediation for matters where it
            is not commercially sensible. Time limits under applicable law continue to run while the
            steps above are in progress.
          </P>
        </Section>

        <Section
          id="notices"
          eyebrow="18"
          title="Notices"
          description="How a formal communication under this Agreement is properly given."
        >
          <TermTable
            head={['Type', 'Where it goes', 'Effective when']}
            rows={[
              ['Operational queries, refund appeals, balance disputes', 'paypageapp@yahoo.com', 'On receipt'],
              ['Formal notice from you', 'paypageapp@yahoo.com, subject line beginning “Merchant notice”, sent from your account email', 'On receipt by a company representative'],
              ['Formal notice from PayPage', 'The email address registered on your Account', '12 hours after sending'],
              ['Fee change or material change to this Agreement', 'Email plus an in-app notice', 'On the date stated in the notice, not less than 30 days after it is sent'],
              ['Termination for convenience', 'Written notice to the registered email address', '30 or 60 days after the notice, per clause 14'],
            ]}
          />
          <P>
            We do not publish a postal address for service of process. If you need to serve documents
            formally, email first and we will give you the correct address in writing.
          </P>
        </Section>

        <Section
          id="assignment"
          eyebrow="19"
          title="Assignment and subcontracting"
          description="Neither side can quietly hand this Agreement to someone else."
        >
          <BulletList
            items={[
              'You may not assign, novate or transfer this Agreement without our prior written consent.',
              'PayPage may assign this Agreement to a group company or to a successor to the business, on 30 days notice to you, provided the assignee assumes our obligations under it.',
              'PayPage may subcontract delivery, hosting, payment processing and support functions. A subcontractor does not become a party to this Agreement and does not change who is liable to you.',
              'We may use subcontractors to perform obligations without consent, provided the subcontractor is bound to confidentiality obligations at least as protective as clause 13 of the Terms & Conditions.',
            ]}
          />
        </Section>

        <Section
          id="governing-law"
          eyebrow="20"
          title="Governing law and jurisdiction"
          description="Indian law, and the courts where our business is registered."
        >
          <BulletList
            items={[
              'This Agreement and any dispute arising from it are governed by the laws of India, without regard to conflict-of-law rules.',
              'Subject to clause 17, the courts at our registered place of business in India have exclusive jurisdiction.',
              'Nothing in this Agreement excludes any right to seek urgent interim or injunctive relief from a court of competent jurisdiction in India.',
              'If any provision is held unenforceable, the rest of this Agreement continues in force.',
            ]}
          />
        </Section>

        <Section
          id="general"
          eyebrow="21"
          title="General"
          description="The boilerplate, written to mean something."
        >
          <KeyValueList
            items={[
              {
                term: 'Entire agreement',
                description:
                  'This Agreement, the Terms & Conditions, the Refund Policy, the Acceptable Use Policy and the Privacy Policy together form the whole agreement between us. Earlier statements of intent do not bind either of us.',
              },
              {
                term: 'Changes',
                description:
                  'Changes to this Agreement are made only in writing, published with a new date, and notified as set out in clause 18. Changes apply prospectively to Orders placed afterwards.',
              },
              {
                term: 'Waiver',
                description:
                  'A failure to enforce a clause once is not a waiver of it. A waiver must be in writing and applies only to the specific case it was given for.',
              },
              {
                term: 'Severability',
                description:
                  'If a provision is found unenforceable, it is modified to the minimum extent necessary to make it enforceable, and the remaining provisions are unaffected.',
              },
              {
                term: 'No partnership or agency',
                description:
                  'This Agreement does not create a partnership, joint venture, agency or employment relationship. You are an independent seller.',
              },
              {
                term: 'Assignment of rights',
                description:
                  'You may not assign your rights under this Agreement. PayPage may novate its rights in respect of your Account as part of a corporate reorganisation, on notice to you.',
              },
              {
                term: 'Third parties',
                description:
                  'A person who is not a Party has no right to enforce any clause, subject to any mandatory rule of Indian law.',
              },
              {
                term: 'Force majeure',
                description:
                  'Neither Party is liable for failure to perform caused by an event beyond its reasonable control, including processor outage, natural disaster, government action and civil unrest. Affected Orders remain payable once service resumes.',
              },
              {
                term: 'Interpretation',
                description:
                  'Headings are for convenience. “Including” means including without limitation. The words “we”, “us” and “PayPage” mean the PayPage team; “you” means the Creator.',
              },
              {
                term: 'Counterparts',
                description:
                  'This Agreement may be accepted by clicking to publish a listing, which constitutes signature by both Parties.',
              },
            ]}
          />
          <Callout tone="info" title="Signed by clicking publish">
            By publishing your first listing you accept this Agreement in full, including the fees in
            clause 8, the liability cap in clause 16, and the Indian jurisdiction in clause 20.
          </Callout>
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Terms & Conditions',
                description: 'The platform agreement this sits inside.',
                to: '/terms',
                icon: ScrollText,
              },
              {
                title: 'Pricing & Fees',
                description: 'The full fee table behind clause 08.',
                to: '/pricing',
                icon: Banknote,
              },
              {
                title: 'Refund Policy',
                description: 'The criteria behind clause 10.',
                to: '/refund',
                icon: FileSearch,
              },
              {
                title: 'Acceptable Use Policy',
                description: 'The categories excluded by clause 04.',
                to: '/acceptable-use',
                icon: Scale,
              },
              {
                title: 'Security & Compliance',
                description: 'How we verify and protect payouts.',
                to: '/security',
                icon: ShieldCheck,
              },
              {
                title: 'Contact Us',
                description: 'Where a formal notice is sent.',
                to: '/contact',
                icon: Landmark,
              },
            ]}
          />
        </Section>
      </div>
    </LegalShell>
  )
}