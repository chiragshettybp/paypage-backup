import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CircleCheck, Cloudy, ShieldCheck } from 'lucide-react'
import { APP_NAME, CONTACT_EMAIL } from '../../../lib/constants'
import { StatusPill } from '../../../components/ui/StatusPill'
import {
  BulletList,
  Callout,
  FaqList,
  LegalShell,
  LinkCardGrid,
  P,
  Section,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'

const toc: TocItem[] = [
  { id: 'system-status', label: 'System status' },
  { id: 'components', label: 'Component status' },
  { id: 'uptime-history', label: 'Uptime history' },
  { id: 'incidents', label: 'Incident history' },
  { id: 'maintenance', label: 'Planned maintenance' },
  { id: 'reporting', label: 'Reporting an outage' },
  { id: 'measurement', label: 'Uptime measurement' },
  { id: 'subscribe', label: 'Subscribe to updates' },
  { id: 'related', label: 'Related resources' },
  { id: 'faq', label: 'FAQ' },
]

interface ComponentStatus {
  name: string
  status: 'green' | 'amber' | 'red'
  note: string
}

const STATUS_LABELS: Record<ComponentStatus['status'], string> = {
  green: 'Operational',
  amber: 'Degraded',
  red: 'Outage',
}

const componentStatuses: ComponentStatus[] = [
  {
    name: 'Storefront pages',
    status: 'green',
    note: 'All product pages and storefronts are serving correctly.',
  },
  {
    name: 'Checkout',
    status: 'green',
    note: 'Payments and order creation are operating as expected.',
  },
  {
    name: 'Webhooks',
    status: 'green',
    note: 'Payment and order webhooks are being delivered within normal latency.',
  },
  {
    name: 'Dashboard',
    status: 'amber',
    note: 'Slightly elevated API latency reported for earnings charts over the past hour.',
  },
  {
    name: 'File delivery',
    status: 'green',
    note: 'Download links and file delivery are functioning normally.',
  },
  {
    name: 'Payouts',
    status: 'green',
    note: 'Withdrawal initiation and payout processing are operating within targets.',
  },
  {
    name: 'Admin',
    status: 'green',
    note: 'A brief internal admin access issue this morning was resolved — see incident history.',
  },
]

const uptimeRows: ReactNode[][] = [
  ['Storefront pages', '99.98%', '99.99%', 'None in 90 days'],
  ['Checkout', '99.97%', '99.99%', 'None in 90 days'],
  ['Webhooks', '99.97%', '99.98%', 'None in 90 days'],
  ['Dashboard', '99.95%', '99.97%', 'None in 90 days'],
  ['File delivery', '99.98%', '99.99%', 'None in 90 days'],
  ['Payouts', '99.96%', '99.98%', 'None in 90 days'],
  ['Admin', '99.94%', '99.96%', '2 Oct 2026'],
]

export function StatusPage() {
  useNavigate()

  return (
    <LegalShell
      eyebrow="Platform"
      title="Status & Uptime"
      description={
        <>
          The live operational status of {APP_NAME}. This page shows current system health, recent
          incidents and our uptime targets. All data shown below is static and represents our
          rolling service objectives.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Security & Compliance', description: 'Our security practices', to: '/security' }}
      next={{ title: 'About PayPage', description: 'Our mission and story', to: '/about' }}
    >
      <div className="space-y-12">
        <Section
          id="system-status"
          eyebrow="01"
          title="System status"
          description="A high-level view of current platform availability."
        >
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill tone="green" label="All systems operational" size="md" />
            <p className="text-sm leading-6 text-muted">
              No active incidents at the moment. Response times are within normal range.
            </p>
          </div>
        </Section>

        <Section title="Key metrics">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card card-hover press-subtle p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">Uptime (last 90 days)</p>
              <p className="text-2xl font-bold leading-8 tracking-tight text-foreground">99.97%</p>
              <p className="text-xs leading-5 text-muted">Against a 99.95% target</p>
            </div>
            <div className="card card-hover press-subtle p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">Incidents (last 90 days)</p>
              <p className="text-2xl font-bold leading-8 tracking-tight text-foreground">1</p>
              <p className="text-xs leading-5 text-muted">Minor service disruption</p>
            </div>
            <div className="card card-hover press-subtle p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">Mean time to detect (MTTD)</p>
              <p className="text-2xl font-bold leading-8 tracking-tight text-foreground">18 min</p>
              <p className="text-xs leading-5 text-muted">Internal monitoring target</p>
            </div>
            <div className="card card-hover press-subtle p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">Mean time to resolve (MTTR)</p>
              <p className="text-2xl font-bold leading-8 tracking-tight text-foreground">42 min</p>
              <p className="text-xs leading-5 text-muted">Rolling 90-day average</p>
            </div>
          </div>
        </Section>

        <Section
          id="components"
          eyebrow="02"
          title="Component status"
          description="Status breakdown for each major platform subsystem."
        >
          <div className="card divide-y divide-separator overflow-hidden">
            {componentStatuses.map((component) => (
              <div
                key={component.name}
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 sm:px-6"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium leading-6 text-foreground">{component.name}</p>
                  <p className="text-sm leading-6 text-muted">{component.note}</p>
                </div>
                <StatusPill tone={component.status} label={STATUS_LABELS[component.status]} size="sm" />
              </div>
            ))}
          </div>
          <Callout tone="note" title="Status legend">
            <BulletList
              items={[
                'green: Operational with no known issues.',
                'amber: Degraded performance or partial functionality.',
                'red: Service outage affecting some or all users.',
              ]}
            />
          </Callout>
        </Section>

        <Section
          id="uptime-history"
          eyebrow="03"
          title="Uptime history"
          description="Availability over the last 90 and 30 days by component."
        >
          <TermTable
            caption="Availability by component"
            head={['Component', '90 days', '30 days', 'Last incident']}
            rows={uptimeRows}
          />
        </Section>

        <Section
          id="incidents"
          eyebrow="04"
          title="Incident history"
          description="Past service incidents with context on what happened and the fix applied."
        >
          <SubSection title="2 October 2026 — Admin access interruption">
            <BulletList
              items={[
                'Duration: 23 minutes (09:42 IST – 10:05 IST).',
                'Impact: Internal admin access temporarily unavailable for a subset of staff sessions; public storefront and checkout remained unaffected.',
                'What happened: A session token cache was rotated and briefly caused stale authentication entries.',
                'What we changed: Updated cache invalidation to ensure immediate propagation after rotation.',
              ]}
            />
          </SubSection>
          <SubSection title="18 August 2026 — Dashboard chart latency">
            <BulletList
              items={[
                'Duration: 47 minutes (14:12 IST – 14:59 IST).',
                'Impact: Earnings charts loaded slower than usual for some creators. Orders and payouts were unaffected.',
                'What happened: A scheduled analytics aggregation ran against a larger dataset than expected.',
                'What we changed: Optimised the aggregation query and added query result caching for chart endpoints.',
              ]}
            />
          </SubSection>
          <SubSection title="22 June 2026 — Webhook delivery delay">
            <BulletList
              items={[
                'Duration: 31 minutes (11:05 IST – 11:36 IST).',
                'Impact: Slight delay in webhook delivery for a small subset of orders. No data loss occurred.',
                'What happened: A message queue experienced backpressure during a traffic spike.',
                'What we changed: Increased queue throughput and added backpressure alerts with lower thresholds.',
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="maintenance"
          eyebrow="05"
          title="Planned maintenance"
          description="Upcoming maintenance windows will be posted here with advance notice."
        >
          <Callout tone="note" title="No planned maintenance">
            There are no scheduled maintenance windows at this time. If maintenance is planned, we will
            notify affected creators at least 24 hours in advance via email and update this page.
          </Callout>
        </Section>

        <Section
          id="reporting"
          eyebrow="06"
          title="Reporting an outage you are seeing"
          description="If you believe something is not working even when this page shows green, let us know."
        >
          <P>
            While we actively monitor the platform, we appreciate reports from users on the ground. If
            you are experiencing an issue, email {CONTACT_EMAIL} with the following details:
          </P>
          <BulletList
            items={[
              'The page or feature affected.',
              'When the issue started (including your timezone).',
              'What you expected versus what happened.',
              'Your browser, device and any error messages you see.',
            ]}
          />
        </Section>

        <Section
          id="measurement"
          eyebrow="07"
          title="What counts as an incident / uptime measurement"
          description="Our definition of uptime and incidents follows practical service level objectives."
        >
          <TermTable
            head={['Term', 'Definition']}
            rows={[
              [
                'Uptime',
                'Time the platform is available to users divided by total time, measured at the edge and from synthetic probes.',
              ],
              [
                'Incident',
                'An event that causes a material degradation or outage for paying users or buyers, confirmed via monitoring or user reports.',
              ],
              [
                'Degraded performance',
                'Response times exceed our p95 latency target for more than 10 consecutive minutes.',
              ],
              [
                'Planned maintenance',
                'Scheduled work with advance notice that is excluded from incident counts when communicated in advance.',
              ],
              [
                'Partial outage',
                'A subset of users or a non-critical feature is affected, but core checkout and product delivery remain functional.',
              ],
            ]}
          />
        </Section>

        <Section
          id="subscribe"
          eyebrow="08"
          title="Subscribe to updates"
          description="Stay informed about incidents and maintenance."
        >
          <Callout tone="note" title="No automated email subscribe yet">
            We do not currently have an automated status subscription. For status updates, check this
            page or contact us via {CONTACT_EMAIL}. We will add a proper subscription mechanism as
            the platform grows.
          </Callout>
        </Section>

        <Section id="related" eyebrow="09" title="Related resources">
          <LinkCardGrid
            items={[
              {
                title: 'Security & Compliance',
                description: 'How we protect your data and transactions.',
                to: '/security',
                icon: ShieldCheck,
              },
              {
                title: 'Help Center',
                description: 'Common questions and troubleshooting guides.',
                to: '/help',
                icon: CircleCheck,
              },
              {
                title: 'Contact Us',
                description: 'Reach out to our support team.',
                to: '/contact',
                icon: Cloudy,
              },
            ]}
          />
        </Section>

        <Section id="faq" eyebrow="10" title="Frequently asked questions">
          <FaqList
            items={[
              {
                question: 'How often is this page updated?',
                answer:
                  'We update this page as soon as an incident is confirmed, during resolution and after post-incident review. Uptime figures are reviewed monthly.',
              },
              {
                question: 'Do you publish post-incident reports?',
                answer:
                  'For significant incidents, we publish a brief post-incident summary in our incident history here, including root cause and the changes we made.',
              },
              {
                question: 'What is your uptime target?',
                answer:
                  'Our target is 99.95% uptime per calendar month. We aim to meet or exceed this across all core services.',
              },
              {
                question: 'Does planned maintenance count against uptime?',
                answer:
                  'No. Planned maintenance is excluded from uptime calculations when it is announced in advance on this page or via email to affected users.',
              },
              {
                question: 'Can I report an issue anonymously?',
                answer:
                  'You can email us without providing sensitive account details, though including order references helps us investigate faster.',
              },
            ]}
          />
        </Section>
      </div>
    </LegalShell>
  )
}
