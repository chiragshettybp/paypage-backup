import { useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  Image,
  LifeBuoy,
  MessageCircle,
  Package,
  Palette,
  Quote,
  Scale,
  Sparkles,
  Store,
  Target,
  Users,
  Video,
  Wallet,
} from 'lucide-react'
import { APP_NAME, MIN_WITHDRAWAL, TAGLINE } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CtaBanner,
  FaqList,
  FeatureGrid,
  Lede,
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
  { id: 'problem', label: 'The problem' },
  { id: 'mission', label: 'Our mission' },
  { id: 'story', label: 'How it started' },
  { id: 'principles', label: 'Principles' },
  { id: 'who-for', label: 'Who it is for' },
  { id: 'pricing-belief', label: 'On pricing' },
  { id: 'numbers', label: 'Where we are' },
  { id: 'roadmap', label: 'What is next' },
  { id: 'faq', label: 'FAQ' },
]

export function AboutPage() {
  const navigate = useNavigate()

  return (
    <LegalShell
      eyebrow="About"
      title="About PayPage"
      description={
        <>
          {APP_NAME} exists to take the admin out of being a creator. This page explains what we
          think is wrong with how selling your own work online usually goes, what we are trying to
          fix, and the commitments we will hold ourselves to while we try.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Status & Uptime', description: 'Live component health and incidents', to: '/status' }}
      next={{ title: 'Contact Us', description: 'How to reach a person at PayPage', to: '/contact' }}
    >
      <div className="space-y-12">
        <Section
          id="problem"
          eyebrow="01"
          title="The problem we started with"
          description="Selling your own work online in India usually means four tools that do not talk to each other, and a spreadsheet that quietly becomes the real business."
        >
          <Lede>
            {TAGLINE} But the interesting part is what has to happen around that sentence before it
            becomes money in a bank account.
          </Lede>
          <NumberedList
            items={[
              <>
                A link-in-bio page that shows what you make but cannot take money, so every enquiry
                turns into a DM asking for a price.
              </>,
              'A payment link that can take money but has no catalogue, no file and no schedule, so it cannot answer the question the buyer actually has.',
              'A DMs folder where the pricing conversation is repeated from scratch for every single person, all day.',
              'A spreadsheet — prices, buyers, what was sent, what cleared, who still owes for a session — that ends up as the only accurate record of the business.',
            ]}
          />
          <P>
            Put together, that is a working small business held together by admin work. The person
            with the demand spends their evening reconciling instead of making the next thing. And the
            buyer, who is on a phone with no particular patience, passes through four half-finished
            pages before they reach a payment screen — if they get that far at all.
          </P>
          <BulletList
            items={[
              'Nobody knows what was actually sold without asking the creator.',
              'The file lives in someone’s personal drive, so delivering it is a manual act every single time.',
              'The price lives in a DM, so it changes without anyone noticing and the creator gets caught out.',
              'The money and the work are in different systems, so neither can tell you what you are owed.',
            ]}
          />
        </Section>

        <Section
          id="mission"
          eyebrow="02"
          title="Our mission"
          description="Give every independent creator in India one link that sells their work end to end, without a monthly bill and without paying anything before they have earned something."
        >
          <P>
            The mission is deliberately narrow. {APP_NAME} is not trying to be a marketplace, a social
            network, an advertising business or a course platform. It is trying to make the boring
            middle of being paid disappear — the part between “someone wants this” and “the money is in
            my account and the file is in their hands”.
          </P>
          <FeatureGrid
            items={[
              {
                title: 'The catalogue and the checkout are the same thing',
                description:
                  'A listing is not a poster for something sold elsewhere. It is the thing you buy, with its own page, its own price and its own delivery.',
                icon: Store,
              },
              {
                title: 'The money is yours, itemised',
                description:
                  'Every order shows what the buyer paid, what the processor took, what we took, and what landed in your balance. No summary line to interpret.',
                icon: Wallet,
              },
              {
                title: 'Delivery does not need you',
                description:
                  'A file should reach a buyer the moment payment clears, at two in the morning, without anybody awake. Anything that needs our presence is a design failure.',
                icon: Package,
              },
            ]}
          />
          <Callout tone="note" title="India first, on purpose">
            We build for UPI, for Indian bank accounts, for sellers whose audience is on Instagram
            and WhatsApp. Being narrow is what lets us be fast and honest about what we do. Widening
            later is a plan; pretending to be global today would only be a marketing line.
          </Callout>
        </Section>

        <Section
          id="story"
          eyebrow="03"
          title="How it started"
          description="Not a founding-myth story. It started with somebody else’s spreadsheet."
        >
          <P>
            A friend was selling a small design pack and a monthly editing slot to a few hundred
            people. The entire business lived in five tabs: prices, buyers, what had been sent, what
            had cleared, and who still owed for a session. Every sale meant three messages and about
            twenty minutes of copying numbers from one tab to another.
          </P>
          <P>
            The tools on offer were each half a solution. The link-in-bio page was attractive and could
            not take money. The payment tool took money and had no catalogue. The scheduling tool sent
            reminders and knew nothing about the file being sold. None of them could hand a
            ninety-megabyte archive to a stranger and confirm that the money had actually arrived.
          </P>
          <P>
            So the first version of {APP_NAME} was deliberately unglamorous: a handle, a list, a
            checkout, a download and a balance. No theme marketplace, no follower graph, no growth
            dashboard, no engagement analytics. The only test that mattered was whether a creator
            could publish something in ten minutes and get paid without opening a spreadsheet again.
          </P>
          <P>
            What has stayed constant since that first build is the shape of the whole product: one
            link, the work, the money. The storefront grew a proper builder and the ledger grew a
            reconciliation pass, but every decision since has been pointed at the same question — does
            this get a creator paid, faster, with less of their evening lost to admin?
          </P>
          <Callout tone="info" title="We are small, and we would rather say so">
            {APP_NAME} is built by a small team with a heavy bias towards engineering and support. We
            do not have departments, and we are not going to describe ourselves as a platform with
            one. When you email us you are reaching the people who wrote the code.
          </Callout>
        </Section>

        <Section
          id="principles"
          eyebrow="04"
          title="Five things we hold to"
          description="Not values on a wall. These are the rules we use when a decision is genuinely contested."
        >
          <SubSection title="Charge only for results">
            <P>
              A percentage of completed sales. Never a subscription, never a listing fee, never a
              charge on money that has not arrived. If you sell nothing in a month, that month costs
              you nothing.
            </P>
          </SubSection>
          <SubSection title="Say the number before the buyer commits">
            <P>
              The fee is on the pricing page. The net amount is on the order. The withdrawal screen
              tells you exactly what will land in your bank and what it costs to ask. A creator who
              has to email us to understand a payout has found a bug, not a feature.
            </P>
          </SubSection>
          <SubSection title="Deliver without a human in the loop">
            <P>
              Files release automatically. Reminders about money are automatic. If a paying customer
              needs someone at a desk to complete their purchase, we built the wrong thing.
            </P>
          </SubSection>
          <SubSection title="Keep the surface small">
            <P>
              A storefront should be readable on a phone in about three seconds. We will remove a
              control rather than add one, and we will refuse a feature that makes the common path
              slower for the sake of an edge case.
            </P>
          </SubSection>
          <SubSection title="Write the limit down">
            <P>
              When something is not supported, it goes on the page — the missing-feature list, the
              honest compliance table, the refund criteria. A creator who knows the edges of a tool
              can plan around them. One who finds out afterwards cannot.
            </P>
          </SubSection>
        </Section>

        <Section
          id="who-for"
          eyebrow="05"
          title="Who PayPage is for"
          description="The same shape of business keeps coming back: one person, a body of work, an audience that already exists somewhere else."
        >
          <FeatureGrid
            items={[
              {
                title: 'Coaches and consultants',
                description:
                  'You are selling an hour, not a file. Booking, payment and completion live in the same place, and the slot locks itself.',
                icon: CalendarClock,
              },
              {
                title: 'Designers and writers',
                description:
                  'Templates, guides, fonts, prompt packs, editing checklists — things you would otherwise email one buyer at a time.',
                icon: Palette,
              },
              {
                title: 'Educators and mentors',
                description:
                  'Recordings, notes and one-to-one time, all under the same handle and the same ledger.',
                icon: Sparkles,
              },
              {
                title: 'Photographers and editors',
                description:
                  'Retouched sets, rushes and project exports, delivered as an archive the moment payment lands.',
                icon: Image,
              },
              {
                title: 'Musicians and producers',
                description:
                  'Stems, sample packs, presets and one-to-one mix feedback, priced either way.',
                icon: Video,
              },
              {
                title: 'Makers and small brands',
                description:
                  'Digital goods and one-off downloads sold without hiring anyone to run a storefront.',
                icon: Package,
              },
            ]}
          />
          <P>
            What they have in common is not audience size. It is that the work exists, the demand
            already exists, and the only thing missing is somewhere for the two to meet and for money
            to move cleanly between them.
          </P>
          <Callout tone="warning" title="And who it is not for">
            If you sell physical goods that need shipping, if you need payouts outside India, or if
            your business needs recurring billing and course delivery, we are the wrong tool today. Use
            something built for that rather than fighting ours.
          </Callout>
        </Section>

        <Section
          id="pricing-belief"
          eyebrow="06"
          title="What we believe about pricing"
          description="This is the part where we are obviously biased, so here is the argument rather than just the number."
        >
          <P>
            Most creator platforms make you pay for the privilege of existing. A monthly fee whether
            or not you sell. A listing fee on top. A payment fee on top of that. A payout fee at the
            end. A creator with two thousand followers and no sales pays exactly the same as a creator
            with two thousand sales, and the person with the least money absorbs it worst.
          </P>
          <BulletList
            items={[
              'One number: 5% of a completed sale. No tiers to decode, no annual discount that costs more than it saves.',
              'No subscription, so a quiet month is free rather than a bill you have already received.',
              'No listing fee, so the cost of trying a new product is zero. Experiment freely.',
              <>Withdrawals are free from {MIN_WITHDRAWAL} upwards. There is no charge for asking for your own money.</>,
              'The fee is visible before a buyer pays, not discovered in a statement afterwards.',
            ]}
          />
          <Callout tone="note" title="Where we are not the cheapest">
            We are not the cheapest possible way to move a payment in India — UPI rails make that race
            unwinnable for anyone building software on top. We are the cheapest way to run a storefront
            and a catalogue, because the catalogue is the part you are actually paying us for.
          </Callout>
        </Section>

        <Section
          id="numbers"
          eyebrow="07"
          title="Where we are, honestly"
          description="These are commitments and targets, not audited metrics. We would rather publish a number we are still working towards than one we cannot defend."
        >
          <StatGrid
            items={[
              { value: '99.9%', label: 'Uptime target', hint: 'Measured and published live' },
              { value: '5%', label: 'Flat platform fee', hint: 'No tiers, no subscription' },
              { value: 'T+3', label: 'Payout target', hint: 'Three business days from capture' },
              { value: '24h', label: 'Support target', hint: 'First reply on working days' },
            ]}
          />
          <TermTable
            caption="Commitments and where each one stands"
            head={['Commitment', 'Where we are']}
            rows={[
              [
                '99.9% monthly uptime',
                <>Measured and published live. Every incident is posted with a timeline, including the ones we caused.</>,
              ],
              [
                'T+3 payouts',
                'Standard settlement is three business days from capture. Faster settlement depends on your plan tier.',
              ],
              [
                '24-hour first reply on support',
                <>Held on working days. {APP_NAME} access reviews are usually answered sooner.</>,
              ],
              [
                'No fee on an inactive account',
                'In place since the first version. There is no path by which a month with no sales generates a charge.',
              ],
              [
                'Every limit written on the page',
                'In place. The feature limits, the honest limits list and the compliance status table are all maintained in public.',
              ],
              [
                'Two-person review on sensitive changes',
                'In place for anything touching access control, money movement or file delivery.',
              ],
              [
                'Independent penetration test',
                <>Planned. Tracked openly on our security page rather than quietly omitted.</>,
              ],
            ]}
          />
        </Section>

        <Section
          id="roadmap"
          eyebrow="08"
          title="What we are working on"
          description="Published so you can tell us what to build first, and so that when something ships you know it was on the list rather than invented afterwards."
        >
          <TermTable
            caption="On the list"
            head={['Capability', 'Why']}
            rows={[
              [
                'Recurring billing for memberships',
                <>The most requested missing feature. A monthly subscription is not something you should have to sell as three separate listings.</>,
              ],
              [
                'Coupons, discounts and bundles',
                'Not built. Until then, a lower minimum on a pay-what-you-want listing is the honest workaround.',
              ],
              [
                'Custom domains',
                'Your storefront lives on a PayPage handle. Your own domain would make it feel like your business rather than ours.',
              ],
              [
                'Per-buyer file watermarking',
                'We are straight about the limit today: we cannot stop a bought file being shared, and a personalised variant would help.',
              ],
              [
                'Bulk and scheduled payouts',
                <>Useful once a catalogue is large enough that {MIN_WITHDRAWAL} thresholds and manual review stop being the bottleneck.</>,
              ],
              [
                'Storefront analytics',
                'What gets clicked, what gets bought, and where the drop-off is — reported on your own data, not resold.',
              ],
            ]}
          />
          <P>
            Nothing on this list carries a date, deliberately. Dates on a roadmap written by a small
            team are how trust gets spent. When something ships it will appear here first with a
            changelog, and the list will shrink.
          </P>
        </Section>

        <Section id="faq" eyebrow="09" title="Frequently asked questions">
          <FaqList
            items={[
              {
                question: 'Who builds PayPage?',
                answer:
                  'A small team, weighted towards engineering and support. There is no call centre between you and the people who wrote the code, and we would rather keep it that way for as long as we can.',
              },
              {
                question: 'Are you a marketplace?',
                answer:
                  'No. There is no browse page, no ranking and no way for a stranger to find you on PayPage. Your traffic comes from your own audience, and PayPage is the checkout behind it. We think that is the honest version of what a small tool can do well.',
              },
              {
                question: 'Do you take a cut of session bookings as well?',
                answer:
                  'Yes, the same flat 5%, calculated on what the buyer actually paid. There is no separate session fee and no per-booking charge.',
              },
              {
                question: 'What happens to my storefront if I stop using PayPage?',
                answer:
                  'It stays exactly where it is. You can hide it, archive your listings, or delete them, and nothing breaks for a buyer holding an old link. We do not delete an account or its catalogue for inactivity.',
              },
              {
                question: 'Do you support other countries?',
                answer:
                  'No. India only, on purpose — Indian UPI, cards, net banking and wallets, with payouts to Indian bank accounts. That narrowness is what lets the product be fast and the fee be low.',
              },
              {
                question: 'Are you hiring?',
                answer:
                  'Not most of the time. When we are, it is listed on the Careers page with what the work actually involves. If it is not there, we are not hiring, and we would rather say that than collect speculative applications.',
              },
              {
                question: 'How do I get in touch with a person?',
                answer:
                  'Email paypageapp@yahoo.com. Support questions, security reports, legal notices and AutoDM access reviews all reach the same small team, so please put the right words in the subject line and it will reach the right person faster.',
              },
            ]}
          />
        </Section>

        <Section title="Talk to us">
          <LinkCardGrid
            items={[
              {
                title: 'Contact Us',
                description: 'Ask a question and get a reply from a person on the team.',
                to: '/contact',
                icon: MessageCircle,
              },
              {
                title: 'Help Center',
                description: 'Guides for setting up a storefront, taking a sale and withdrawing.',
                to: '/help',
                icon: LifeBuoy,
              },
              {
                title: 'Careers',
                description: 'What we are working on, and what we are not hiring for.',
                to: '/careers',
                icon: Briefcase,
              },
              {
                title: 'Pricing & Fees',
                description: 'The complete fee structure, with no tier to decode.',
                to: '/pricing',
                icon: Scale,
              },
              {
                title: 'Features',
                description: 'Everything that is built today, and what is deliberately not.',
                to: '/features',
                icon: Target,
              },
              {
                title: 'Security & Compliance',
                description: 'What we protect, how, and what is still only planned.',
                to: '/security',
                icon: Users,
              },
            ]}
          />
        </Section>

        <CtaBanner
          title="One link, and the admin stops"
          description="Claim a handle, list what you sell, and get paid without a spreadsheet in the middle. No subscription, and nothing owed until a sale completes."
          primary={{ label: 'Create free account', onPress: () => navigate('/signup') }}
          secondary={{ label: 'See what we do not do', onPress: () => navigate('/features') }}
        />

        <p className="flex items-center gap-1.5 text-xs leading-5 text-muted">
          <Quote aria-hidden="true" className="size-3.5" />
          Written by the {APP_NAME} team. Corrections welcome at paypageapp@yahoo.com — if something
          here is wrong, it should not stay wrong.
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </p>
      </div>
    </LegalShell>
  )
}
