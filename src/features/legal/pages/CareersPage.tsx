import { useNavigate } from 'react-router-dom'
import { Lightbulb, Mail, Users } from 'lucide-react'
import { APP_NAME, CONTACT_EMAIL } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CheckList,
  FaqList,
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
  { id: 'about', label: 'Why PayPage' },
  { id: 'facts', label: 'Quick facts' },
  { id: 'roles', label: 'Open roles' },
  { id: 'how-we-hire', label: 'How we hire' },
  { id: 'benefits', label: 'Benefits & ways of working' },
  { id: 'not-looking', label: 'What we are not looking for' },
  { id: 'open-app', label: 'Nothing that fits?' },
  { id: 'related', label: 'Related resources' },
  { id: 'faq', label: 'FAQ' },
]

interface Role {
  id: string
  title: string
  location: string
  type: string
  timezone: string
  salary: string
  whatYouWillOwn: string[]
  whatWeLookFor: string[]
}

const roles: Role[] = [
  {
    id: 'senior-backend-engineer',
    title: 'Senior Backend Engineer',
    location: 'Remote-first',
    type: 'Full-time',
    timezone: 'Overlap with IST (at least 4 hours)',
    salary: '₹18 – ₹25 LPA',
    whatYouWillOwn: [
      'Build and maintain reliable payment flows, webhooks and order processing.',
      'Improve database performance and data integrity for transactions.',
      'Ensure security and compliance for creator payouts and financial data.',
    ],
    whatWeLookFor: [
      '3–5 years of backend experience with TypeScript/Node.js or similar.',
      'Experience working with payments (Razorpay experience is a plus).',
      'Strong focus on testing, reliability and security.',
    ],
  },
  {
    id: 'payments-engineer',
    title: 'Payments/Razorpay Integration Engineer',
    location: 'Remote-first',
    type: 'Full-time',
    timezone: 'Overlap with IST (at least 4 hours)',
    salary: '₹16 – ₹22 LPA',
    whatYouWillOwn: [
      'Own Razorpay integrations including webhooks, settlements and refunds.',
      'Improve reconciliation and reduce payout edge cases.',
      'Work closely with support to debug payment-specific issues.',
    ],
    whatWeLookFor: [
      '2–4 years of experience integrating payment gateways.',
      'Understanding of Indian payment methods (UPI, cards, net banking).',
      'Attention to detail with financial transactions.',
    ],
  },
  {
    id: 'product-designer',
    title: 'Product Designer',
    location: 'Remote-first',
    type: 'Full-time',
    timezone: 'Overlap with IST (at least 3 hours)',
    salary: '₹14 – ₹20 LPA',
    whatYouWillOwn: [
      'Design simple, clear flows for creators and buyers.',
      'Improve the dashboard and public pages with a focus on usability.',
      'Build and maintain lightweight design consistency across the product.',
    ],
    whatWeLookFor: [
      '2–4 years of product design experience for web apps.',
      'Comfort with iterative prototyping and user feedback.',
      'Ability to design with accessibility in mind.',
    ],
  },
  {
    id: 'creator-support-lead',
    title: 'Creator Support Lead',
    location: 'Remote-first',
    type: 'Full-time',
    timezone: 'Overlap with IST (at least 4 hours)',
    salary: '₹10 – ₹14 LPA',
    whatYouWillOwn: [
      'Help creators get started and resolve issues quickly.',
      'Document common issues and improve self-serve help content.',
      'Track support trends and feed them back to the product team.',
    ],
    whatWeLookFor: [
      '1–3 years in customer/support roles, preferably for SaaS.',
      'Clear written communication and empathy.',
      'Organised and able to prioritise under load.',
    ],
  },
  {
    id: 'founding-qa',
    title: 'Founding QA',
    location: 'Remote-first',
    type: 'Part-time/Full-time',
    timezone: 'Overlap with IST (at least 3 hours)',
    salary: '₹8 – ₹12 LPA',
    whatYouWillOwn: [
      'Test critical flows like checkout, payouts and file delivery.',
      'Write and maintain manual test cases for regression coverage.',
      'Catch edge cases early before they impact users.',
    ],
    whatWeLookFor: [
      '1–2 years of QA experience for web applications.',
      'Detail-oriented with good exploratory testing skills.',
      'Interest in payments and creator tools.',
    ],
  },
]

export function CareersPage() {
  useNavigate()

  return (
    <LegalShell
      eyebrow="Join us"
      title="Careers"
      description={
        <>
          At {APP_NAME}, we are building simple, reliable tools that help creators sell digital
          products and 1:1 sessions. We are a small, remote-first team focused on clarity,
          reliability and trust.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Help Center', description: 'Support and guides', to: '/help' }}
      next={{ title: 'Developer Documentation', description: 'Build with PayPage', to: '/developers' }}
    >
      <div className="space-y-12">
        <Section
          id="about"
          eyebrow="01"
          title="Why PayPage"
          description="What motivates us and how we work together."
        >
          <P>
            We believe creators should keep more of what they earn with simple, honest pricing. Our
            focus is on reliability for payments, clear communication and building tools that just
            work. We value written-first work, small iterations and long-term trust over short-term
            hype.
          </P>
          <BulletList
            items={[
              'Small team: decisions are fast and everyone has ownership.',
              'Remote-first: work from anywhere with meaningful overlap.',
              'Async-friendly: we default to clear written updates.',
              'Pragmatic: we ship what matters and avoid over-engineering.',
            ]}
          />
        </Section>

        <Section
          id="facts"
          eyebrow="02"
          title="Quick facts"
          description="Practical details about working with us."
        >
          <TermTable
            head={['Fact', 'Detail']}
            rows={[
              ['Team size', 'Small (early stage)'],
              ['Work style', 'Remote-first, async-friendly'],
              ['Timezone overlap', 'India Standard Time (IST) - target 3–4 hours overlap'],
              ['Interview length', '2–3 rounds, ~1–2 hours total'],
              ['Decision turnaround', 'Usually within 3–5 business days'],
              ['Paid leaves', 'Yes, as per policy'],
              ['Equipment budget', '₹5,000 one-time setup'],
              ['Learning budget', '₹3,000 per quarter'],
            ]}
          />
        </Section>

        <Section
          id="roles"
          eyebrow="03"
          title="Open roles"
          description="Roles we are actively hiring for. If none fit perfectly, we still welcome an open application."
        >
          {roles.map((role) => (
            <SubSection key={role.id} id={role.id} title={role.title}>
              <TermTable
                head={['Field', 'Details']}
                rows={[
                  ['Location/Remote', role.location],
                  ['Type', role.type],
                  ['Timezone', role.timezone],
                  ['Salary band (INR)', role.salary],
                ]}
              />
              <div className="space-y-3">
                <h4 className="text-sm font-semibold leading-5 text-foreground">What you will own</h4>
                <BulletList items={role.whatYouWillOwn} />
              </div>
              <div className="space-y-3">
                <h4 className="text-sm font-semibold leading-5 text-foreground">What we are looking for</h4>
                <BulletList items={role.whatWeLookFor} />
              </div>
              <Callout tone="note" title="How to apply">
                Email {CONTACT_EMAIL} with subject “Apply: {role.title}”. Include your CV/resume,
                a short note on why this role interests you, and links to relevant work if any.
              </Callout>
            </SubSection>
          ))}
        </Section>

        <Section
          id="how-we-hire"
          eyebrow="04"
          title="How we hire"
          description="A clear, respectful process with realistic timelines."
        >
          <NumberedList
            items={[
              'Intro call (15–20 min): quick chat about you, the role and expectations.',
              'Technical or portfolio review (30–45 min): practical discussion based on your work.',
              'Take-home or live exercise (30–60 min): small, relevant task, not a marathon.',
              'Final chat (15–30 min): culture, ways of working and any questions you have.',
              'Reference check (optional): only with your permission.',
              'Offer: we share details clearly and give you time to decide.',
            ]}
          />
          <Callout tone="info" title="Our commitment">
            We communicate promptly at each stage. If we need more time, we will tell you when to
            expect an update.
          </Callout>
        </Section>

        <Section
          id="benefits"
          eyebrow="05"
          title="Benefits & ways of working"
          description="Modest, practical benefits that reflect our values."
        >
          <CheckList
            items={[
              'Remote-first with flexible working hours around core overlap.',
              'Paid leaves and reasonable time off when you need it.',
              'No-crunch policy: we plan sustainably and respect boundaries.',
              'Equipment budget: ₹5,000 one-time to help you set up your workspace.',
              'Learning budget: ₹3,000 per quarter for courses, books or tools.',
              'Written-first culture with clear documentation.',
              'Small team ownership: your work directly impacts creators.',
            ]}
          />
        </Section>

        <Section
          id="not-looking"
          eyebrow="06"
          title="What we are not looking for"
          description="Honest boundaries to save time for both sides."
        >
          <Callout tone="note" title="Not a fit if:">
            <BulletList
              items={[
                'You need constant micromanagement or daily standups to stay productive.',
                'You are looking for a hyper-growth, burn-out culture.',
                'You want to work in isolation with no overlap or communication.',
                'You prioritise hype over reliability for financial systems.',
              ]}
            />
          </Callout>
        </Section>

        <Section
          id="open-app"
          eyebrow="07"
          title="Nothing that fits?"
          description="We are open to exceptional people even if there is no exact role listed."
        >
          <P>
            If you do not see a role that matches your skills but think you could help build
            {APP_NAME}, send us an open application. Email {CONTACT_EMAIL} with subject “Open
            Application” and tell us what you would like to work on and how you would add value.
          </P>
        </Section>

        <Section id="related" eyebrow="08" title="Related resources">
          <LinkCardGrid
            items={[
              {
                title: 'About PayPage',
                description: 'Our mission, values and story.',
                to: '/about',
                icon: Users,
              },
              {
                title: 'Contact Us',
                description: 'Get in touch with our team.',
                to: '/contact',
                icon: Mail,
              },
              {
                title: 'Help Center',
                description: 'Support documentation for creators and buyers.',
                to: '/help',
                icon: Lightbulb,
              },
            ]}
          />
        </Section>

        <Section id="faq" eyebrow="09" title="Frequently asked questions">
          <FaqList
            items={[
              {
                question: 'Is this a fully remote role?',
                answer:
                  'Yes, all roles are remote-first. We just ask for a few hours of overlap with IST to collaborate effectively.',
              },
              {
                question: 'Do you sponsor visas?',
                answer:
                  'Currently we are hiring within India and for remote roles that can overlap with IST. We do not offer visa sponsorship at this time.',
              },
              {
                question: 'What is the interview process like?',
                answer:
                  'It is a short, practical process focused on relevant work. We avoid lengthy coding challenges and prefer to discuss real problems.',
              },
              {
                question: 'When will I hear back?',
                answer:
                  'We aim to get back to you within 3–5 business days after each round and share a clear timeline upfront.',
              },
              {
                question: 'Can I work part-time?',
                answer:
                  'Some roles are open to part-time arrangements. Mention your availability in your application and we will discuss feasibility.',
              },
            ]}
          />
        </Section>
      </div>
    </LegalShell>
  )
}
