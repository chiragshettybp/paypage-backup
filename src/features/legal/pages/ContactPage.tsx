import { Clock, Headset, Send } from 'lucide-react'
import { APP_NAME } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CheckList,
  FaqList,
  KeyValueList,
  LegalShell,
  LinkCardGrid,
  Lede,
  NumberedList,
  P,
  Section,
  StatGrid,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'

const SUPPORT_EMAIL = 'paypageapp@yahoo.com'

const toc: TocItem[] = [
  { id: 'channels', label: 'Channels' },
  { id: 'routing', label: 'Which team' },
  { id: 'support-hours', label: 'Support hours' },
  { id: 'before-you-write', label: 'Before you write' },
  { id: 'security', label: 'Security reports' },
  { id: 'what-to-expect', label: 'What to expect' },
  { id: 'escalation', label: 'Escalation' },
  { id: 'faq', label: 'Questions' },
]

const channels: { term: string; description: string; subject: string; target: string }[] = [
  {
    term: 'General support',
    description: 'Anything about your account, your listings, a buyer, or something that looks broken in the dashboard.',
    subject: 'General support request',
    target: 'Within 2 business days',
  },
  {
    term: 'Billing & payouts',
    description: 'Money that has not arrived, a withdrawal that failed, or a fee you do not recognise on an order.',
    subject: 'Billing or payout query',
    target: 'Within 2 business days',
  },
  {
    term: 'Buyer disputes',
    description: 'A chargeback, a refund request from a buyer, or a delivery that did not reach them.',
    subject: 'Buyer dispute or refund request',
    target: 'Within 2 business days',
  },
  {
    term: 'Security disclosures',
    description: 'A vulnerability, an exposed key, or an account you believe someone else has access to.',
    subject: 'Security disclosure',
    target: 'Acknowledged within 3 business days',
  },
  {
    term: 'Legal',
    description: 'Contracts, data requests, and formal correspondence for creators or their advisers.',
    subject: 'Legal enquiry',
    target: 'Within 7 business days',
  },
  {
    term: 'Press',
    description: 'Interviews, commentary, and anything you are writing about PayPage.',
    subject: 'Press enquiry',
    target: 'Within 5 business days',
  },
]

const routingRows = [
  ['A buyer has not received their file', 'General support', '2 business days'],
  ['A withdrawal has not reached my bank', 'Billing & payouts', '2 business days'],
  ['A payout was rejected', 'Billing & payouts', '2 business days'],
  ['A buyer opened a chargeback against me', 'Buyer disputes', '2 business days'],
  ['I want to appeal a refund decision', 'Reply to the decision email', '7 business days'],
  ['A buyer is asking for a refund', 'Buyer disputes', '2 business days'],
  ['Checkout fails for me or for a buyer', 'General support', '2 business days'],
  ['I think someone has access to my account', 'Security disclosures', '3 business days'],
  ['A key of mine was exposed', 'Security disclosures', '3 business days'],
  ['An API call is failing', 'Developer support, then General support', '2 business days'],
  ['I need a copy of my data', 'Legal', '7 business days'],
  ['I am writing about PayPage', 'Press', '5 business days'],
]

const lifecycleSteps = [
  'You get an automatic acknowledgement within a few seconds, with a ticket reference. If it does not arrive, check spam before writing again, because duplicates slow things down.',
  'The message is triaged within 4 working hours and routed to the desk that owns the topic, which is why the first reply may come from a different person than you expect.',
  'You get a first human response inside the target for that channel. If more information is needed, we ask for it in that reply rather than closing the ticket.',
  'You get a decision or a fix, and the ticket stays open until you confirm the outcome is right. Nothing closes on its own.',
  'If it needs another desk, it moves with your history intact, so you do not have to explain the situation twice.',
]

const contactFaqs = [
  {
    question: 'Do you have a phone number?',
    answer:
      'We do not. Email keeps the record in writing, which matters when the subject is money, and it lets us bring the order history to the conversation. It also means you are never stuck in a queue on hold.',
  },
  {
    question: 'Do you issue refunds directly?',
    answer:
      'Yes, when the refund policy applies, and it returns the full order amount to the buyer with the platform fee reversed. A creator can also refund their own order from the dashboard without involving us. Refunds reach the buyer in 5 to 10 business days once submitted, because that is how long the bank takes.',
  },
  {
    question: 'Is support available in Hindi or another language?',
    answer:
      'English is the working language of support and of the product itself. If writing in Hindi is easier for you, send the message in Hindi and we will read it, but our replies will be in English so there is one accurate record of what was agreed.',
  },
  {
    question: 'How fast do you reply?',
    answer:
      'The target for general support, billing, and disputes is 2 business days, security disclosures are acknowledged within 3 business days, and legal and press take a little longer. Messages sent during support hours are usually picked up the same working day.',
  },
  {
    question: 'Can you help me build an integration?',
    answer:
      'We can point you at the right endpoint, review your webhook signature code, and tell you why a specific call is failing if you send the request id. We do not build or maintain integrations for creators as a service. The Developer Documentation is the reference for the full API.',
  },
  {
    question: 'Do you support creators based outside India?',
    answer:
      'Not yet. Checkout, settlement, and payout methods are built for Indian bank accounts and Indian payment methods, so creators need an Indian bank account to be paid. We review this as the market develops rather than accepting accounts we cannot pay.',
  },
]

export function ContactPage() {
  return (
    <LegalShell
      eyebrow="Contact"
      title="Contact Us"
      description={
        <>
          {APP_NAME} is run by a small team, so every message is read by a person who can actually
          change something. Tell us what happened and we will either fix it or explain exactly why we
          cannot.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'About PayPage', description: 'Why we built this', to: '/about' }}
      next={{ title: 'Help Center', description: 'Answers to the usual questions', to: '/help' }}
    >
      <div className="space-y-12">
        <Section
          id="channels"
          eyebrow="01"
          title="Where to write"
          description="One address, six desks. Use the subject line for the topic you pick and your message reaches the right person without you having to guess who that is."
        >
          <Lede>
            Every channel below is the same inbox. What changes is the subject line, which is how we
            route it and which target we hold ourselves to.
          </Lede>
          <KeyValueList
            items={channels.map((channel) => ({
              term: channel.term,
              description: (
                <>
                  {channel.description}{' '}
                  <a
                    className="font-medium text-foreground underline underline-offset-2"
                    href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(channel.subject)}`}
                  >
                    {SUPPORT_EMAIL}
                  </a>{' '}
                  <span>First response target: {channel.target}.</span>
                </>
              ),
            }))}
          />
          <StatGrid
            items={[
              { value: '2 days', label: 'General support', hint: 'First human reply' },
              { value: '3 days', label: 'Security', hint: 'Acknowledgement of a report' },
              { value: '4 hrs', label: 'Triage', hint: 'Before the first reply' },
              { value: '1 inbox', label: 'No ticket maze', hint: 'Your history travels with the case' },
            ]}
          />
          <P>
            Signing off a message with your storefront handle and, for anything payment related, the
            order reference is the single biggest factor in how quickly we can help. Replies land in
            the same thread, so keep the subject line and we will keep the context.
          </P>
        </Section>

        <Section
          id="routing"
          eyebrow="02"
          title="Which team should I contact"
          description="Most messages land in the wrong queue the first time. This table is the mapping."
        >
          <TermTable
            caption="Routing guide"
            head={['Topic', 'Channel', 'Expected first response']}
            rows={routingRows}
          />
          <Callout tone="note" title="One thread, one subject">
            Keep a single thread per problem. Splitting one issue across three emails is the most
            reliable way to get contradictory answers, because each reply reaches a desk that cannot
            see what the others already told you.
          </Callout>
        </Section>

        <Section
          id="support-hours"
          eyebrow="03"
          title="Support hours"
          description="We are a small team in India, so our working hours are Indian Standard Time and we say so plainly."
        >
          <TermTable
            caption="When we are working"
            head={['Window', 'Coverage']}
            rows={[
              ['Monday to Friday, 10:00 to 19:00 IST', 'Full support. Messages are picked up the same working day.'],
              ['Saturday, 11:00 to 15:00 IST', 'Reduced cover. Payout and login issues only.'],
              ['Sunday and public holidays', 'No cover. Messages are queued for the next working day.'],
              ['Outside these hours', 'You still get an automatic acknowledgement, so you know the message arrived.'],
              ['A live incident on checkout or payouts', 'Handled 24 hours a day, every day, regardless of the hours above.'],
            ]}
          />
          <P>
            Outside support hours, an urgent message about a live payment problem still reaches the
            on-call desk. Everything else waits for the next working day, because a reply from
            someone half awake is rarely a useful one. For anything genuinely urgent, check the
            status and uptime page first, because an incident published there is already being
            worked on and you do not need to wait for us to tell you.
          </P>
        </Section>

        <Section
          id="before-you-write"
          eyebrow="04"
          title="Before you write"
          description="Six details that turn a question into an answer. With them, most messages are resolved in the first reply."
        >
          <CheckList
            items={[
              'The order reference or booking reference, copied exactly as it appears in your dashboard.',
              'Your storefront handle, so we can look at the live page you are describing.',
              'Screenshots of the problem, with anything personal covered.',
              'The browser and device you are on, including the app version if you are on mobile.',
              'The time it happened in IST, and whether it has happened more than once.',
              'What you expected to happen and what happened instead, in two sentences.',
            ]}
          />
          <P>
            Please do not send passwords, OTPs, full card numbers, or your complete bank account
            number in an email. We never ask for them, and a message containing one has to be deleted
            rather than acted on.
          </P>
        </Section>

        <Section
          id="security"
          eyebrow="05"
          title="How to report a security issue"
          description="If you have found something wrong, we want to hear about it directly and quietly."
        >
          <Callout tone="warning" title="Report it privately, and tell us first">
            Email us at{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href={`mailto:${SUPPORT_EMAIL}?subject=Security%20disclosure`}>
              {SUPPORT_EMAIL}
            </a>{' '}
            with the subject line Security disclosure. Do not post the details publicly, and do not
            attempt to reach data that is not yours while you are investigating. Our security
            disclosure process is set out on the Security &amp; Compliance page at /security, and it
            applies from the first message.
          </Callout>
          <SubSection title="What to include">
            <BulletList
              items={[
                'What the issue is, in enough detail for an engineer to reproduce it.',
                'Which account or endpoint it affects, and whether it needs a live key or a test key.',
                'The impact you believe it has, and how someone would exploit it.',
                'Any steps you have already taken, including whether a key was involved.',
                'How we can reach you, and whether we may contact you to ask follow-up questions.',
              ]}
            />
          </SubSection>
          <SubSection title="What happens next">
            <NumberedList
              items={[
                'We acknowledge the report within 3 business days and confirm it reached the right people.',
                'We reproduce it internally and give you an assessment, including what we think the severity is.',
                'We fix it, and we tell you when the fix is live rather than leaving you to check.',
                'We credit your account for any money lost because of the issue.',
              ]}
            />
          </SubSection>
          <Callout tone="note" title="On rewards">
            We do not run a public bug bounty programme and we are not offering cash rewards for
            reports today. We do commit to acknowledging good reports promptly, telling you what we
            found, and crediting any money you lost because of it.
          </Callout>
        </Section>

        <Section
          id="what-to-expect"
          eyebrow="06"
          title="What to expect from us"
          description="Every message follows the same five stages, whatever the topic."
        >
          <NumberedList items={lifecycleSteps} />
          <Callout tone="success" title="The ticket stays open until you are happy">
            A ticket is not closed because a day has passed. If we fixed it, we ask you to confirm
            and we close it after your reply. If you never hear from us, it is our problem, not
            yours.
          </Callout>
        </Section>

        <Section
          id="escalation"
          eyebrow="07"
          title="Escalation and unresolved issues"
          description="If the answer is wrong, incomplete, or you have waited too long, there is a defined way to push it further."
        >
          <TermTable
            caption="Escalation path"
            head={['Situation', 'What to do', 'Target']}
            rows={[
              ['No first reply by the promised time', 'Reply in the same thread. It is re-opened and goes to the desk lead.', '1 business day'],
              ['The answer is wrong or incomplete', 'Reply with the specific detail that contradicts it. It is reassessed, not argued.', '3 business days'],
              ['You disagree with a refund decision', 'Reply within 14 days with new evidence. A second reviewer, not involved the first time, looks at it.', '7 business days'],
              ['The same problem has come back three times', 'Ask in the thread for escalation. A second reviewer joins the case.', '3 business days'],
              ['A response is abusive or discriminatory', 'Ask for escalation and say so plainly. We do not moderate tone.', '1 business day'],
              ['Payment stuck for over 10 business days', 'Escalate as a billing and payouts issue with the reference in the subject.', '1 business day'],
            ]}
          />
          <P>
            Escalation is not a complaint and does not reset the clock in a way that works in your
            favour. It means a second person looks at the case with the full history. If you escalate
            something we got right the first time, we will say so and close it.
          </P>
          <Callout tone="info" title="Keep the thread alive">
            Re-opening a ticket does not lose its history. If you start a new email instead of
            replying, we lose the context and you will be asked for the same details twice, which is
            the most common reason a case feels like it is going in circles.
          </Callout>
        </Section>

        <Section id="faq" eyebrow="08" title="Questions about contacting us">
          <FaqList items={contactFaqs} />
        </Section>

        <Section title="Where else to look">
          <LinkCardGrid
            items={[
              {
                title: 'Help Center',
                description: 'The questions creators ask most, answered in full.',
                to: '/help',
                icon: Headset,
              },
              {
                title: 'Status & Uptime',
                description: 'Live checkout, dashboard, and payout status.',
                to: '/status',
                icon: Clock,
              },
              {
                title: 'Developer Docs',
                description: 'API reference, webhooks, and integration guide.',
                to: '/developers',
                icon: Send,
              },
            ]}
          />
        </Section>
      </div>
    </LegalShell>
  )
}