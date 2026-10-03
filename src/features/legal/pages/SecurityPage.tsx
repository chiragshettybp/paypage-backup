import { useNavigate } from 'react-router-dom'
import {
  Banknote,
  CloudCog,
  DatabaseBackup,
  Eye,
  FileCheck,
  Fingerprint,
  HardDrive,
  KeyRound,
  LifeBuoy,
  Lock,
  Scale,
  ScrollText,
  Server,
  ShieldCheck,
  Siren,
  Terminal,
  Timer,
  TriangleAlert,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react'
import { APP_NAME, MIN_WITHDRAWAL } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CtaBanner,
  FaqList,
  FeatureGrid,
  KeyValueList,
  Lede,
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
  { id: 'scope', label: 'What we hold' },
  { id: 'payments', label: 'Card data' },
  { id: 'encryption', label: 'Encryption' },
  { id: 'access', label: 'Access control' },
  { id: 'downloads', label: 'Download links' },
  { id: 'secrets', label: 'Secrets' },
  { id: 'audit', label: 'Audit log' },
  { id: 'backups', label: 'Backups' },
  { id: 'vulnerabilities', label: 'Vulnerabilities' },
  { id: 'disclosure', label: 'Disclosure' },
  { id: 'incidents', label: 'Incidents' },
  { id: 'compliance', label: 'Compliance status' },
  { id: 'faq', label: 'FAQ' },
]

export function SecurityPage() {
  const navigate = useNavigate()

  return (
    <LegalShell
      eyebrow="Trust"
      title="Security & Compliance"
      description={
        <>
          This page describes what {APP_NAME} actually does, in the order a security reviewer would
          ask about it. Where a control is planned rather than shipped, it says planned. Where a
          responsibility sits with our payment partner, it says so instead of borrowing their
          certification.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Features', description: 'What creators get on PayPage', to: '/features' }}
      next={{ title: 'Status & Uptime', description: 'Live component health and incidents', to: '/status' }}
    >
      <div className="space-y-12">
        <Section
          id="scope"
          eyebrow="01"
          title="What we hold, and what we deliberately do not"
          description="Security controls only make sense once you know what is actually in the system. Here is the complete list of the categories of data a PayPage account creates."
        >
          <Lede>
            {APP_NAME} holds four kinds of sensitive data: money, files, identity and other people’s
            contact details. Everything below this section is about those four.
          </Lede>
          <BulletList
            items={[
              'Creator identity: email address, display name, handle, avatar, bio and social links.',
              <>
                Payout details: account holder name, account number and IFSC code, used only to move
                money to you.
              </>,
              'Catalogue content: product titles, descriptions, thumbnails and the files you upload for delivery.',
              'Availability: the session slots you publish and the bookings taken against them, which include buyer names and email addresses.',
              'Transaction records: order amounts, fees, net amounts, processor references, refunds and ledger entries.',
              <>Admin activity: which privileged action ran, when, on which record, and what changed.</>,
            ]}
          />
          <Callout tone="note" title="Two things we never hold">
            We never hold a card number, an expiry date or a CVV, because those fields are entered
            into our payment partner’s page and never reach our servers. And we never hold your
            Instagram password, because we have no reason to ask for it and no place to store it.
          </Callout>
        </Section>

        <Section
          id="payments"
          eyebrow="02"
          title="Card data never reaches us"
          description="Checkout is hosted by Razorpay and loaded directly from Razorpay. This is the single most important architectural decision on this page, and everything else about payment security follows from it."
        >
          <P>
            A buyer’s card number, expiry date and CVV are typed into a form inside Razorpay’s own
            secure frame. Those values are never posted to {APP_NAME}, never written to our database,
            and never present in our logs. What returns to us is a reference, an amount and a
            signature.
          </P>
          <TermTable
            caption="Payment controls"
            head={['Control', 'How it works']}
            rows={[
              [
                'PCI DSS scope',
                <>SAQ-A. Because no card data touches our servers, our storage or our logs, the smallest eligible self-assessment applies to us and the full assessment sits with Razorpay as the processor.</>,
              ],
              [
                'Who holds the card data',
                'Razorpay, our payment processor and acquiring partner.',
              ],
              [
                'How a payment is confirmed',
                <>Razorpay signs each payment. We verify that signature server-side before an order is marked paid. A browser telling us “paid” is never enough.</>,
              ],
              [
                'What we store about a payment',
                'The order id, processor payment reference, amount, currency and status. Enough to reconcile and to answer a dispute, and nothing beyond it.',
              ],
              [
                'Failed or abandoned payments',
                'Recorded as failed with the processor’s reason code. No card detail from a failed attempt is retained.',
              ],
              [
                'Duplicate checkout attempts',
                'Each checkout carries an idempotency key, so a double-tap or a retried request cannot create a second order or a second charge.',
              ],
              [
                'Evidence for your own file',
                <>Razorpay publishes its PCI DSS attestation. You can request their current Attestation of Compliance directly from them.</>,
              ],
            ]}
          />
          <Callout tone="info" title="What this means for you as a seller">
            You never handle card data, so you never inherit card-handling obligations from running a
            storefront here. Your own obligations are the ones that come from being the seller: tax,
            consumer protection and knowing what you are allowed to sell.
          </Callout>
        </Section>

        <Section
          id="encryption"
          eyebrow="03"
          title="Encryption at rest and in transit"
        >
          <BulletList
            items={[
              'TLS 1.2 or higher for every request to the application, the API and the database. Older protocol versions are refused rather than downgraded.',
              'HSTS is set on public responses, so browsers will not fall back to a plaintext connection even if a network tries to intervene.',
              'AES-256 at rest for database volumes, file storage and every backup we keep.',
              'Product files, avatars and storefront images live in private buckets. Encryption at rest there is the storage provider’s default, not a setting we toggle on and forget.',
              'Payout details and buyer contact details sit in the same encrypted database as everything else — there is no second, quieter store.',
              'Backups are encrypted with the same controls as live data, so a backup on disk is not a weaker copy of the system.',
            ]}
          />
          <Callout tone="note" title="Encryption is the floor, not the ceiling">
            Encryption at rest protects a stolen disk. It does very little about a live session
            belonging to someone who should not have one, which is why access control below does most
            of the real work.
          </Callout>
        </Section>

        <Section
          id="access"
          eyebrow="04"
          title="Who can reach what"
          description="Row-level access control is enforced in the database rather than only in application code. A bug in a query cannot widen a permission, because the permission is not held by the query."
        >
          <P>
            Every table holding a creator’s data carries policies keyed to the authenticated user id.
            Reads are scoped to the signed-in creator or to an administrator. Writes are scoped the same
            way, with the row check repeated on write so a crafted request cannot create a row owned by
            somebody else.
          </P>
          <SubSection title="Creator access">
            <BulletList
              items={[
                'A creator reads and writes only their own products, sessions, slots, orders, bookings, ledger entries and withdrawals.',
                'Storefront reads are limited to published, visible content and never expose storage paths, payout details or buyer contact information.',
                'A creator cannot buy their own product or book their own session — the checkout action is disabled on your own listings.',
                'Signing out invalidates the session immediately, and the dashboard is not reachable without one.',
              ]}
            />
          </SubSection>
          <SubSection title="Administrator access">
            <BulletList
              items={[
                <>Administration is a separate role. Entry to the admin surface is protected by a six-digit PIN that must be re-entered before any money-moving or governance action.</>,
                <>
                  A verified PIN session expires after a configurable window, 10 minutes by default, and
                  expiry is checked again before the action runs rather than only at unlock.
                </>,
                'PIN entry is rate limited, and repeated failures lock the prompt before a short code could be guessed.',
                'Recent PIN values cannot be reused, and the underlying signing key can be rotated without touching a single creator account.',
                'The PIN exists to make privileged actions deliberate. It is a shared secret by design and is not a substitute for per-person hardware keys — see the compliance table for where that work sits.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="We will not pretend a PIN is a second factor">
            A single shared PIN protects against mistakes and casual curiosity, not against a determined
            insider. Anything that would need per-administrator multi-factor authentication to be fully
            defensible is listed as in progress rather than presented as done.
          </Callout>
        </Section>

        <Section
          id="downloads"
          eyebrow="05"
          title="Signed download links with a short life"
          description="A product file has no permanent address. Every download mints a new, single-purpose, short-lived link."
        >
          <NumberedList
            items={[
              'The buyer clicks Download on their receipt page or in their order history.',
              <>We check the session, the order and the order status before anything else happens.</>,
              'If the order is paid, a signed URL is generated for that one file and that one buyer.',
              'The URL is valid for five minutes and for nothing else.',
              'After five minutes it stops working whether or not it was used. The buyer clicks again and a new one is issued.',
            ]}
          />
          <Callout tone="info" title="The storage path never reaches the browser">
            The signed URL points at a generated token, not at the underlying object. A buyer cannot
            save the path, replay it later, or strip a query string to make it permanent.
          </Callout>
          <P>
            This is also why we cannot offer a “share this download with a friend” button for buyers.
            The link is a function of the order, not of the file, and a forwarded copy stops working
            within minutes.
          </P>
        </Section>

        <Section
          id="secrets"
          eyebrow="06"
          title="Secrets, keys and privileged database access"
        >
          <BulletList
            items={[
              'API keys, service-role keys and signing secrets live in the hosting provider’s secret store. They are not environment files committed to the repository and not values pasted into a dashboard.',
              'Key rotation is a written procedure rather than an improvisation, and rotations are logged as admin actions so a change of key is never invisible.',
              'Secrets are excluded from logs. Request logs record method, path and status — not authorization headers, not request bodies, not query values that could carry an identifier.',
              'No production database is reachable from a developer machine. Administrative database access happens inside an audited session, not over a shared connection.',
              <>The admin PIN is stored salted and hashed, recent values cannot be reused, and the signing key behind it can be rotated independently.</>,
              'Credential scanning runs over the repository and its history, so a key that was committed and later removed is still found.',
            ]}
          />
        </Section>

        <Section
          id="audit"
          eyebrow="07"
          title="Audit logging of privileged actions"
          description="Every privileged write goes through a server-side function that records who did it, when, on what, and what changed."
        >
          <TermTable
            caption="What is logged"
            head={['Group', 'Examples']}
            rows={[
              [
                'Money',
                'Payment captures, refunds, booking confirmations, cancellations and completions, withdrawal approvals, rejections and completions, balance adjustments, resolved reconciliation findings, platform setting updates',
              ],
              [
                'Governance',
                'Account suspensions and restorations, account role changes, storefront visibility changes, AutoDM approvals and rejections',
              ],
              [
                'Catalogue moderation',
                'Products and sessions taken down or restored',
              ],
              [
                'Security',
                'PIN set, PIN verified, failed PIN entry, rate-limit triggered, PIN signing key rotated',
              ],
              [
                'Storefronts and themes',
                'Theme creation, save, duplication, publication and status changes',
              ],
            ]}
          />
          <P>
            An entry carries the actor, a timestamp, the target record and the before and after values.
            Entries are append-only: an administrator can read the log and cannot edit or delete a line
            of it. If we ever have to correct a balance by hand, that correction is signed, attributed
            and in the log before it moves any money.
          </P>
          <Callout tone="note" title="Why this matters to you as a seller">
            If a dispute ever turns into an argument, the audit log is the shared record. It shows
            which side acted, when, and with what result — which is a far better position than a
            support inbox and a good memory.
          </Callout>
        </Section>

        <Section
          id="backups"
          eyebrow="08"
          title="Backups, recovery and rehearsing both"
          description="A backup nobody has restored is a guess. The recovery numbers below are only meaningful because we test them."
        >
          <TermTable
            caption="Recovery objectives"
            head={['Measure', 'Target']}
            rows={[
              [
                'Recovery point objective (RPO)',
                '15 minutes — the longest window in which a committed transaction could be lost',
              ],
              ['Recovery time objective (RTO)', '4 hours for a full service restore'],
              ['Backup method', 'Continuous log shipping plus nightly snapshots'],
              ['Snapshot retention', '35 days'],
              ['Restore rehearsal', 'A full restore is rehearsed quarterly, on non-production infrastructure'],
              ['Backup encryption', 'Same controls as live data, same access restrictions'],
              ['Withdrawal safety', <>Balances and ledger entries are reconciled nightly; a discrepancy becomes a tracked finding rather than a silent drift.</>],
            ]}
          />
          <FeatureGrid
            items={[
              {
                title: 'Money is reconciled, not trusted',
                description:
                  'A nightly job compares captured payments, refunds, fees and ledger entries. A mismatch is raised as a finding that an administrator has to resolve, and the creator’s dashboard says a check is in progress rather than showing a number that may move.',
                icon: Scale,
              },
              {
                title: 'Backups are restorable',
                description:
                  'The quarterly rehearsal restores a full copy onto isolated infrastructure and compares it against live expectations. A backup that has never been restored has never been tested.',
                icon: DatabaseBackup,
              },
            ]}
          />
        </Section>

        <Section
          id="vulnerabilities"
          eyebrow="09"
          title="Vulnerability management"
        >
          <BulletList
            items={[
              'Dependency and container scanning runs on every build. A known critical advisory blocks the release rather than being filed as a ticket for later.',
              'Secret scanning runs against the repository and its full history, so a credential that was committed and later removed is still found.',
              'Static analysis covers the database layer, including policy definitions, because row-level security is our main access boundary and a broken policy is a total access failure.',
              'Security-relevant changes get a second reviewer. Anything touching access control, money movement or file delivery is not merged on a single approval.',
              <>
                Session lifetimes and download link lifetimes are deliberately short, to shrink the
                window if a credential or a link is ever stolen.
              </>,
              'Dependencies that reach end of support are replaced on a schedule rather than when they start failing.',
            ]}
          />
          <Callout tone="note" title="What we have not done yet">
            We do not currently run an external penetration test on a fixed annual cadence, and we do
            not run a public bug bounty. Both are planned. Both are listed as planned in the table
            below rather than implied here, and we will move them to done only when a report exists.
          </Callout>
        </Section>

        <Section
          id="disclosure"
          eyebrow="10"
          title="Responsible disclosure"
          description="If you have found a security problem, we want to hear about it and we will not treat it as an attack. Reports are handled by email so we can respond even when the report concerns the website itself."
        >
          <Callout
            tone="warning"
            title="What we need from you, and what you get from us"
          >
            <span className="block space-y-2">
              <span className="block">
                Please give us a reasonable window to ship a fix before disclosing publicly — 90 days
                from our acknowledgement, or sooner if a fix is ready. If you get in first, tell us and
                we will hold the date.
              </span>
              <span className="block">
                In return: we acknowledge every report, keep you updated while we work, credit you in
                the release note unless you would rather we did not, and we do not pursue legal action
                against good-faith research that respects user data and our infrastructure.
              </span>
              <span className="block">
                Please do not access other people’s data, do not run automated scanners against
                production endpoints, and do not test through social engineering or denial-of-service
                methods.
              </span>
            </span>
          </Callout>
          <KeyValueList
            items={[
              {
                term: 'Security contact',
                description: (
                  <>
                    <a
                      className="font-medium text-foreground underline underline-offset-2"
                      href="mailto:paypageapp@yahoo.com?subject=Security%20report"
                    >
                      paypageapp@yahoo.com
                    </a>{' '}
                    with “Security report” in the subject line.
                  </>
                ),
              },
              { term: 'Acknowledgement', description: 'Within 2 business days of receipt.' },
              {
                term: 'Triage outcome',
                description: 'Within 5 business days: a severity rating, whether we accept it, and a decision to fix.',
              },
              { term: 'Critical issue fix target', description: '48 hours from confirmed triage.' },
              { term: 'High severity fix target', description: '14 days from confirmed triage.' },
              {
                term: 'Out of scope',
                description:
                  'Social engineering, denial of service, missing hardening headers with no demonstrated impact, and automated scanner output with no working proof of concept. Say so and we will still take a look if you think otherwise.',
              },
              {
                term: 'Safe harbour',
                description:
                  'Good-faith research that avoids privacy harm and service disruption is authorised. We will not pursue action against researchers who follow the rules above.',
              },
            ]}
          />
          <P>
            <TriangleAlert aria-hidden="true" className="mr-1.5 inline size-3.5 align-text-bottom" />
            For anything involving money currently moving, email first and mark the subject URGENT
            rather than waiting for a reply on the general queue.
          </P>
        </Section>

        <Section
          id="incidents"
          eyebrow="11"
          title="Incident response"
          description="We keep a short written plan and rehearse it. If money, files or an account are at risk, this is the order things happen in."
        >
          <NumberedList
            items={[
              <>Triage. Severity is set within 15 minutes of confirmation, and anything involving money or file exposure is treated as critical by default rather than by judgement in the moment.</>,
              <>Contain. Revoke the affected access, rotate the key, or hide the storefront or listing — whichever is fastest and reversible.</>,
              'Preserve. Logs, audit entries and payment records are left intact before anything is changed, because the record is what makes the rest possible.',
              'Communicate. Affected creators and buyers are told what happened in plain language, along with what we are doing about it now.',
              'Notify. Where the law or our payment partner requires notification, we notify inside the required window rather than after our own investigation finishes.',
              'Review. A written post-incident review is completed within 10 business days and the corrective actions are tracked to completion.',
            ]}
          />
          <FeatureGrid
            items={[
              {
                title: 'Live service health is public',
                description:
                  'Component status and every incident are published on our status page, including the ones we caused and the ones that resolved themselves.',
                icon: Siren,
              },
              {
                title: 'You hear it from us first',
                description:
                  'Incidents that affect data or money are emailed to the people affected. You should not have to read about it on a status page first.',
                icon: LifeBuoy,
              },
              {
                title: 'The review is written down',
                description:
                  'A post-incident review records the timeline, the contributing factors and the specific fixes, and it drives the roadmap rather than disappearing into a channel.',
                icon: FileCheck,
              },
            ]}
          />
        </Section>

        <Section
          id="compliance"
          eyebrow="12"
          title="Compliance status, stated honestly"
          description="The table below is the whole picture. We have not claimed a certification we do not hold, and we have not implied one by omission."
        >
          <TermTable
            caption="Where each control stands, 3 October 2026"
            head={['Control', 'Status', 'Detail']}
            rows={[
              [
                'PCI DSS (SAQ-A scope)',
                'In place via our processor',
                <>Checkout runs on Razorpay’s hosted page. No cardholder data reaches {APP_NAME}, so the reduced self-assessment applies to us and the full assessment sits with Razorpay.</>,
              ],
              [
                'Encryption in transit',
                'In place',
                'TLS 1.2 or higher enforced, with HSTS on public responses.',
              ],
              [
                'Encryption at rest',
                'In place',
                'AES-256 for the database, file storage and all backups.',
              ],
              [
                'Row-level access control',
                'In place',
                'Policies keyed to the authenticated user id on every creator-data table, with row checks repeated on write.',
              ],
              [
                'Signed download URLs',
                'In place',
                'Per-click links with a five-minute expiry and no exposed storage path.',
              ],
              [
                'Audit logging',
                'In place',
                'Append-only log of money, governance, catalogue, theme and security actions.',
              ],
              [
                'Administrator multi-factor authentication',
                'Partial',
                <>A verified PIN gates privileged actions and expires after 10 minutes by default. Per-administrator multi-factor authentication is in progress.</>,
              ],
              [
                'Data residency',
                'In place',
                'Primary application, database and file storage run in Indian regions. Payment processing and settlement are handled by Razorpay in India.',
              ],
              [
                'Independent penetration test',
                'Planned',
                <>No external test has been carried out. One is scheduled; we will publish the summary when it exists.</>,
              ],
              [
                'Public bug bounty',
                'Planned',
                'Not running. The disclosure policy above is what exists today.',
              ],
              [
                'SOC 2 Type II',
                'Planned',
                'Not started. We hold no SOC 2 report and will not describe ourselves as SOC 2 compliant until a Type I and a Type II period are complete.',
              ],
              [
                'ISO 27001',
                'Planned',
                'Not started and not yet scoped. The controls on this page are a reasonable foundation, not an accredited management system.',
              ],
              [
                'Data processing agreement and retention schedule',
                'In progress',
                'A formal DPA and a published retention schedule are being drafted. Until they are published, the Privacy Policy governs what we keep and for how long.',
              ],
              [
                'Tax and statutory reporting',
                'Handled by our payment partner',
                'Payment records, settlement reports and tax documentation for collected amounts are produced by Razorpay and provided to us and to creators.',
              ],
            ]}
          />
          <Callout tone="info" title="Why the honest table is the useful one">
            A vendor claiming every certification at launch is either lying or has not built
            anything. If you need a specific attestation for your own compliance file — a SOC 2 report,
            a pen-test summary, a DPIA — ask us and we will say whether it exists. If it does not, we
            will say that too, and we will tell you what we can provide instead.
          </Callout>
        </Section>

        <Section id="faq" eyebrow="13" title="Frequently asked questions">
          <FaqList
            items={[
              {
                question: 'Do you store my card details?',
                answer:
                  'No, and not as a policy choice we could change later either. Card details are entered into Razorpay’s hosted checkout and never reach our servers or our database. What we store is a payment reference, an amount and a status.',
              },
              {
                question: 'Are you PCI DSS compliant?',
                answer:
                  'Our checkout keeps us inside SAQ-A scope, which is the reduced self-assessment available to merchants who never touch card data. We do not hold a Report on Compliance for the larger SAQ-D scope and we do not claim one. Razorpay’s attestation is available from Razorpay.',
              },
              {
                question: 'Has PayPage been penetration tested?',
                answer:
                  'Not by an external firm on a recurring cadence yet. It is planned, it is listed as planned on this page, and we will publish a summary when it happens. In the meantime the controls that matter most — short link lifetimes, database-enforced row security, rate-limited admin access — are all in place.',
              },
              {
                question: 'Is my payout bank account number encrypted?',
                answer:
                  'Yes, at rest with the rest of the database, and never returned to client-side code or included in any public response. It is read only when a payout is being created or approved, and the platform stores only the account holder name, account number and IFSC code.',
              },
              {
                question: 'Can an administrator see my earnings and payout details?',
                answer:
                  'Yes. Administrators can see the finance records needed to operate the platform, including payout details, and that is a deliberate operational necessity rather than an oversight. Every action that changes money or governance state is logged with the actor and timestamp. If you believe an administrator has acted outside the agreement, the audit log is the first place we look.',
              },
              {
                question: 'How long do you keep my data?',
                answer:
                  'Transaction and payout records are retained for the period Indian tax and accounting law requires. Product files stay in storage while they are attached to a live listing and are removed when you delete the listing. A written retention schedule is being drafted and will be published rather than held internally.',
              },
              {
                question: 'How do I report a security issue?',
                answer:
                  'Email paypageapp@yahoo.com with “Security report” in the subject line. Include what you found, how to reproduce it, and the impact you believe it has. We acknowledge within 2 business days and triage within 5.',
              },
              {
                question: 'What happens if my account is compromised?',
                answer:
                  'Reset your password from the login screen immediately, then email us with the account email address. We can suspend a storefront, invalidate active sessions and review the audit log for privileged actions while we establish what happened.',
              },
            ]}
          />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Trust & Safety',
                description: 'How we handle abuse, fraud and content reports.',
                to: '/trust-safety',
                icon: ShieldCheck,
              },
              {
                title: 'Privacy Policy',
                description: 'What we collect, why, and how long we keep it.',
                to: '/privacy',
                icon: Eye,
              },
              {
                title: 'Status & Uptime',
                description: 'Component health and a log of past incidents.',
                to: '/status',
                icon: Server,
              },
              {
                title: 'Contact Us',
                description: 'Where to reach a human, including security reports.',
                to: '/contact',
                icon: LifeBuoy,
              },
              {
                title: 'Merchant Agreement',
                description: 'The contract you accept as a seller on PayPage.',
                to: '/merchant-agreement',
                icon: ScrollText,
              },
              {
                title: 'Help Center',
                description: 'Guides for getting paid and getting your file.',
                to: '/help',
                icon: LifeBuoy,
              },
            ]}
          />
        </Section>

        <Section title="The controls in one place">
          <FeatureGrid
            items={[
              {
                title: 'Encryption',
                description: 'TLS 1.2+ in transit, AES-256 at rest, and encrypted backups.',
                icon: Lock,
              },
              {
                title: 'Access control',
                description: 'Database-enforced row security on every creator-data table.',
                icon: Fingerprint,
              },
              {
                title: 'Key management',
                description: 'Secrets in a managed store, rotation as a logged procedure.',
                icon: KeyRound,
              },
              {
                title: 'Backup and storage',
                description: 'Continuous log shipping, 35 days of snapshots, quarterly restore drills.',
                icon: HardDrive,
              },
              {
                title: 'Auditability',
                description: 'Append-only logging of every privileged money, governance and security action.',
                icon: ScrollText,
              },
              {
                title: 'Operations',
                description: 'Nightly reconciliation, documented incident response, rehearsed quarterly.',
                icon: CloudCog,
              },
              {
                title: 'Engineering',
                description: 'Dependency, secret and policy scanning on every build, with a second reviewer on sensitive changes.',
                icon: Terminal,
              },
              {
                title: 'Money handling',
                description: <>Reservations are atomic, withdrawals settle from {MIN_WITHDRAWAL}, and refunds reverse the fee with the order.</>,
                icon: Wallet,
              },
              {
                title: 'Account access',
                description: 'Rate-limited PIN verification, short-lived unlock sessions, no reusable PINs.',
                icon: Users,
              },
              {
                title: 'Disclosure',
                description: 'A named security contact, published targets, and safe harbour for good-faith research.',
                icon: LifeBuoy,
              },
              {
                title: 'Maintenance',
                description: 'Unmaintained dependencies replaced on a schedule rather than on failure.',
                icon: Wrench,
              },
              {
                title: 'Escalation',
                description: <>Security concerns escalate straight into incident response — start at{' '}
                  <a
                    className="font-medium text-foreground underline underline-offset-2"
                    href="mailto:paypageapp@yahoo.com?subject=Security%20report"
                  >
                    paypageapp@yahoo.com
                  </a>
                  .
                </>,
                icon: Siren,
              },
            ]}
          />
          <p className="flex items-center gap-1.5 text-xs leading-5 text-muted">
            <Timer aria-hidden="true" className="size-3.5" />
            This page was last reviewed 3 October 2026. Anything marked planned is a statement of
            intent, not of delivery.
          </p>
        </Section>

        <CtaBanner
          title="Read the seller agreement before you publish"
          description="The Merchant Agreement sets out what PayPage owes you and what you owe us. It is four pages and there are no surprises in it."
          primary={{ label: 'Read the agreement', onPress: () => navigate('/merchant-agreement') }}
          secondary={{ label: 'See what we do not hold', onPress: () => navigate('/privacy') }}
        />

        <p className="flex items-center gap-1.5 text-xs leading-5 text-muted">
          <Banknote aria-hidden="true" className="size-3.5" />
          Payment security is provided by Razorpay. Statements on this page describe our own systems
          and our own controls, not theirs.
        </p>
      </div>
    </LegalShell>
  )
}
