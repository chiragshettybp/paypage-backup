import { useNavigate } from 'react-router-dom'
import {
  Eye,
  HeartHandshake,
  LifeBuoy,
  Lock,
  ScrollText,
  Siren,
  Users,
} from 'lucide-react'
import { APP_NAME, MIN_WITHDRAWAL } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CtaBanner,
  FaqList,
  FeatureGrid,
  LegalShell,
  LinkCardGrid,
  NumberedList,
  P,
  Section,
  StatGrid,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'

const toc: TocItem[] = [
  { id: 'what-trust-means', label: 'What trust and safety means' },
  { id: 'vetting-creators', label: 'How we vet creators' },
  { id: 'protecting-buyers', label: 'How we protect buyers' },
  { id: 'protecting-creators', label: 'How we protect creators' },
  { id: 'moderation', label: 'Content moderation' },
  { id: 'reporting', label: 'Reporting safety concerns' },
  { id: 'our-response', label: 'Our response to reports' },
  { id: 'transparency', label: 'Transparency and data requests' },
  { id: 'child-safety', label: 'Child safety' },
  { id: 'crisis-content', label: 'Self-harm and crisis content' },
  { id: 'what-we-do-not-do', label: 'What we do not do' },
  { id: 'reaching-us', label: 'Reaching the trust team' },
  { id: 'policy-updates', label: 'Policy updates' },
]

export function TrustSafetyPage() {
  const navigate = useNavigate()

  return (
    <LegalShell
      eyebrow="Trust"
      title="Trust & Safety"
      description={
        <>
          A storefront only works if buyers trust the person selling and sellers trust the platform.
          This page describes what we check before you can sell, what we do to protect a buyer after
          they pay, what we will not do, and how to reach us when something is wrong.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{
        title: 'Merchant Agreement',
        description: 'The contract behind a seller account',
        to: '/merchant-agreement',
      }}
    >
      <div className="space-y-12">
        <Section
          id="what-trust-means"
          eyebrow="01"
          title="What trust and safety means here"
          description="Two people who have never met, trading money for a promise. We are the part that makes that possible."
        >
          <P>
            {APP_NAME} sits between a creator and a buyer who may be on the other side of the
            country. Trust and safety is the set of things we do to make that distance safe: checking
            creators before they can take money, protecting the file a buyer has paid for, keeping a
            clear record of every order, and acting quickly when somebody tells us something is wrong.
          </P>
          <StatGrid
            items={[
              { value: '18+', label: 'Account age', hint: 'No seller accounts for minors' },
              { value: 'T+3', label: 'Settlement', hint: 'Before funds are withdrawable' },
              { value: '100%', label: 'KYC', hint: 'Every seller is verified before payouts' },
              { value: '48 hrs', label: 'Report acknowledgement', hint: 'From a person, not a bot' },
            ]}
          />
          <SubSection title="The three commitments behind every other page">
            <FeatureGrid
              items={[
                {
                  title: 'Money is held properly',
                  description:
                    'Buyer funds go through Razorpay, never through an individual. Seller money moves only after settlement and only to a verified bank account.',
                  icon: Lock,
                },
                {
                  title: 'Content is delivered as sold',
                  description:
                    'Signed, expiring download links and order-linked delivery. A buyer receives exactly the file they paid for, and only once.',
                  icon: HeartHandshake,
                },
                {
                  title: 'Reports reach a human',
                  description:
                    'Every report is read by a person, answered in writing, and the outcome is recorded against the listing and the account.',
                  icon: LifeBuoy,
                },
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="vetting-creators"
          eyebrow="02"
          title="How we vet creators"
          description="Verification happens before a seller can receive money, not after a complaint."
        >
          <TermTable
            caption="Creator verification"
            head={['Check', 'What it covers', 'When it runs']}
            rows={[
              ['Email and mobile verification', 'You control the addresses we write to', 'At signup'],
              ['PAN and photo identity', 'Government identity document matched against a liveness check', 'Before first payout'],
              ['Bank account verification', 'Account holder name and IFSC or UPI matched to your identity', 'Before first payout'],
              ['Entity confirmation', 'Sole proprietor or individual declared; entity documents where relevant', 'Before first payout'],
              ['Storefront review', 'A person reads your bio, tagline, images and first listings before publication', 'Before your storefront goes live'],
              ['Ongoing monitoring', 'Payment behaviour, chargeback ratio, complaint history and refund rate reviewed continuously', 'Ongoing'],
              ['Re-verification', 'Re-run if documents expire, the bank account changes, or a signal changes', 'Annually and on trigger'],
            ]}
          />
          <BulletList
            items={[
              'Verification confirms who you are and that we can pay you. It is not an endorsement of your products.',
              'A failed check stops payouts. It does not by itself close your account — you are told what to fix and how.',
              'Where we cannot verify you, we will say so rather than guess. No one at PayPage can bypass this.',
              'We do not run background checks on individuals. We verify identity, bank ownership and storefront content, and we say so plainly rather than implying more.',
            ]}
          />
          <Callout tone="note" title="Why we ask for identity documents">
            Because Razorpay and Indian law require a seller to be identifiable before funds can be
            moved. We collect the minimum set the processor requires, store it separately from your
            storefront, and never display any part of it publicly. See the{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href="/privacy">Privacy Policy</a> for retention
            periods.
          </Callout>
        </Section>

        <Section
          id="protecting-buyers"
          eyebrow="03"
          title="How we protect buyers"
          description="Most buyers here never make an account. Everything below works without one."
        >
          <SubSection title="Before payment">
            <BulletList
              items={[
                <>Checkout runs on Razorpay’s own page. {APP_NAME} never sees or stores a card number, UPI PIN or net banking password.</>,
                'The buyer pays the listed price. No platform fee is added at checkout, so there is no surprise line item.',
                'Session listings show the slot, duration, cancellation window and who delivers before the buyer pays, not after.',
                'Buyers confirm they are 18 or over at checkout.',
              ]}
            />
          </SubSection>
          <SubSection title="At and after delivery">
            <BulletList
              items={[
                'Product files are served through signed, time-limited links tied to the specific order. A link cannot be guessed, shared as a public URL, or reused across orders.',
                'Each order produces a receipt with the listing, the price, the timestamp and the payment reference.',
                'Every order, delivery and dispute is recorded in a ledger that both the buyer and the creator can read, which is what makes a dispute resolvable.',
                'A buyer does not need an account to buy, and we do not require one to raise a problem. Write from the checkout email address and we will find the order.',
              ]}
            />
          </SubSection>
          <SubSection title="When something goes wrong">
            <BulletList
              items={[
                <>The <a className="font-medium text-foreground underline underline-offset-2" href="/refund">Refund Policy</a> lists exactly which situations are eligible. We acknowledge within 2 business days and decide within 7 days.</>,
                'A refund returns the full order amount to the original payment method. It does not depend on the creator agreeing.',
                'Where the dispute is about whether a product matched its description, a human reviewer compares the listing as it stood at purchase against what was delivered.',
                'If the payment is reversed by the buyer’s bank, we still record the outcome and still count the order against the creator’s dispute ratio where it was a failed delivery.',
              ]}
            />
          </SubSection>
          <Callout tone="info" title="What we cannot do">
            We cannot give a buyer a guarantee, a warranty, or a refund because they changed their mind.
            We can hold the seller to what they promised, and we can make sure the money moves correctly when
            they did not.
          </Callout>
        </Section>

        <Section
          id="protecting-creators"
          eyebrow="04"
          title="How we protect creators"
          description="A creator takes real risk on a storefront with their name on it. Here is what we do about that."
        >
          <SubSection title="Money and records">
            <BulletList
              items={[
                'Fees are stated before you publish and itemised on every order. There is no retroactive fee and no fee for closing an account.',
                <>Funds become withdrawable after a 3 business day settlement period, to a verified account only, from a minimum of ₹{MIN_WITHDRAWAL}.</>,
                'Your earnings ledger is exportable. Every order, fee, refund and payout is reconcilable by you without asking us.',
                'A hold always names the order, the amount and what would clear it. A reserve is released when its stated period ends.',
                'We never take a cut of a sale without an order showing the deduction.',
              ]}
            />
          </SubSection>
          <SubSection title="Control and fairness">
            <BulletList
              items={[
                'You control your own listings. We will not publish, edit or unpublish a product without telling you and giving a reason.',
                'We do not use your content to advertise another product or as training data.',
                'Chargeback and refund decisions go through a human reviewer, not an automatic rule, and you can respond to a decision about your order.',
                'You can appeal any enforcement action, and an appeal is reviewed by someone who was not involved in the original decision.',
                'We never publicly name a creator in a policy case without prior warning, except where the law requires it.',
              ]}
            />
          </SubSection>
          <SubSection title="Buyer-side risks we carry">
            <BulletList
              items={[
                'A buyer cannot leave a review that harms you without it being attributable to a real, completed order.',
                'Buyer contact details are visible only to you for your own orders, and cannot be exported or searched.',
                'We hold the payment during the settlement period, so a buyer who immediately disputes cannot pull the money back before you have been paid out.',
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="moderation"
          eyebrow="05"
          title="Content moderation — what we review and what we do not"
          description="Here is the honest version of our moderation scope."
        >
          <P>
            We review listings against the Acceptable Use Policy. We are not a censorship body, and we
            do not moderate for taste, offence or political viewpoint. We act on illegality,
            infringement, deception and harm. If a product is badly made, that is between you and the
            buyer.
          </P>
          <TermTable
            caption="What we review, and what we leave alone"
            head={['We review', 'We do not review']}
            rows={[
              ['Prohibited categories and regulated goods', 'Whether a product is good, popular or well designed'],
              ['Ownership of the content and any valid takedown claim', 'The quality of a video lesson or a code sample'],
              ['Descriptions that materially misrepresent the product', 'Opinions, viewpoints or criticism inside a product'],
              ['Counterfeit or branded-goods claims', 'Language, dialect or style used in teaching material'],
              ['Malware and unsafe file types', 'The price a creator chooses'],
              ['Harassment, threats and doxxing content', 'A product a buyer simply does not want'],
              ['Buyer reports about a specific order', 'Whether a creator is a good person outside this platform'],
            ]}
          />
          <Callout tone="note" title="We will tell you what we changed">
            When we remove or restrict a listing we notify you with the reason and the clause it
            breached. We do not silently edit your storefront, and we do not act on an anonymous
            report about your content alone.
          </Callout>
        </Section>

        <Section
          id="reporting"
          eyebrow="06"
          title="Reporting abuse and safety concerns"
          description="One inbox, read by a person, answered in writing."
        >
          <TermTable
            caption="What happens after you report"
            head={['Report type', 'What we do', 'Timeframe']}
            rows={[
              [
                'Safety concern involving a person at immediate risk',
                'Escalate to a named reviewer and preserve all relevant records',
                'Acknowledged within 4 hours, 24 hours a day',
              ],
              [
                'Child safety concern',
                'Escalate to the child safety lead and suspend the listing or account immediately pending review',
                'Acknowledged within 4 hours',
              ],
              [
                'Self-harm or suicide content',
                'Preserve records and pass the report to our safety reviewer. We do not delete content that expresses suicidal intent — see section 10',
                'Acknowledged within 24 hours',
              ],
              [
                'Intellectual property or counterfeit claim',
                'Assess the notice, remove the listing, and notify the creator',
                'Acknowledged in 48 hours, reviewed in 5 business days',
              ],
              [
                'Fraud, payment or a chargeback concern',
                'Open a case on the order, contact the creator, hold the disputed amount if warranted',
                'Acknowledged in 48 hours, resolved within 10 business days',
              ],
              [
                'Harassment, threats or doxxing',
                'Remove the content, preserve records, and review the account',
                'Acknowledged in 48 hours, reviewed in 5 business days',
              ],
              [
                'Low-quality product or a refund request',
                'Route to the Refund Policy, where a reviewer decides against published criteria',
                'Acknowledged in 2 business days, decided in 7 days',
              ],
              [
                'A suggestion or a policy question',
                'Read it and reply. Not every report is an enforcement matter',
                'Within 10 business days',
              ],
            ]}
          />
          <NumberedList
            items={[
              <>Email <a className="font-medium text-foreground underline underline-offset-2" href="mailto:paypageapp@yahoo.com?subject=Safety%20report">paypageapp@yahoo.com</a>, or use the form on the contact page.</>,
              'Include the order reference or listing URL, what happened, when, and what you want to happen now.',
              'If someone is in immediate danger in India, call 112 first and tell us afterwards so we can preserve records.',
              'We will not disclose your identity to the creator reported, unless a court or the police require it — and we will tell you first where we are permitted to.',
            ]}
          />
        </Section>

        <Section
          id="our-response"
          eyebrow="07"
          title="Our response to reports"
          description="Enforcement is graduated and the ladder is published, so you can see what sits where."
        >
          <TermTable
            head={['Step', 'Typical trigger', 'What the person affected is told']}
            rows={[
              ['Clarification', 'The report lacks the reference needed to act', 'We ask for the missing detail and give a deadline'],
              ['Warning', 'A first breach of a minor rule', 'The clause breached and what to fix, in writing'],
              ['Listing removal', 'A single listing breaches a prohibited-category or IP rule', 'That the listing is removed and why'],
              ['Feature limitation', 'A pattern of complaints or a failed re-verification', 'Which feature is limited and what would restore it'],
              ['Suspension', 'A serious or repeated breach, or a valid legal notice', 'That the account is suspended and what the review involves'],
              ['Termination', 'Fraud, counterfeit goods, malware, harassment, or repeat infringement', 'That the account is closed and what happens to the balance'],
            ]}
          />
          <BulletList
            items={[
              'Every enforcement action except termination can be appealed once, by a reviewer who was not involved in the original decision. We decide appeals within 5 business days.',
              'We act first and review afterwards only where safety or law requires it — immediate danger, a valid takedown notice, or a live payment fraud.',
              'We do not charge a fee for enforcement, and we do not profit from it. We are a small team with no incentive to find reasons to suspend anyone.',
              'We keep an internal record of every action so that consistency is checkable, and we will tell a creator where they appear in the enforcement ladder.',
            ]}
          />
        </Section>

        <Section
          id="transparency"
          eyebrow="08"
          title="Transparency and data requests"
          description="What we do when a lawyer, a court or the police asks for data."
        >
          <BulletList
            items={[
              'We verify every request: the sender, the legal basis, the scope, and whether the data named actually exists.',
              'We release only what is specifically asked for, and only where we are legally able to. We do not hand over a whole database because a request covered one order.',
              'Where the request is from a law enforcement agency or a court, we comply with the lawful process we receive and do not treat it as a support ticket.',
              'Where we are not permitted to tell the affected person — because the law forbids it — we do not tell them. Where we are permitted, we notify them as soon as it is safe.',
              'We keep a record of every disclosure request we receive and the outcome, and review it for patterns of overreach.',
              'A user may request a copy of their own data at any time, and that request does not need a legal process behind it. See the Privacy Policy.',
            ]}
          />
          <Callout tone="info" title="What we will refuse">
            An informal request with no legal basis, a request to disclose a buyer’s identity for a
            creator’s own convenience, and a request to fish for data we do not hold. If a request
            feels excessive to you, reply and say so — we would rather narrow a request than serve it.
          </Callout>
        </Section>

        <Section
          id="child-safety"
          eyebrow="09"
          title="Child safety"
          description="Anyone under 18 is out of scope for selling, and out of scope as a buyer of age-restricted goods."
        >
          <BulletList
            items={[
              'No seller account may be held or operated by anyone under 18, and no listing may be sold to a buyer we have reason to believe is under 18.',
              'Buyers confirm they are 18 or over at checkout, and a creator may not market a listing in a way that deliberately reaches children.',
              'Content that sexualises a minor, or that depicts a minor in any sexual or exploitative context, is prohibited outright. So is any listing that advertises sexual contact with a person described as under 18.',
              'A credible child safety report suspends the listing or account immediately, before any assessment of merit.',
              'Where Indian law requires us to report child sexual abuse material, we do so through the statutory channel. We do not decide on our own whether a report is sufficiently serious to make.',
              'We preserve relevant records for law enforcement, and we do not delete them on request once a report is open.',
            ]}
          />
          <P>
            Anyone can report a child safety concern at paypageapp@yahoo.com, or by calling 1098,
            the childline helpline in India. If a child is at immediate risk, call 112 first.
          </P>
        </Section>

        <Section
          id="crisis-content"
          eyebrow="10"
          title="Self-harm, suicide and crisis content"
          description="This section is written carefully, because the wrong response to a person in crisis makes things worse."
        >
          <Callout tone="warning" title="If you are in crisis, please reach out now">
            <p className="text-sm leading-6">
              <span className="font-semibold text-foreground">Tele-MANAS, Government of India:</span>{' '}
              call <span className="font-semibold text-foreground">14416</span>, available 24 hours a
              day, in multiple languages.
            </p>
            <p className="mt-2 text-sm leading-6">
              <span className="font-semibold text-foreground">
                KIRAN Mental Health Helpline:
              </span>{' '}
              call <span className="font-semibold text-foreground">1800-599-0019</span>, 24 hours a
              day, toll free.
            </p>
            <p className="mt-2 text-sm leading-6">
              If you or someone else is in immediate danger, call{' '}
              <span className="font-semibold text-foreground">112</span>. Please talk to someone you
              trust today. You do not have to have a plan, a reason or the words for how you feel.
            </p>
          </Callout>
          <P>
            {APP_NAME} is a storefront for digital products and paid sessions. It is not a
            counselling service, and nothing on the platform substitutes for professional or emergency
            help. We have written this section because creators are ordinary people who occasionally
            publish something painful, and buyers who read it may need more than a takedown notice.
          </P>
          <SubSection title="What we do not do">
            <BulletList
              items={[
                'We do not moderate crisis content as a category of forbidden speech. Deleting someone’s honest account of their own struggle is not a safety intervention.',
                'We do not publish outreach messaging into another person’s content. We do not add banners, warnings or hotline numbers to a creator’s file without asking them.',
                'We do not diagnose, assess risk, or offer advice through support.',
              ]}
            />
          </SubSection>
          <SubSection title="What we do do">
            <BulletList
              items={[
                'We surface resources to the person publishing, once, in a way that is easy to act on and easy to dismiss. We do not repeat it on every save or every upload.',
                'We read any report about self-harm content with care, and where a report suggests a real and specific danger to an identifiable person we escalate internally to a named reviewer.',
                'We do not remove content purely for expressing suicidal intent, unless it identifies a specific real individual as the target or breaks another rule.',
                'Where Indian law requires action — for example a documented attempt, or a specific identifiable person at risk — we comply with it and keep a record of the basis.',
                'If we receive a report of imminent harm to an identifiable person in India, we will pass it to law enforcement. We may tell you that we have done so.',
                'If you are a creator reading this about yourself: writing it down is not the problem. Talking to someone today is the fix.',
              ]}
            />
          </SubSection>
          <Callout tone="note" title="Supporting someone else">
            If someone tells you they are thinking about ending their life, stay with them, take it
            seriously, do not promise to keep a secret, and help them call one of the numbers above. The
            NIMHANS helpline at <span className="font-semibold text-foreground">080-6699-0006</span>{' '}
            is also available.
          </Callout>
        </Section>

        <Section
          id="what-we-do-not-do"
          eyebrow="11"
          title="What we do not do"
          description="Limits we would rather state than be asked about."
        >
          <BulletList
            items={[
              'We do not run background checks on individuals. We verify identity, bank ownership and storefront content.',
              'We do not police your opinion, your politics, or your creative style.',
              'We do not sell your data, and we do not run advertising trackers on our own pages.',
              'We do not read the content of a buyer’s message to a creator unless it is reported and we need to assess it.',
              'We do not guarantee a creator’s income, audience size or success.',
              'We do not remove content on a report from a single anonymous account without saying what we assessed and why.',
              'We do not publish a creator’s personal information to another user.',
              'We do not claim to be a regulator, an ombudsman or a court. We enforce our own policies and follow Indian law.',
            ]}
          />
        </Section>

        <Section
          id="reaching-us"
          eyebrow="12"
          title="How to reach the trust and safety team"
          description="A small team, one inbox, and a real answer."
        >
          <FaqList
            items={[
              {
                question: 'Who actually reads a report?',
                answer:
                  'A named member of the PayPage team, not a queue. Safety reports go to the reviewer on duty, which is why a report can be acknowledged outside business hours.',
              },
              {
                question: 'Will the seller know I reported them?',
                answer:
                  'No, not because of you. We do not disclose a reporter’s identity to the creator reported, unless a court or the police require it — and where we are permitted to tell you in advance, we will.',
              },
              {
                question: 'I disagree with a decision. What can I do?',
                answer:
                  'Reply to the decision email. An appeal is reviewed by someone who was not involved in the first decision and is decided within 5 business days. For a claim about the content or quality of a product, the buyer is the person with the remedy — tell us and we will help them use it.',
              },
              {
                question: 'How long does an investigation take?',
                answer:
                  'We aim to acknowledge a report within 48 hours, and an urgent safety report within 4 hours. An investigation itself can take longer where we need a response from the creator or the processor. We will tell you if it does.',
              },
              {
                question: 'Can I report something I am not the victim of?',
                answer:
                  'Yes. Anyone can report a listing that breaks the Acceptable Use Policy. We will tell you the outcome at a level that protects the person affected.',
              },
              {
                question: 'Do you take money to remove a report?',
                answer:
                  'No. There is no paid takedown, no paid reinstatement and no paid promotion of a listing’s compliance status. Enforcement is free and does not profit from it.',
              },
            ]}
          />
        </Section>

        <Section
          id="policy-updates"
          eyebrow="13"
          title="Policy updates"
          description="Every change is dated, and none of them apply retroactively."
        >
          <NumberedList
            items={[
              'The last-updated date at the top of this page tells you which version applies. The previous version is available on request.',
              'A change that widens what we prohibit is notified by email to every creator 30 days before it takes effect.',
              'A change that only clarifies existing practice applies from publication.',
              'If a change would put an existing listing out of bounds, we notify you directly and give you 30 days to fix it or unpublish it.',
              'Conduct that was permitted before a change is never enforced retroactively.',
              'Material changes are announced in the app as well as by email, so you do not have to be watching a mailbox.',
            ]}
          />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Acceptable Use Policy',
                description: 'The full list of prohibited categories.',
                to: '/acceptable-use',
                icon: Siren,
              },
              {
                title: 'Security & Compliance',
                description: 'How the platform is protected and reviewed.',
                to: '/security',
                icon: Lock,
              },
              {
                title: 'Refund Policy',
                description: 'How a buyer gets money back when a sale fails.',
                to: '/refund',
                icon: LifeBuoy,
              },
              {
                title: 'Merchant Agreement',
                description: 'The contract, including verification duties.',
                to: '/merchant-agreement',
                icon: ScrollText,
              },
              {
                title: 'Privacy Policy',
                description: 'What we hold and for how long.',
                to: '/privacy',
                icon: Eye,
              },
              {
                title: 'Contact Us',
                description: 'The form version of the same inbox.',
                to: '/contact',
                icon: Users,
              },
            ]}
          />
        </Section>

        <CtaBanner
          title="Report something that does not look right"
          description="Safety reports reach a named reviewer. If a person is in immediate danger in India, call 112 first and tell us afterwards so we can preserve records."
          primary={{ label: 'Contact us', onPress: () => navigate('/contact') }}
          secondary={{ label: 'Read the policies', onPress: () => navigate('/acceptable-use') }}
        />

        <p className="text-xs leading-5 text-muted">
          {APP_NAME} is a technology platform and not a public authority. Everything described here is
          how we run the platform, not a government-backed guarantee. Last reviewed 3 October 2026.
        </p>
      </div>
    </LegalShell>
  )
}