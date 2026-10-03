import {
  BookOpen,
  CalendarClock,
  FileText,
  Landmark,
  Lock,
  Package,
  Send,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import {
  APP_NAME,
  MIN_WITHDRAWAL,
  PRODUCT_FILE_EXTENSIONS,
  PRODUCT_FILE_MAX_BYTES,
  PRODUCT_LIMITS,
  SESSION_LIMITS,
} from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CheckList,
  FaqList,
  FeatureGrid,
  LegalShell,
  LinkCardGrid,
  Lede,
  NumberedList,
  P,
  Section,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'

const toc: TocItem[] = [
  { id: 'getting-started', label: 'Getting started' },
  { id: 'payouts', label: 'Payouts & earnings' },
  { id: 'products', label: 'Products & files' },
  { id: 'sessions', label: 'Sessions & bookings' },
  { id: 'autodm', label: 'AutoDM' },
  { id: 'account', label: 'Account & security' },
  { id: 'faq', label: 'Questions' },
]

const MAX_PRODUCT_FILE_MB = Math.round(PRODUCT_FILE_MAX_BYTES / (1024 * 1024))

const categories: { title: string; description: string; icon: LucideIcon }[] = [
  {
    title: 'Getting started',
    description: 'From a new account to your first paid order, in six short guides.',
    icon: BookOpen,
  },
  {
    title: 'Payouts & earnings',
    description: 'Settlement, the ₹100 minimum, bank details, and failed withdrawals.',
    icon: Wallet,
  },
  {
    title: 'Products & files',
    description: 'What you can sell, what buyers can download, and the file limits.',
    icon: Package,
  },
  {
    title: 'Sessions & bookings',
    description: 'Availability, durations, cancellations, and what a booking locks in.',
    icon: CalendarClock,
  },
  {
    title: 'AutoDM',
    description: 'Requesting access and what approval gives you.',
    icon: Send,
  },
  {
    title: 'Account & security',
    description: 'Password, email, storefront visibility, and deleting your account.',
    icon: Lock,
  },
]

const guides: { title: string; description: string; icon: LucideIcon }[] = [
  {
    title: 'Create your account',
    description:
      'Claim your username while it is free, confirm your email, and finish the profile card that every storefront shows first.',
    icon: Users,
  },
  {
    title: 'Publish your first product',
    description:
      'Set a title, a description, a price or a minimum price, upload the file, and switch the listing from draft to published.',
    icon: Package,
  },
  {
    title: 'Deliver a file',
    description:
      'How instant delivery works, where the buyer finds their download, and why a download counts as delivery for refunds.',
    icon: FileText,
  },
  {
    title: 'Take your first 1:1 session',
    description:
      'Choose a duration, publish the windows you are free in, and let buyers book a slot that locks your calendar.',
    icon: CalendarClock,
  },
  {
    title: 'Set up payouts',
    description:
      'Add your bank account once, watch the available balance grow after the settlement window, and withdraw.',
    icon: Landmark,
  },
  {
    title: 'Connect AutoDM',
    description:
      'Request access from the dashboard. Once approved, AutoDM runs on its own site and sends your delivery links on your behalf.',
    icon: Send,
  },
]

const fileExtensions = PRODUCT_FILE_EXTENSIONS.map((extension) => `.${extension}`)

const helpFaqs = [
  {
    question: 'Why did my fee change between two orders?',
    answer:
      'Every order stores the fee rate that applied at the moment of checkout, so your two orders can legitimately differ. The usual reasons are a change in your plan tier or a change in the platform rate, and the exact rate and amount for each order are shown in your earnings breakdown. Orders already captured keep the rate that was in effect when the buyer paid.',
  },
  {
    question: 'Can I sell to buyers outside India?',
    answer:
      'Checkout is built around Indian payment methods, so buyers whose bank account or UPI handle is in India are served reliably. Cards issued outside India are declined by the payment processor rather than by us. If you need to sell abroad, run your own checkout for those buyers and keep PayPage for the India side.',
  },
  {
    question: 'Do my buyers need a PayPage account?',
    answer:
      'No. A buyer only needs an email address and a payment method. They pay on the hosted checkout page and the file or booking confirmation goes straight to that address. Asking them to sign up reduces the number of people who finish paying, so we do not do it.',
  },
  {
    question: 'How do I actually get paid?',
    answer:
      `Your earnings sit in your available balance after the 3 business day settlement window, and you withdraw to your bank account from a minimum of ₹${MIN_WITHDRAWAL}. Withdrawal requests move through pending review, then approved, then completed.`,
  },
  {
    question: 'Can I change a product after I have sold it?',
    answer:
      'Yes. Editing the title, description, price, or file affects future orders only. Buyers who already paid keep the price and the file they bought, so an edit can never rewrite a sale that already happened.',
  },
  {
    question: 'What happens if a buyer disputes a payment?',
    answer:
      'The disputed amount is held in your balance while the dispute is open and it is decided by the buyer bank, not by us. We pass on the evidence you give us within 3 business days, and the outcome is logged against your account whether you win or lose.',
  },
  {
    question: 'Can I offer pay-what-you-want?',
    answer:
      'Yes. Switch a product or session to customer decides, set the minimum you need, and optionally suggest a price. Buyers choose any amount at or above your minimum, and the platform fee is charged on whatever they actually pay, not on the minimum.',
  },
  {
    question: 'Is there a monthly fee?',
    answer:
      'No. There is no subscription, no listing fee, and no minimum revenue. You pay the platform fee only on completed transactions, so an account that has not sold anything costs nothing.',
  },
  {
    question: 'How do I remove a product?',
    answer:
      'Unpublish it and the listing leaves your storefront within seconds while keeping its order history intact. Archiving it does the same and lets you bring it back later. Deleting it is permanent and is only offered once a product has no orders against it.',
  },
  {
    question: 'Why has my payout been rejected?',
    answer:
      `Rejections are almost always a detail on the bank record: an account number that does not match the holder name, an IFSC that does not resolve, or an account that has been closed. Check the payout details in your profile, fix the mismatch, and request the withdrawal again. The minimum of ₹${MIN_WITHDRAWAL} must be available in your balance at the time you request it.`,
  },
  {
    question: 'Why has my buyer not received the file?',
    answer:
      'Almost always the delivery email. Ask them to check spam, then search their inbox for the order reference, because the download link lives in the delivery message. Support can resend that email from the order in seconds. If the file itself fails to open, that is usually a format problem, and swapping the file fixes it the same day.',
  },
  {
    question: 'A buyer wants a refund. What do I do?',
    answer:
      'You can issue one yourself from the order, which reverses your earnings on that order and returns the full amount to the buyer. Beyond that, buyers can ask support within 14 days for specific listed situations, and support will contact you if a decision depends on your side of the story.',
  },
  {
    question: 'Can I sell the same product to a buyer twice?',
    answer:
      'Yes, buyers are not limited to one purchase per listing, and a second purchase creates a second order with its own reference. Set a ₹0 price if you want a free resource that buyers still have to request, which also creates a record you can show them later.',
  },
]

export function HelpPage() {
  return (
    <LegalShell
      eyebrow="Help"
      title="Help Center"
      description={
        <>
          Everything a creator asks us, in one place: how money reaches your bank, what buyers get
          after they pay, what each listing allows, and what to do when something looks wrong. No
          ticket number required.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Contact Us', description: 'Reach a person directly', to: '/contact' }}
      next={{ title: 'Careers', description: 'Open roles at PayPage', to: '/careers' }}
    >
      <div className="space-y-12">
        <Section
          id="getting-started"
          eyebrow="01"
          title="Start here"
          description="Six guides that cover everything a new account needs. Read them in order the first time."
        >
          <Lede>
            {APP_NAME} does two things: it sells a file you upload, and it sells a slot in your
            calendar. Both flows are the same underneath, so once you have published one of each, you
            know how to publish another.
          </Lede>
          <SubSection title="What this page covers">
            <FeatureGrid items={categories} />
          </SubSection>
          <SubSection title="Six guides for a new account">
            <FeatureGrid items={guides} />
          </SubSection>
          <Callout tone="info" title="Search is not here yet">
            There is no search box on this page, and pretending otherwise would waste your time. Every
            guide we have is written out below, and the questions creators ask most often are in the
            list at the bottom of this page. If something is missing, tell us and we will write it.
          </Callout>
        </Section>

        <Section
          id="payouts"
          eyebrow="02"
          title="Payouts & earnings"
          description="Your balance is not your bank account yet. This is the order money moves in, and how long each step takes."
        >
          <SubSection title="The settlement window">
            <NumberedList
              items={[
                'A buyer completes checkout and the payment is captured by our processor.',
                <>The sale appears in your earnings as <span className="font-medium text-foreground">Pending</span>, showing the gross amount and the fees that will come off it.</>,
                <>After 3 business days the amount moves to <span className="font-medium text-foreground">Available</span> in your balance.</>,
                <>You request a withdrawal from ₹{MIN_WITHDRAWAL} and above. Requests made before 4:00 PM IST on a business day are usually processed the same day.</>,
                'The transfer reaches your bank account in 1 to 2 business days, or the same day for UPI.',
              ]}
            />
          </SubSection>
          <SubSection title="Withdrawal states">
            <TermTable
              head={['State', 'What it means', 'What you can do']}
              rows={[
                ['Pending review', 'Your request is queued. Automated for established accounts, manual when a payment was flagged.', 'Nothing. It clears on its own.'],
                ['Approved', 'The release has been authorised and handed to the bank.', 'Nothing. The transfer is in flight.'],
                ['Completed', 'The money has left.', 'Check your bank statement for the credit.'],
                ['Rejected', 'The request could not be released. The reason is shown on the request.', 'Fix the reason, then request the withdrawal again.'],
              ]}
            />
          </SubSection>
          <SubSection title="Changing your bank account">
            <P>
              Payout details live on your profile: account holder name, account number, and IFSC
              code. You can change them at any time, and the new details apply to every withdrawal
              requested after the change. In-flight withdrawals still go to the account that was on
              file when they were requested, so do not delete a bank account until an existing
              withdrawal has completed.
            </P>
            <CheckList
              items={[
                'The holder name must match the bank records exactly, including the middle name.',
                'Account numbers are 9 to 18 digits, with no spaces and no dashes.',
                'IFSC codes are 11 characters, starting with the bank code and containing a 0 as the fifth character.',
                'Use an account you own. Payouts to a third-party account are rejected.',
                'One withdrawal at a time is enough. There is no benefit to queuing several.',
              ]}
            />
          </SubSection>
          <SubSection title="When a withdrawal fails">
            <P>
              A failed transfer is returned to your available balance in full, so you are never out
              of pocket. The most common causes are a closed or frozen account, a name mismatch, or a
              bank that could not be reached. Fix the detail on your profile and request again. If two
              transfers to the same account fail, we ask for a different account or a different
              method before trying a third time.
            </P>
            <Callout tone="note" title="Rupees and paise">
              Your balance is stored in paise to the exact integer, so ₹149.90 is 14990. Nothing is
              ever rounded in your favour or against you by us; the rounding you see is the same
              single rounding the payment processor applies.
            </Callout>
          </SubSection>
        </Section>

        <Section
          id="products"
          eyebrow="03"
          title="Products & files"
          description="A product is a file, a price, and a public page. Delivery happens the moment payment clears."
        >
          <TermTable
            caption="What you can put on a product"
            head={['Field', 'Limit']}
            rows={[
              ['Title', `${PRODUCT_LIMITS.titleMin} to ${PRODUCT_LIMITS.title} characters`],
              ['Description', `Up to ${PRODUCT_LIMITS.description} characters`],
              ['Fixed price', `₹0 to ₹${PRODUCT_LIMITS.maxPrice.toLocaleString('en-IN')}`],
              ['Minimum price, if buyers decide', `₹0 to ₹${PRODUCT_LIMITS.maxPrice.toLocaleString('en-IN')}`],
              ['Thumbnail', 'PNG, JPEG, WebP, or GIF, up to 5 MB'],
              ['Product file', `Up to ${MAX_PRODUCT_FILE_MB} MB, one file per product`],
              ['Listings per account', 'No limit'],
            ]}
          />
          <SubSection title="File formats we accept">
            <P>
              A product ships as one file, so if you are selling several assets, zip them together
              first. These extensions are accepted:
            </P>
            <BulletList items={[fileExtensions.join(', ')]} />
            <P>
              Executables, scripts, archives that hide their contents, and anything over{' '}
              {MAX_PRODUCT_FILE_MB} MB are rejected at upload rather than after a buyer has paid.
            </P>
          </SubSection>
          <SubSection title="What the buyer gets">
            <BulletList
              items={[
                'A checkout page showing your product, the price, and a short description you wrote.',
                'Pay by UPI, card, or net banking. The buyer never needs an account on PayPage.',
                <>The download link by email, the moment the payment is confirmed. No account needed on their side.</>,
                'A receipt with the amount paid. The platform fee is never added on top at checkout.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="A download counts as delivery">
            Once the buyer has generated the download link, a refund is normally declined, because
            the product has been delivered. If the file is wrong or corrupt, ask support before
            reaching for a refund, since most of those cases are fixed by swapping the file.
          </Callout>
        </Section>

        <Section
          id="sessions"
          eyebrow="04"
          title="Sessions & bookings"
          description="A session is a duration, a price, and the windows you are free in. Buyers book one window at a time."
        >
          <TermTable
            caption="What you can put on a session"
            head={['Field', 'Limit']}
            rows={[
              ['Title', `${SESSION_LIMITS.titleMin} to ${SESSION_LIMITS.title} characters`],
              ['Description', `Up to ${SESSION_LIMITS.description} characters`],
              ['Duration', `${SESSION_LIMITS.durationMin} to ${SESSION_LIMITS.durationMax} minutes`],
              ['Price', `₹0 to ₹${SESSION_LIMITS.maxPrice.toLocaleString('en-IN')}`],
              ['Availability', 'As many windows as you want, set in IST'],
              ['Sessions per account', 'No limit'],
            ]}
          />
          <SubSection title="How a booking works">
            <NumberedList
              items={[
                'You publish windows. Each one is a start and end time that fits your chosen duration.',
                'A buyer picks a window and pays. If the price is free, they confirm it without paying anything.',
                <>The window is <span className="font-medium text-foreground">Booked</span> and disappears from your availability, so two people cannot take the same slot.</>,
                'You get the booking in your dashboard with the buyer name, email, and start time.',
                'After the session, mark it complete so it counts in your storefront stats and testimonials.',
              ]}
            />
          </SubSection>
          <SubSection title="Cancellations">
            <P>
              Your own cancellation window is shown on the session page so buyers know the rules
              before they pay. A cancellation inside that window is agreed between you and the buyer,
              and either of you can cancel from the booking.
            </P>
            <TermTable
              head={['Situation', 'What happens']}
              rows={[
                ['Buyer cancels outside the window', 'Refund in full, window released.'],
                ['Buyer cancels inside the window', 'No automatic refund. Ask the buyer directly; most creators absorb it.'],
                ['You cancel', 'Buyer is refunded in full automatically and the window is released.'],
                ['You do not show up', 'Buyer is refunded in full and can report it to support within 48 hours.'],
                ['Session happened, buyer unhappy', 'Not refundable. Handle it as a customer conversation.'],
              ]}
            />
          </SubSection>
          <Callout tone="info" title="Free sessions work">
            A ₹0 session takes a booking without touching a payment gateway, which makes it the
            easiest way to run a trial call or a discovery session before you ask for money.
          </Callout>
        </Section>

        <Section
          id="autodm"
          eyebrow="05"
          title="AutoDM access"
          description="AutoDM is a separate product that sends your delivery links through Instagram. Access is granted by a person, not automatically."
        >
          <Lede>
            If your buyers find you on Instagram, AutoDM can deliver a product link in a direct
            message instead of relying on email. You request access from the dashboard, and the
            decision is made by our team.
          </Lede>
          <TermTable
            head={['Status', 'What it means']}
            rows={[
              ['No request yet', 'You have not asked for access. Request it from the dashboard when you are ready.'],
              ['Pending', 'A team member is reviewing the Instagram handle you submitted.'],
              ['Approved', 'The AutoDM link is unlocked in your dashboard.'],
              ['Rejected', 'Access was not granted. The reason is shown with the request.'],
            ]}
          />
          <P>
            You submit the Instagram account you will run AutoDM from, along with a short note about
            how you intend to use it. AutoDM runs on its own site, so once approved you sign in there
            with that approved Instagram account. A rejected request can be submitted again, and
            each decision is kept in your request history.
          </P>
        </Section>

        <Section
          id="account"
          eyebrow="06"
          title="Account & security"
          description="Your account is your earnings. Treat the login like a bank login."
        >
          <SubSection title="Password and email">
            <BulletList
              items={[
                'Forgotten password: use Forgot password on the login screen. The reset link is valid for a short window and can be used once.',
                'Email confirmation: some account actions are limited until your email is confirmed, including publishing a storefront and requesting a payout.',
                'Change your email or password from Settings, then Account. Changing your email requires confirming the new address.',
                'We never ask for your password, your OTP, or your bank details over email or chat.',
              ]}
            />
          </SubSection>
          <SubSection title="Keeping the account safe">
            <CheckList
              items={[
                'A password you do not use anywhere else.',
                'Two-step verification switched on for the email address that holds your payouts.',
                'Sign out of shared and public computers after a session.',
                'Keep your payout details current so withdrawals never bounce.',
                'Check your withdrawal history regularly for an amount you did not request.',
                'Turn off your storefront if you are ever unsure, without deleting anything.',
              ]}
            />
            <P>
              Your storefront visibility is a single switch in your dashboard. Switching it off hides
              your public page immediately while leaving every product, order, and ledger entry intact,
              which is the right first move if you suspect something is wrong.
            </P>
          </SubSection>
          <SubSection title="Deleting your account">
            <P>
              Account deletion is permanent and there is no undo. Before it runs, clear your available
              balance: request a withdrawal and wait for it to complete. Any amount still in your
              balance when the account closes cannot be paid out afterwards. Your storefront, products,
              and sessions are removed, buyers keep the files they already downloaded, and the
              financial records we are required to keep are retained for their statutory period.
            </P>
            <Callout tone="warning" title="Read the balance first">
              Deleting an account with money in it is the single most common way creators lose
              earnings. Check the balance, withdraw it, and confirm the transfer reached your bank
              before you close anything.
            </Callout>
          </SubSection>
        </Section>

        <Section id="faq" eyebrow="07" title="Questions creators ask us most">
          <FaqList items={helpFaqs} />
        </Section>

        <Section title="Still need something?">
          <LinkCardGrid
            items={[
              {
                title: 'Contact Us',
                description: 'Reach the team directly, routed to the right desk.',
                to: '/contact',
              },
              {
                title: 'Status & Uptime',
                description: 'Live checkout, dashboard, and payout status.',
                to: '/status',
              },
              {
                title: 'Refund Policy',
                description: 'When a buyer can get money back, and how to request it.',
                to: '/refund',
              },
            ]}
          />
          <Callout tone="info" title="Ask us directly">
            If the answer is not on this page, email{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href="mailto:paypageapp@yahoo.com?subject=Help%20request">
              paypageapp@yahoo.com
            </a>{' '}
            with your storefront handle and the order reference if the question is about a payment. We
            answer in the order we receive messages, and we aim to reply within 2 business days.
          </Callout>
        </Section>
      </div>
    </LegalShell>
  )
}