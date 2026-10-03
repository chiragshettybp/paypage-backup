import {
  Cookie,
  Database,
  EyeOff,
  Fingerprint,
  Globe,
  Lock,
  Mail,
  UserCheck,
} from 'lucide-react'
import { APP_NAME, AVATAR_MAX_BYTES, PRODUCT_FILE_MAX_BYTES } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  FaqList,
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
  { id: 'who-we-are', label: 'Who we are and scope' },
  { id: 'what-we-collect', label: 'What we collect' },
  { id: 'how-we-use-it', label: 'How we use data' },
  { id: 'cookies', label: 'Cookies and storage' },
  { id: 'how-we-share', label: 'How we share data' },
  { id: 'what-we-never-do', label: 'What we never do' },
  { id: 'retention', label: 'How long we keep it' },
  { id: 'security', label: 'Security measures' },
  { id: 'your-rights', label: 'Your rights' },
  { id: 'grievance-officer', label: 'Grievance officer' },
  { id: 'childrens-privacy', label: "Children's privacy" },
  { id: 'cookie-preferences', label: 'Controlling cookies' },
  { id: 'international-transfers', label: 'International transfers' },
  { id: 'policy-changes', label: 'Changes to this policy' },
  { id: 'privacy-contact', label: 'Contact' },
]

export function PrivacyPage() {
  return (
    <LegalShell
      eyebrow="Legal"
      title="Privacy Policy"
      description={
        <>
          This policy explains what {APP_NAME} collects, why we collect it, who we share it with, and
          how you get it back or have it deleted. We have written it so you can read it once and
          understand it, because a privacy policy nobody can read protects nobody.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Terms & Conditions', description: 'The agreement this policy sits inside', to: '/terms' }}
      next={{ title: 'Refund Policy', description: 'When money comes back', to: '/refund' }}
    >
      <div className="space-y-12">
        <Section
          id="who-we-are"
          eyebrow="01"
          title="Who we are and what this covers"
          description="PayPage is an India-focused creator storefront. We operate the site, host the listings, run the checkout and deliver files."
        >
          <P>
            This policy covers {APP_NAME} itself — the storefronts, the dashboard, the checkout and
            this website. It does not cover a creator’s own website, their external tools, or a
            third-party platform they send buyers to after checkout.
          </P>
          <KeyValueList
            items={[
              { term: 'Who we are', description: 'The PayPage team, operating the platform for creators and buyers in India.' },
              { term: 'What we are not', description: 'We are not an employer of creators, an employer of buyers, or a bank.' },
              { term: 'Data controller', description: 'We decide why personal data is collected and how it is used.' },
              { term: 'Data processor', description: 'Razorpay and our infrastructure providers act as processors on our instructions.' },
              { term: 'Applies to', description: 'Creators, buyers who purchase without an account, and visitors to this site.' },
              { term: 'Law we follow', description: 'The Digital Personal Data Protection Act, 2023 and the rules made under it.' },
            ]}
          />
        </Section>

        <Section
          id="what-we-collect"
          eyebrow="02"
          title="What we collect"
          description="We collect in five categories. The first two only if you create an account; the third happens if you buy or sell."
        >
          <TermTable
            caption="Categories of personal data"
            head={['Category', 'What it includes', 'When it is collected']}
            rows={[
              [
                'Account data',
                <>Name, username, email address, phone number, password hash, avatar, bio, social links, and verification status</>,
                'When you sign up. Avatar images are limited to 5 MB.',
              ],
              [
                'Content you upload',
                <>Product files, listing text, thumbnail and storefront images, session details, and uploaded assets</>,
                'When you publish. A single product file is limited to 100 MB.',
              ],
              [
                'Payment data',
                <>Order reference, amount, currency, payment method used, processor transaction ID, and payout bank account details you supply</>,
                'At checkout and when you set up payouts.',
              ],
              [
                'Usage and device data',
                <>IP address, device and browser type, pages viewed, referring page, timestamps, session IDs, and error logs</>,
                'Automatically on every visit and every action.',
              ],
              [
                'Communications',
                <>Support emails and messages, your AutoDM access request and the Instagram handle you provide with it, and any notice we send you</>,
                'Whenever you write to us or we write to you.',
              ],
            ]}
          />
          <Callout tone="info" title="We never receive your card number">
            Card, UPI and net banking details are entered on Razorpay’s own checkout and are
            tokenised by them. {APP_NAME} receives only a confirmation that the payment succeeded,
            the amount, and a processor reference. We do not see, store or have any access to your
            card number, CVV, UPI PIN or net banking password.
          </Callout>
          <SubSection title="What we deliberately do not ask for">
            <BulletList
              items={[
                'Aadhaar, PAN or passport number, unless a lawful requirement is triggered and we have told you why in writing first.',
                'Any credit information about a buyer, such as an income or asset statement.',
                'Health or biometric data of any kind.',
                'Contact details of buyers who bought from someone else. A creator sees the buyer’s name and email only on their own orders.',
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="how-we-use-it"
          eyebrow="03"
          title="How we use data, and why that is allowed"
          description="Each purpose below is either something the buyer or creator asked us to do, or something we are legally obliged to do."
        >
          <TermTable
            caption="Purpose and basis"
            head={['What we do', 'Plain-language basis']}
            rows={[
              ['Create and operate your account', 'You asked us to by signing up'],
              ['Process payments, credit balances and pay you out', 'Necessary to do the job you hired us for'],
              ['Deliver your product files and session bookings', 'Necessary to complete the order'],
              ['Calculate fees, earnings, tax records and receipts', 'Contract performance and legal record-keeping'],
              ['Verify identity, bank account and storefronts', 'Fraud prevention and regulatory compliance'],
              ['Detect fraud, abuse and chargeback patterns', 'Legitimate interest in protecting the platform and its users'],
              ['Send service messages — verification, receipts, booking reminders', 'Contract performance. These are not marketing.'],
              ['Send product news or tips if you opt in', 'Consent, and withdrawable at any time'],
              ['Diagnose errors and keep the service secure', 'Legitimate interest in running a stable service'],
              ['Meet legal, tax and court-ordered obligations', 'Compliance with Indian law'],
            ]}
          />
          <P>
            Where we rely on legitimate interest, we have assessed that the benefit to you and to
            other users outweighs the small intrusion, and we keep the processing proportionate. You
            can ask us to explain the assessment for any specific use.
          </P>
        </Section>

        <Section
          id="cookies"
          eyebrow="04"
          title="Cookies and local storage"
          description="We use a short list of cookies and none of them are for advertising. Here is the full list."
        >
          <TermTable
            caption="What we store in your browser or on your device"
            head={['Name', 'Type', 'Purpose', 'Lifespan']}
            rows={[
              ['Session cookie', 'Cookie', 'Keeps you signed in and protects against cross-site request forgery', 'Until you sign out or close the browser'],
              ['Theme preference', 'Local storage', 'Remembers light or dark mode between visits', 'Until you clear it'],
              ['Dashboard filters and sort order', 'Local storage', 'Remembers how you last sorted your orders', 'Until you clear it'],
              ['Support widget dismissal', 'Local storage', 'Stops the help prompt reappearing on every page', 'Until you clear it'],
              ['Error reporting identifier', 'Cookie', 'Groups repeated front-end errors for investigation', '30 days'],
            ]}
          />
          <P>
            There are no advertising cookies, no third-party tracking pixels, and no cross-site
            retargeting on this site. We do not use cookies to build a profile of you for marketing.
          </P>
        </Section>

        <Section
          id="how-we-share"
          eyebrow="05"
          title="How we share data"
          description="We share with a small number of processors, each for one specific purpose. We do not sell data to anyone."
        >
          <TermTable
            caption="Processors and recipients"
            head={['Recipient category', 'What they receive', 'Why']}
            rows={[
              [
                'Payment processor',
                <>Order amount, payment method type, processor transaction ID, and your name and email</>,
                'To capture the payment, issue refunds and settle disputes',
              ],
              [
                'Payout and banking partner',
                'Bank account number, account holder name, IFSC or UPI ID, and transfer amount',
                'To pay you and to verify the account belongs to you',
              ],
              [
                'Cloud hosting provider',
                <>Application data, uploaded files, and account records, stored on servers</>,
                'To run the platform and keep your storefront online',
              ],
              [
                'Database and file storage provider',
                'Account records, order records, product files and images',
                'To store the platform’s data durably and back it up',
              ],
              [
                'Email delivery provider',
                <>Your email address, name and the content of the message</>,
                'To send verification, receipts, booking reminders and notices',
              ],
              [
                'Error monitoring and analytics',
                'Stack traces, page paths and pseudonymous session identifiers',
                'To find and fix faults',
              ],
              [
                'Professional advisers',
                'Relevant records',
                'For audit, tax advice or legal representation',
              ],
            ]}
          />
          <Callout tone="note" title="A creator sees only their own buyers">
            If you sell on PayPage, you can see the name and email address of buyers who purchased from
            you, for the purpose of delivering that order. You cannot search, export or browse any
            other buyer on the platform.
          </Callout>
          <P>
            We also disclose data where we are legally required to — to a court, to a law enforcement
            agency, or to a payment processor following a lawful instruction. We assess every request
            for validity and narrowness, and we notify the affected person unless we are prohibited from
            doing so.
          </P>
        </Section>

        <Section
          id="what-we-never-do"
          eyebrow="06"
          title="What we never do"
          description="A short list, and one we intend to keep short."
        >
          <BulletList
            items={[
              'We never sell your personal data. Not to advertisers, not to data brokers, not to anyone.',
              'We never run advertising or behavioural tracking pixels on our own pages.',
              'We never share your product files with any buyer who has not paid for them.',
              'We never sell a buyer’s contact details to the creator whose product they bought from.',
              'We never train models on creator content or buyer data.',
              'We never ask you to send us a password, a card number or an OTP.',
            ]}
          />
        </Section>

        <Section
          id="retention"
          eyebrow="07"
          title="How long we keep data"
          description="We keep data for as long as it is needed to run the account, and then for as long as the law requires the record."
        >
          <TermTable
            caption="Retention periods"
            head={['Data category', 'Kept for', 'Why']}
            rows={[
              ['Account profile and credentials', 'Life of the account, then 12 months', 'To run the account and allow a mistaken closure to be undone'],
              ['Product files and listing content', 'Life of the listing, then deleted within 30 days', 'No reason to keep a creator’s files after they are removed'],
              ['Storefront and avatar images', 'Life of the account, then deleted within 30 days', 'Same'],
              ['Order, payment and settlement records', '8 years', 'Tax, accounting and statutory record-keeping'],
              ['Payout and bank verification records', '8 years', 'Audit and fraud prevention'],
              ['Support conversations', '24 months', 'To resolve repeats and improve answers'],
              ['Server and security logs', '90 days', 'Incident investigation, then routine deletion'],
              ['Backups', 'Rolling 30 days', 'Disaster recovery; overwritten on a cycle'],
              ['Abuse and enforcement records', '3 years', 'To defend the action taken'],
              ['Product analytics and session records', '14 months', 'Product improvement and capacity planning'],
            ]}
          />
          <P>
            When a period ends, data is deleted or anonymised so it can no longer be linked back to
            you. Records we must keep for law — orders and payouts — are stored separately and are not
            used for any other purpose.
          </P>
        </Section>

        <Section
          id="security"
          eyebrow="08"
          title="Security measures"
          description="The short version of a longer page. The full detail lives on our security page."
        >
          <BulletList
            items={[
              <>Encryption in transit on every request, and encryption at rest for databases and stored files.</>,
              'Row-level access controls, so a support agent sees only what they need to answer a ticket.',
              'Passwords are hashed with a slow, salted algorithm and are never readable by us or anyone else.',
              'Session tokens are rotated on sign-in and revoked on sign-out.',
              'Uploaded files are served through short-lived signed links rather than public URLs.',
              'Backups are encrypted and tested for restore.',
              'We run dependency, access and vulnerability reviews on a schedule, not only after an incident.',
            ]}
          />
          <Callout tone="warning" title="No system is perfectly secure">
            You protect your side by using a unique password, not sharing your login, and telling us
            immediately if something looks wrong. We will never ask for your password — treat any
            request for it as fraud.
          </Callout>
          <P>
            Read the full{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href="/security">Security & Compliance</a> page for how
            we handle access, encryption and reporting.
          </P>
        </Section>

        <Section
          id="your-rights"
          eyebrow="09"
          title="Your rights and how to exercise them"
          description="You can ask for any of the following at any time. We do not charge for it, and we do not require you to explain yourself."
        >
          <TermTable
            head={['Right', 'What it means here', 'How long we take']}
            rows={[
              ['Access', 'A copy of the personal data we hold about you, in a readable format', '30 days'],
              ['Correction', 'Fix anything inaccurate — most of it you can fix yourself in settings', '30 days, or immediately if you edit it'],
              ['Erasure', 'Delete your account and personal data, subject to records we must keep', '30 days'],
              ['Portability', 'Your listings, orders and earnings exported as CSV or JSON', '30 days'],
              ['Withdraw consent', 'Stop optional marketing or an optional processing activity', '7 days'],
              ['Nominate someone', 'Authorise another person to exercise your rights on your behalf', 'As per the nomination'],
              ['Grievance redressal', 'Complain about how we handled your data, with a response in writing', 'Acknowledged in 48 hours, resolved in 30 days'],
            ]}
          />
          <Callout tone="note" title="How to make a request">
            Email <a className="font-medium text-foreground underline underline-offset-2" href="mailto:paypageapp@yahoo.com?subject=Data%20privacy%20request">paypageapp@yahoo.com</a> from the email on your account with the
            subject line “Data privacy request”. Tell us which right you are exercising and include
            your account email. We acknowledge within 48 hours, confirm what we can action without
            further questions, and complete the request within 30 days. If we need to verify your
            identity first, we will tell you exactly what we need — we will never ask for your
            password. If we refuse a request, we will explain why in writing and how to escalate.
          </Callout>
          <P>
            You do not need to buy anything or create an account to make a request. A buyer who
            purchased without an account can make one by using the email address used at checkout.
          </P>
        </Section>

        <Section
          id="grievance-officer"
          eyebrow="10"
          title="Grievance officer and response timelines"
          description="One person is accountable for data grievances. Here is what we commit to."
        >
          <KeyValueList
            items={[
              { term: 'Grievance officer', description: 'The PayPage founder’s office acts as the data grievance point of contact.' },
              { term: 'Acknowledgement', description: 'Within 48 hours of receiving a request, from a person and not an autoresponder.' },
              { term: 'Resolution', description: 'Within 30 days. If a genuine delay exists, you get a written explanation and a firm date.' },
              { term: 'Appeal', description: 'If you disagree with our answer, reply to the same thread and it goes to a reviewer who was not involved the first time.' },
              { term: 'Regulatory escalation', description: 'If we cannot resolve it, we will cooperate fully with a complaint made to the Data Protection Board of India.' },
            ]}
          />
          <P>
            We do not require you to approach us through a lawyer, and we do not treat a data request
            as a complaint unless you tell us it is one.
          </P>
        </Section>

        <Section
          id="childrens-privacy"
          eyebrow="11"
          title="Children’s privacy"
          description="PayPage is not for under-18s, and we do not knowingly collect data from them."
        >
          <BulletList
            items={[
              'You must be 18 or over to hold a seller account, and no one under 18 may operate a creator account on someone’s behalf.',
              'Buyers must be 18 or over for age-restricted products and sessions. Where a listing is not age-restricted, we still ask buyers to confirm they are 18 or over at checkout.',
              'We do not knowingly collect personal data directly from a child. If you believe a child has created an account or bought something, write to us and we will delete it.',
              'We do not use behavioural advertising, so we do not build profiles of minors.',
              'We never ask a child for payment or contact details outside the checkout that Razorpay runs.',
            ]}
          />
        </Section>

        <Section
          id="cookie-preferences"
          eyebrow="12"
          title="Controlling cookies and storage"
          description="You control what stays on your device. Nothing here is required for the site to work, except the session cookie."
        >
          <BulletList
            items={[
              'Theme, filter and dismissal preferences are local storage. Clearing site data removes them and resets the site to defaults.',
              'The session cookie is required. Blocking it means you cannot sign in, and checkout will not complete.',
              'Analytics and error reporting are limited to pseudonymous identifiers and can be blocked without loss of function.',
              'Your browser can block or delete cookies at any time. No tool is required from us to revoke our own use.',
            ]}
          />
        </Section>

        <Section
          id="international-transfers"
          eyebrow="13"
          title="International transfers"
          description="We are built for India. Some of our processors run infrastructure outside India, and we handle that deliberately."
        >
          <BulletList
            items={[
              'Our primary hosting, storage and backup infrastructure is located in India.',
              'Where a processor stores data outside India, the transfer is covered by contractual safeguards and limited to the purpose that processor was engaged for.',
              'We do not offer the platform to individuals outside India, so we do not run bulk transfers of Indian user data abroad.',
              'If we change where primary data is stored, we will update this policy and notify creators before the change takes effect.',
            ]}
          />
        </Section>

        <Section
          id="policy-changes"
          eyebrow="14"
          title="Changes to this policy"
          description="We will not change this policy and leave it quietly on the page."
        >
          <NumberedList
            items={[
              'The last-updated date at the top of this page always tells you which version applies.',
              'A change that affects what we collect or how we use it is notified by email to every account before it takes effect, with at least 30 days notice.',
              'A change that expands your rights is published with no notice period and applies immediately.',
              'You can ask us for any previous version at any time by writing to paypageapp@yahoo.com.',
              'If you do not accept a material change, you can close your account and have your data deleted under section 09.',
            ]}
          />
        </Section>

        <Section
          id="privacy-contact"
          eyebrow="15"
          title="Contact"
          description="For access, correction, deletion, a grievance, or a question about anything on this page."
        >
          <FaqList
            items={[
              {
                question: 'Do you hold my bank account details?',
                answer:
                  'We hold the account number, account holder name and IFSC or UPI identifier you provide, because we need them to pay you. We never hold your account password, OTP or banking credentials.',
              },
              {
                question: 'Can I see who bought my product?',
                answer:
                  'Yes — the name and email address of buyers who purchased from you, for delivering and supporting that order. You cannot search or export buyers of other creators.',
              },
              {
                question: 'Can I get my data if I never made an account?',
                answer:
                  'Yes. Write to paypageapp@yahoo.com from the email address used at checkout and tell us the order reference. We will confirm the order before releasing any detail.',
              },
              {
                question: 'Do you sell my data?',
                answer:
                  'No. There is no mechanism in our systems to sell personal data, and no advertising tracking on any of our pages.',
              },
            ]}
          />
          <P>
            Write to{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href="mailto:paypageapp@yahoo.com?subject=Privacy%20question">paypageapp@yahoo.com</a> with the subject line
            “Privacy request” or “Privacy question”, or use the contact form. Everything on this page
            reaches the same small team.
          </P>
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Security & Compliance',
                description: 'Encryption, access control and incident response.',
                to: '/security',
                icon: Lock,
              },
              {
                title: 'What we collect, at a glance',
                description: 'The retention table from section 07.',
                to: '/security',
                icon: Database,
              },
              {
                title: 'Acceptable Use Policy',
                description: 'Data protection duties that fall on creators.',
                to: '/acceptable-use',
                icon: EyeOff,
              },
              {
                title: 'Contact Us',
                description: 'The same inbox, if you prefer a form.',
                to: '/contact',
                icon: Mail,
              },
              {
                title: 'Verification and KYC',
                description: 'Why we ask for identity documents.',
                to: '/trust-safety',
                icon: UserCheck,
              },
              {
                title: 'Your browser and storage',
                description: 'The cookie list from section 04.',
                to: '/security',
                icon: Cookie,
              },
            ]}
          />
        </Section>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Fingerprint aria-hidden="true" className="size-3.5" />
            We do not sell your data.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Globe aria-hidden="true" className="size-3.5" />
            Infrastructure primarily in India.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Database aria-hidden="true" className="size-3.5" />
            Files up to {Math.round(PRODUCT_FILE_MAX_BYTES / (1024 * 1024))} MB, avatars up to{' '}
            {Math.round(AVATAR_MAX_BYTES / (1024 * 1024))} MB.
          </span>
        </div>
      </div>
    </LegalShell>
  )
}