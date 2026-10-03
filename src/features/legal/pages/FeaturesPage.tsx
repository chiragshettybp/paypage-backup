import { useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  Banknote,
  ChartLine,
  Download,
  Files,
  MessageCircle,
  Palette,
  PiggyBank,
  Quote,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Store,
  Tags,
  Users,
  Video,
  Wallet,
} from 'lucide-react'
import {
  APP_NAME,
  AVATAR_MAX_BYTES,
  MIN_WITHDRAWAL,
  PRODUCT_FILE_EXTENSIONS,
  PRODUCT_FILE_MAX_BYTES,
  PRODUCT_LIMITS,
  PROFILE_LIMITS,
  SESSION_LIMITS,
  STOREFRONT_LIMITS,
} from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CheckList,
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
  { id: 'one-link', label: 'One link' },
  { id: 'storefront', label: 'Storefront' },
  { id: 'products', label: 'Products' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'pricing-models', label: 'Pricing models' },
  { id: 'autodm', label: 'AutoDM' },
  { id: 'dashboard', label: 'Ledger' },
  { id: 'discoverability', label: 'Shareable links' },
  { id: 'protection', label: 'File protection' },
  { id: 'not-included', label: 'Honest limits' },
  { id: 'faq', label: 'FAQ' },
]

export function FeaturesPage() {
  const navigate = useNavigate()

  return (
    <LegalShell
      eyebrow="Product"
      title="Everything in PayPage"
      description={
        <>
          {APP_NAME} is one link with a catalogue behind it. You claim a handle, list the things you
          sell, take payment through Razorpay, and let the platform hand over the file or hold the
          slot. This page describes what is built today, in the order you would use it.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      next={{ title: 'Security & Compliance', description: 'How your data and files are protected', to: '/security' }}
    >
      <div className="space-y-12">
        <Section
          id="one-link"
          eyebrow="01"
          title="One link, one place to sell"
          description="Your storefront lives at a handle you claim once. Everything you sell sits behind it — files people download, and time you sell by the slot — so the link in your bio never points at a dead end."
        >
          <StatGrid
            items={[
              { value: 'Unlimited', label: 'Products and sessions', hint: 'No cap, no listing fee' },
              {
                value: String(PRODUCT_FILE_EXTENSIONS.length),
                label: 'Delivered formats',
                hint: 'Documents, archives, images, audio, video',
              },
              { value: '5 min', label: 'Download link life', hint: 'A fresh signed link on every click' },
              { value: '5%', label: 'Platform fee', hint: 'Only when a sale completes' },
            ]}
          />
          <P>
            Buyers do not need a {APP_NAME} account. Checkout asks for a name and an email address,
            takes payment on Razorpay's hosted page, and returns the buyer to a receipt page where
            their download or booking confirmation is waiting. The same address receives the receipt,
            so a buyer who loses the tab is not stuck.
          </P>
          <CheckList
            items={[
              'A storefront on a handle you pick at signup',
              'Unlimited digital products with automatic delivery',
              'Unlimited 1:1 sessions with real slot booking',
              'Fixed pricing or pay-what-you-want, per listing',
              'A dashboard showing balance, orders, bookings and every fee',
              <>Withdrawals to an Indian bank account from {MIN_WITHDRAWAL} upwards</>,
            ]}
          />
        </Section>

        <Section
          id="storefront"
          eyebrow="02"
          title="Build the page first, then the products"
          description="The storefront is the only thing a buyer sees before checkout, so it is worth ten minutes. You control the handle, the hero, the accent colour and the order of every block below it."
        >
          <SubSection title="What you can change">
            <BulletList
              items={[
                <>
                  Your handle, claimed once at signup. Names that collide with {APP_NAME}'s own routes
                  such as admin, support, dashboard or checkout are reserved and cannot be taken.
                </>,
                <>
                  A hero title up to {STOREFRONT_LIMITS.heroTitle} characters and a tagline up to{' '}
                  {STOREFRONT_LIMITS.tagline}.
                </>,
                <>
                  A banner line up to {STOREFRONT_LIMITS.bannerText} characters, useful for a launch
                  date or a temporary offer.
                </>,
                <>
                  An avatar in PNG, JPEG, WebP or GIF, up to{' '}
                  {AVATAR_MAX_BYTES / (1024 * 1024)} MB.
                </>,
                <>
                  A display name up to {PROFILE_LIMITS.name} characters and a bio up to{' '}
                  {PROFILE_LIMITS.bio}.
                </>,
                <>Social links for Instagram, YouTube, LinkedIn and X.</>,
                'One accent colour, applied consistently to buttons, tabs, badges and highlights.',
              ]}
            />
          </SubSection>
          <SubSection title="What the page is made of">
            <BulletList
              items={[
                'Your profile, your stats and your badges stay pinned to the top. They carry your identity and your proof, and they are not movable.',
                'Product and session sections can be reordered, hidden, or tucked behind category tabs so a busy catalogue stays readable on a phone.',
                'Testimonials, a custom highlight card, a text block, a call-to-action banner and an FAQ block are all optional.',
                'A trust-line footer is always present and credits PayPage.',
              ]}
            />
          </SubSection>
          <FeatureGrid
            items={[
              {
                title: 'Visual builder',
                description:
                  'Arrange blocks in a structure panel, tune each one in an inspector, and watch a live canvas update as you type. Mobile, tablet and desktop previews all render the same saved configuration.',
                icon: Store,
              },
              {
                title: 'Saved themes',
                description:
                  'A theme captures the colours, fonts and surfaces of a storefront so you can apply it again later or reuse it across listings. Themes are managed from the same workspace.',
                icon: Palette,
              },
              {
                title: 'Social proof built in',
                description:
                  'Add testimonials with a name and a line of context, and they appear as a carousel above your catalogue. Ratings, booking counts and badges sit beside your name.',
                icon: Quote,
              },
            ]}
          />
          <Callout tone="note" title="Hide without deleting">
            You can set your storefront to hidden at any time. Your products, sessions and past orders
            stay exactly where they are, and nothing breaks for a buyer who has an old link.
          </Callout>
        </Section>

        <Section
          id="products"
          eyebrow="03"
          title="Digital products"
          description="A digital product here is a file, a price and a description. PayPage releases the file the moment payment clears, so there is nothing to ship, nothing to chase and no fulfilment step that depends on you remembering."
        >
          <CheckList
            items={[
              <>
                A title up to {PRODUCT_LIMITS.title} characters and a description up to{' '}
                {PRODUCT_LIMITS.description}.
              </>,
              <>
                One or more files per product, released together as a single download up to{' '}
                {PRODUCT_FILE_MAX_BYTES / (1024 * 1024)} MB.
              </>,
              'A thumbnail in PNG, JPEG, WebP or GIF so the listing is not a blank rectangle in a feed.',
              'Draft, published and archived states, so you can write a listing without going live.',
              'Featured and bestseller badges for the products you want pushed to the top.',
              <>A dedicated page for each product, reachable without going through your storefront.</>,
            ]}
          />
          <Callout tone="info" title="A product cannot publish without a file">
            The editor blocks the publish action and names the missing field, rather than letting a
            buyer pay for something you have not attached yet.
          </Callout>
          <P>
            The {PRODUCT_FILE_EXTENSIONS.length} accepted extensions cover the common cases: PDF and
            office documents, zip and rar archives, images, audio, video, epub and the common design
            formats. If a buyer needs a desktop application or a multi-gigabyte project file, a
            download link is the wrong shape for the job, and we would rather say so than let a large
            upload fail halfway through.
          </P>
        </Section>

        <Section
          id="delivery"
          eyebrow="04"
          title="Instant delivery through signed links"
          description="Buyers never receive a permanent file URL. Every click asks for a fresh one, and the old one stops working on a timer."
        >
          <NumberedList
            items={[
              'The buyer checks out on Razorpay’s hosted page and the payment is captured.',
              'PayPage verifies the payment signature, marks the order paid, and releases the file.',
              'The buyer lands on a receipt page with a download button and the order reference.',
              'Each click mints a signed URL for that one file and that one buyer, valid for five minutes.',
              'When it expires, nothing is lost. The buyer clicks again and a new link is issued, as many times as they like.',
            ]}
          />
          <TermTable
            caption="What happens at each step"
            head={['Situation', 'What the buyer sees']}
            rows={[
              ['Payment captured', 'The download button appears immediately'],
              ['Link just generated', 'A note that the secure link expires in a few minutes'],
              ['Link has expired', 'The button mints a new one on the next click'],
              ['Buyer closed the tab', 'The receipt page is reachable again from the order reference'],
              ['Payment captured, file not attached yet', 'A clear “file coming soon” state — we notify the creator'],
              ['Payment failed or was abandoned', 'No file is released and nothing appears in the ledger'],
            ]}
          />
          <Callout tone="note" title="Why there is no permanent link">
            A URL that never expires is a URL that ends up in a forum post, a chat group and a
            spreadsheet of scraped assets. Five-minute links cannot do that, which is why we do not
            offer a “copy link and share it anywhere” option for buyers.
          </Callout>
        </Section>

        <Section
          id="sessions"
          eyebrow="05"
          title="1:1 sessions with slot booking"
          description="You publish the time you are actually free. Buyers take a slot, the slot locks, and money moves when the booking is confirmed."
        >
          <SubSection title="Setting a session up">
            <BulletList
              items={[
                <>
                  A duration anywhere from {SESSION_LIMITS.durationMin} to {SESSION_LIMITS.durationMax}{' '}
                  minutes.
                </>,
                'A slot editor that fills a date window for you: set a start time, an end time, a duration and an optional gap between sessions, and it generates every slot inside that window.',
                'Overlapping slots are detected before they are saved, so you cannot accidentally sell the same hour twice.',
                'Each slot carries its own state — available, reserved, booked or cancelled — and only available or cancelled slots can be edited.',
              ]}
            />
          </SubSection>
          <SubSection title="After a buyer books">
            <NumberedList
              items={[
                'The slot is locked so a second buyer cannot take it.',
                'The buyer gets a confirmation with the date, the time and the duration.',
                'The booking appears in both dashboards as Confirmed, with the fee breakdown shown.',
                'Once the start time has passed, you mark the booking completed from your bookings list and the net amount is credited to your available balance.',
                'If you cancel, the buyer is refunded automatically and the slot returns to available for someone else.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="We book the time, you run the meeting">
            PayPage does not host video calls. Put your own meeting link in the session description —
            a booking tool, a room you already pay for, whatever you use — and turn up.
          </Callout>
        </Section>

        <Section
          id="pricing-models"
          eyebrow="06"
          title="Two pricing models, on any listing"
          description="Set a fixed price or let the buyer name it. Both models work on products and on sessions, and you can mix them across your catalogue."
        >
          <TermTable
            caption="Pricing models"
            head={['Model', 'What the buyer sees', 'What you receive']}
            rows={[
              [
                'Fixed price',
                <>One price, payable in a single step</>,
                'That price, less the platform and processing fees',
              ],
              [
                'Pay what you want',
                <>Your minimum, plus an optional suggested price if you add one</>,
                'Whatever they pay, less the same fees',
              ],
            ]}
          />
          <BulletList
            items={[
              'The platform fee is charged on what the buyer actually pays, not on your minimum.',
              'A buyer below your minimum cannot complete checkout.',
              'You can change or remove the minimum at any time. It applies to new orders only — orders already paid keep the price that was agreed.',
              'No suggested price is shown unless you set one, so the tone of the page stays yours.',
              'The net amount is shown before payment and again in both dashboards afterwards, so neither side is guessing.',
            ]}
          />
        </Section>

        <Section
          id="autodm"
          eyebrow="07"
          title="AutoDM, if you want it"
          description="AutoDM is a separate product that automates replies on Instagram. PayPage does not embed, proxy or reimplement it. You request access, a person reviews it, and once approved the link opens on AutoDM’s own site in a new tab."
        >
          <FeatureGrid
            items={[
              {
                title: 'Request access',
                description: (
                  <>
                    Tell us which Instagram account you will run it from. Handles follow Instagram’s own
                    rules — 1 to 30 characters of lowercase letters, numbers, underscores and periods
                    — and you can add up to 500 characters explaining what you plan to automate.
                  </>
                ),
                icon: Send,
              },
              {
                title: 'Reviewed by a person',
                description:
                  'Every request is read by a member of the team, usually within a day. You are told when it is in review and when a decision is made.',
                icon: Users,
              },
              {
                title: 'Four honest states',
                description:
                  'No request yet, pending review, approved, or rejected with a written reason. A rejection always tells you why, and every earlier attempt stays on the page so you can see your history.',
                icon: Tags,
              },
              {
                title: 'Tied to your account',
                description:
                  'Approval belongs to your account alone. Until it is granted, the AutoDM destination is not present anywhere on the page.',
                icon: Sparkles,
              },
            ]}
          />
          <Callout tone="note" title="Being turned down is a normal outcome">
            We check that the handle is a plausible Instagram username and that the request makes
            sense for a creator on PayPage. We cannot verify an Instagram account from a browser, and
            we will never ask you for your Instagram password.
          </Callout>
        </Section>

        <Section
          id="dashboard"
          eyebrow="08"
          title="Dashboard, orders and the earnings ledger"
          description="Balance, catalogue, orders, bookings and money in one place, with every fee itemised rather than summarised into a single number."
        >
          <FeatureGrid
            items={[
              {
                title: 'Live balance',
                description:
                  'Available, pending and total earned, split so you can tell money you can withdraw from money still settling. The page updates without a refresh when a sale lands.',
                icon: Wallet,
              },
              {
                title: 'Orders and bookings',
                description:
                  'Filter by status, page through history, and open any order for the gross amount, the processing fee, the platform fee and your net, line by line.',
                icon: ChartLine,
              },
              {
                title: 'An actual ledger',
                description:
                  'Sales, withdrawals, withdrawal reversals and manual adjustments in one chronological record — the same entries you would want an accountant to read.',
                icon: Files,
              },
              {
                title: 'Withdrawals',
                description: (
                  <>
                    Whole rupees only, from {MIN_WITHDRAWAL}. The amount is reserved the instant you
                    request it, so the same balance can never be spent twice, and it is reviewed before
                    it is released.
                  </>
                ),
                icon: Banknote,
              },
            ]}
          />
          <Callout tone="info" title="Reconciliation is visible, not silent">
            If a transaction is being checked by our team, your dashboard says so and tells you the
            available balance may still move. We would rather show you an honest placeholder than a
            confident number that turns out to be wrong.
          </Callout>
        </Section>

        <Section
          id="discoverability"
          eyebrow="09"
          title="Links that travel"
          description="Every product and session has its own page under your handle, so a link pasted into a bio, a story or a DM lands on the right thing rather than on your catalogue root."
        >
          <BulletList
            items={[
              <>
                Your storefront: <span className="font-medium text-foreground">paypage.com/@yourhandle</span>
              </>,
              <>
                One product:{' '}
                <span className="font-medium text-foreground">paypage.com/@yourhandle/product/&lt;id&gt;</span>
              </>,
              <>
                One session:{' '}
                <span className="font-medium text-foreground">paypage.com/@yourhandle/session/&lt;id&gt;</span>
              </>,
              'Each page sets its own document title, so a shared link reads as the product rather than as a generic PayPage page.',
              'Product and session links keep working after you archive a listing — a buyer with an old link sees a clear “not available” page instead of an error.',
              'Category tabs, search-friendly titles and plain text descriptions mean your catalogue is readable by a crawler and by a screen reader.',
            ]}
          />
          <Callout tone="note" title="A QR code is already there">
            The home page carries a scannable QR code for your storefront, so you can print it on a
            card, a poster or a pitch deck without asking us for anything.
          </Callout>
        </Section>

        <Section
          id="protection"
          eyebrow="10"
          title="Content protection on delivered files"
          description="We cannot stop a buyer re-uploading a file they legitimately paid for. We can make sure the file was never casually reachable in the first place."
        >
          <CheckList
            items={[
              'Private storage — product files sit in a non-public bucket with no guessable path',
              'Signed download URLs with a five-minute life, minted per click',
              'Access checked on every download request, not only at checkout',
              <>The storage path is never returned to the browser, so it cannot be saved or replayed</>,
              'Buyer contact details appear only on the orders that buyer created',
              'Every admin action that can touch a product file is written to the audit log',
            ]}
          />
          <Callout tone="warning" title="The limit, stated plainly">
            Personalised watermarking, per-buyer file variants and DRM are not built. If your work is
            the kind that gets resold the moment it is downloaded, tell us what you need and we will be
            straight about whether we can help — we would rather lose the sale than sell you a promise
            we cannot keep.
          </Callout>
        </Section>

        <Section
          id="not-included"
          eyebrow="11"
          title="What PayPage does not do"
          description="Every tool has edges. These are ours, written in full, because a creator who knows the limits can plan around them and one who finds out later cannot."
        >
          <TermTable
            caption="Not supported today"
            head={['Not on PayPage', 'What to do instead']}
            rows={[
              [
                'Subscriptions or recurring billing',
                'A one-time sale per listing. Publish a new listing each month if you are charging a membership.',
              ],
              [
                'Coupons, discount codes or bundles',
                'Not built. Lower the minimum on a pay-what-you-want listing, or publish a second listing at the bundle price.',
              ],
              [
                'Physical goods, shipping or inventory',
                <>Delivery is a file download up to {PRODUCT_FILE_MAX_BYTES / (1024 * 1024)} MB. Postage is not something we handle.</>,
              ],
              [
                'Selling outside India',
                'Checkout is for Indian UPI, cards, net banking and wallets. Cards issued outside India are declined by the processor.',
              ],
              [
                'Payouts to non-Indian bank accounts',
                'Withdrawals go to an Indian bank account using the account holder name, account number and IFSC code.',
              ],
              [
                'A marketplace or a discovery feed',
                'Nobody can browse other creators on PayPage. Your traffic has to come from your own audience.',
              ],
              [
                'Hosting the call itself',
                'We hold the slot and take the money. You run the meeting on your own tool or link.',
              ],
              ['Custom domains', 'Your storefront lives on a PayPage handle today.'],
              [
                'GST registration, invoicing or returns',
                'Prices are treated as inclusive of GST. Registration and filing stay with you.',
              ],
              [
                'Bulk email or SMS campaigns',
                'There is one transactional email: the receipt and the download.',
              ],
              [
                'Discounted or tiered payout plans',
                <>Payout speed and support level are the only thing a plan changes. The fee does not.</>,
              ],
            ]}
          />
          <FeatureGrid
            items={[
              {
                title: 'Not a marketplace',
                description:
                  'There is no browse page and no ranking. If your audience is already on Instagram or YouTube, PayPage is the checkout behind it, not a source of discovery.',
                icon: Search,
              },
              {
                title: 'Not an accounting tool',
                description:
                  'We reconcile payments, fees, refunds and payouts. We do not file returns, produce a tax certificate, or hold records on your behalf.',
                icon: ChartLine,
              },
              {
                title: 'Not a course platform',
                description:
                  'There is no drip content, no cohort scheduling and no student progress tracking. You can sell a recording or book a call; the teaching happens off-platform.',
                icon: Video,
              },
            ]}
          />
        </Section>

        <Section id="faq" eyebrow="12" title="Frequently asked questions">
          <FaqList
            items={[
              {
                question: 'Do buyers need a PayPage account?',
                answer:
                  'No. Checkout asks only for a name and an email address, and that address receives the receipt and the download. Creating an account is optional and only useful if the buyer wants an order history of their own.',
              },
              {
                question: 'How many products and sessions can I list?',
                answer:
                  'As many as you like. There is no cap, no listing fee and no charge for an account that has not sold. A creator on a free account has exactly the same catalogue size as any other creator.',
              },
              {
                question: 'What can I deliver as a digital product?',
                answer: `We accept ${PRODUCT_FILE_EXTENSIONS.length} file extensions, which covers the common cases: PDF and office documents, zip, rar, 7z and tar archives, images, mp3 and wav audio, mp4 and webm video, and epub, plus design files such as psd, ai, sketch and fig. Anything larger than ${PRODUCT_FILE_MAX_BYTES / (1024 * 1024)} MB has to go somewhere else.`,
              },
              {
                question: 'Can I sell the same thing to the same buyer twice?',
                answer:
                  'Yes. PayPage does not block repeat purchases and does not track a buyer across your listings. If you need to prevent someone buying a product they already own, that has to be handled in the description or outside PayPage for now.',
              },
              {
                question: 'Do I have to be online for a buyer to get their file?',
                answer:
                  'No. Delivery is automatic from the moment the payment clears, at any hour. If you attach the file late, the order stays paid and the buyer sees a clear “file coming soon” state while we chase you.',
              },
              {
                question: 'Can a buyer cancel a session they booked?',
                answer:
                  'Cancelling at least 24 hours before the start time is refunded in full automatically. Inside 24 hours the buyer can ask you directly. The full refund position is set out in the Refund Policy.',
              },
              {
                question: 'Is there a fee for unpublishing or deleting a listing?',
                answer:
                  'No. You can archive, restore, unpublish or delete as many times as you need without being charged. A buyer holding an old link for an archived product sees a clear “not available” page rather than a broken one.',
              },
              {
                question: 'Does PayPage take a cut of session bookings too?',
                answer:
                  'Yes, the same flat 5% that applies to products, calculated on what the buyer actually paid. There is no separate session fee and no per-booking charge.',
              },
            ]}
          />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Pricing & Fees',
                description: 'The complete fee structure, including processor rates by payment method.',
                to: '/pricing',
                icon: PiggyBank,
              },
              {
                title: 'Security & Compliance',
                description: 'How payments, files and account access are protected.',
                to: '/security',
                icon: ShieldCheck,
              },
              {
                title: 'Help Center',
                description: 'Step-by-step guides for setting up, selling and withdrawing.',
                to: '/help',
                icon: MessageCircle,
              },
              {
                title: 'Developer Documentation',
                description: 'API references and webhooks for automating your own catalogue.',
                to: '/developers',
                icon: Download,
              },
            ]}
          />
        </Section>

        <Section title="Not sure whether something is supported?">
          <P>
            If a feature you need is not on this page, it is not built. Ask before you build your
            storefront around it and we will tell you straight — a flat no today is cheaper for you
            than a launch that breaks.
          </P>
          <Callout tone="note" title="Ask us directly">
            Email us and we will either tell you the feature is on the list, or tell you it is not
            coming. Both answers are useful, and both take one reply.
          </Callout>
        </Section>

        <CtaBanner
          title="Publish your first listing in ten minutes"
          description="Claim a handle, upload a file, share the link. You pay nothing until a sale completes."
          primary={{ label: 'Create free account', onPress: () => navigate('/signup') }}
          secondary={{ label: 'See the fees', onPress: () => navigate('/pricing') }}
        />

        <p className="flex items-center gap-1.5 text-xs leading-5 text-muted">
          Feature set reviewed 3 October 2026. Limits are enforced in the editor, so what you read here
          is what the product will let you save.
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </p>
      </div>
    </LegalShell>
  )
}
