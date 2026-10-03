import { useNavigate } from 'react-router-dom'
import {
  ArrowLeftRight,
  FileText,
  Fingerprint,
  KeyRound,
  LifeBuoy,
  Repeat,
  ShieldCheck,
} from 'lucide-react'
import { APP_NAME, PRODUCT_FILE_MAX_BYTES, PRODUCT_LIMITS, SESSION_LIMITS } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  CheckList,
  CodeBlock,
  CtaBanner,
  FaqList,
  FeatureGrid,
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

const toc: TocItem[] = [
  { id: 'docs', label: 'Overview' },
  { id: 'authentication', label: 'Authentication' },
  { id: 'endpoints', label: 'Endpoints' },
  { id: 'integration', label: 'Integration guide' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'sdk', label: 'SDKs' },
  { id: 'errors', label: 'Errors' },
  { id: 'rate-limits', label: 'Rate limits' },
  { id: 'versioning', label: 'Versioning' },
  { id: 'faq', label: 'FAQ' },
]

const API_BASE_URL = 'https://api.paypage.app/v1'
const MAX_PRODUCT_FILE_MB = Math.round(PRODUCT_FILE_MAX_BYTES / (1024 * 1024))

const productEndpointRows = [
  [
    'POST',
    '/v1/products',
    'Key · write',
    'Create a product. It stays a draft until you publish it.',
  ],
  [
    'GET',
    '/v1/products',
    'Key · read',
    'List your products, newest first, one page at a time.',
  ],
  ['GET', '/v1/products/:id', 'Key · read', 'Fetch one product with its pricing mode and file state.'],
  [
    'PATCH',
    '/v1/products/:id',
    'Key · write',
    'Update title, description, pricing, or draft and published status.',
  ],
  [
    'DELETE',
    '/v1/products/:id',
    'Key · write',
    'Remove a product from sale. Orders already placed are untouched.',
  ],
  [
    'POST',
    '/v1/products/:id/file',
    'Key · write',
    `Attach the deliverable file. multipart/form-data, up to ${MAX_PRODUCT_FILE_MB} MB.`,
  ],
]

const sessionEndpointRows = [
  ['POST', '/v1/sessions', 'Key · write', 'Create a 1:1 session listing with a duration and a price.'],
  ['GET', '/v1/sessions', 'Key · read', 'List your session listings and their active or archived status.'],
  ['GET', '/v1/sessions/:id', 'Key · read', 'Fetch one session listing with its bookable windows.'],
  [
    'PATCH',
    '/v1/sessions/:id',
    'Key · write',
    'Update the description, duration, price, or status of a session.',
  ],
  [
    'GET',
    '/v1/sessions/:id/slots',
    'Key · read',
    'List the upcoming windows with available, reserved, booked, or cancelled.',
  ],
  [
    'POST',
    '/v1/sessions/:id/slots',
    'Key · write',
    'Publish availability. Times are sent and returned in IST.',
  ],
  [
    'DELETE',
    '/v1/sessions/:id/slots/:slotId',
    'Key · write',
    'Withdraw a window that nobody has booked yet.',
  ],
]

const orderEndpointRows = [
  [
    'GET',
    '/v1/orders',
    'Key · read',
    'Paid, pending, refunded and failed orders with the fee split on each one.',
  ],
  ['GET', '/v1/orders/:id', 'Key · read', 'Fetch one order, including the pricing snapshot taken at checkout.'],
  [
    'POST',
    '/v1/orders/:id/refund',
    'Key · write',
    'Refund an order in full. The platform fee reverses with it.',
  ],
  [
    'GET',
    '/v1/bookings',
    'Key · read',
    'Session bookings with slot times and confirmation state.',
  ],
  ['GET', '/v1/bookings/:id', 'Key · read', 'Fetch one booking with its reserved window.'],
]

const payoutEndpointRows = [
  ['GET', '/v1/balance', 'Key · read', 'Available, pending, and lifetime earnings, in paise.'],
  ['GET', '/v1/ledger', 'Key · read', 'Append-only ledger entries: sales, withdrawals, reversals, adjustments.'],
  ['GET', '/v1/withdrawals', 'Key · read', 'Withdrawal history with status and failure reason.'],
  ['POST', '/v1/withdrawals', 'Key · write', 'Request a payout to the bank account saved on your profile.'],
  ['GET', '/v1/withdrawals/:id', 'Key · read', 'Fetch one withdrawal request and its review trail.'],
]

const storefrontEndpointRows = [
  ['GET', '/v1/storefront', 'Key · read', 'Public config, ordered components, and the active theme.'],
  [
    'PATCH',
    '/v1/storefront',
    'Key · write',
    'Update hero title, tagline, banner text, and accent colour.',
  ],
  [
    'PUT',
    '/v1/storefront/components',
    'Key · write',
    'Replace the ordered component list that your public page renders.',
  ],
  ['POST', '/v1/storefront/publish', 'Key · write', 'Make your storefront reachable at paypage.app/your-username.'],
  ['POST', '/v1/storefront/unpublish', 'Key · write', 'Hide the storefront without deleting anything you have built.'],
]

const eventRows = [
  [
    'product.published',
    'A draft product goes live on your storefront.',
    'Announce a new drop from your own site.',
  ],
  [
    'order.paid',
    'A buyer completes checkout for a digital product.',
    'Fulfil the order, send a thank-you, or trigger your own delivery flow.',
  ],
  [
    'order.refunded',
    'An order is refunded in full, by you or by support.',
    'Remove access, revoke a download link, update your own records.',
  ],
  [
    'booking.confirmed',
    'A buyer pays for a session and the window is reserved.',
    'Block the time in your calendar and send the joining details.',
  ],
  [
    'booking.cancelled',
    'A booking is cancelled by either side and the window is released.',
    'Re-open the slot for sale.',
  ],
  [
    'payout.sent',
    'A withdrawal has been released to your bank account.',
    'Match it against your own accounting.',
  ],
  [
    'dispute.opened',
    'A chargeback is opened against an order by the buyer bank.',
    'Respond quickly. The disputed amount is held while it is open.',
  ],
]

const errorRows = [
  ['400', 'validation_failed', 'A field is missing or out of range. The body names the offending parameter.'],
  ['401', 'invalid_api_key', 'The Authorization header is missing, malformed, or not a known key.'],
  ['403', 'key_revoked', 'The key was revoked. Generate a new one and update your service.'],
  ['403', 'insufficient_scope', 'The key is read-only and the endpoint needs write access.'],
  ['404', 'not_found', 'The resource does not exist or does not belong to this account.'],
  ['409', 'slot_unavailable', 'Somebody booked that window first. Re-read the slots and try another.'],
  [
    '422',
    'idempotency_key_reuse',
    'The same Idempotency-Key was sent with a different body. Use a new key for a different request.',
  ],
  ['429', 'rate_limited', 'Slow down and retry after the delay in the Retry-After header.'],
  ['500', 'internal_error', 'Something failed on our side. Retry with the same idempotency key.'],
  ['503', 'temporarily_unavailable', 'A dependency is degraded. Retry with exponential backoff.'],
]

const rateLimitHeaderRows = [
  ['X-RateLimit-Limit', 'Requests allowed in the current window.'],
  ['X-RateLimit-Remaining', 'Requests still available in this window.'],
  ['X-RateLimit-Reset', 'Unix seconds at which the window resets.'],
  ['Retry-After', 'Seconds to wait. Sent on every 429 response.'],
  ['X-Request-Id', 'The id of the request you just made. Quote it in a support email.'],
]

const sdks = [
  {
    name: 'paypage-node',
    install: 'npm install paypage-node',
    wraps: (
      <>
        Products, sessions, orders, payouts, and{' '}
        <a className="font-medium text-foreground underline underline-offset-2" href="#webhooks">
          webhook signature verification
        </a>
      </>
    ),
    status: 'Official, pre-1.0',
  },
  {
    name: 'paypage-python',
    install: 'pip install paypage-python',
    wraps: (
      <>
        The same resource set with typed models, retries, and{' '}
        <a className="font-medium text-foreground underline underline-offset-2" href="#errors">
          structured errors
        </a>
      </>
    ),
    status: 'Official, pre-1.0',
  },
  {
    name: 'paypage-php',
    install: 'composer require paypage/paypage-php',
    wraps: (
      <>
        Signature verification and order lookups for Laravel and WordPress, following the{' '}
        <a className="font-medium text-foreground underline underline-offset-2" href="#integration">
          integration guide
        </a>
      </>
    ),
    status: 'Community maintained',
  },
  {
    name: 'paypage-go',
    install: 'go get github.com/paypage/paypage-go',
    wraps: (
      <>
        A thin client with context-aware timeouts and cursor{' '}
        <a className="font-medium text-foreground underline underline-offset-2" href="#rate-limits">
          pagination
        </a>
      </>
    ),
    status: 'Community maintained',
  },
]

const developerFaqs = [
  {
    question: 'Do I have to use an SDK?',
    answer:
      'No. Every endpoint is plain HTTPS with JSON in and JSON out, so any HTTP client in any language can integrate on day one. The SDKs only save you from writing the Authorization header, the retry loop, and the webhook signature check by hand.',
  },
  {
    question: 'Can I call the API from a browser?',
    answer:
      'Not with a secret key. Secret keys are server credentials and must never ship in client-side code, because anything in a browser bundle is readable by the buyer. For anything browser-side, send the request to your own backend and let that call us. Checkout itself happens on our hosted page, so you never handle card data.',
  },
  {
    question: 'How do I test without moving real money?',
    answer:
      'Create a test key, which starts with pp_test_, and use it against the same base URL. Test keys create real records on your own account but never settle funds. Switch to a live key when you are ready, and the objects you created with the test key stay visible in your dashboard.',
  },
  {
    question: 'My webhook endpoint was down for a day. Do I lose the events?',
    answer:
      'No. Delivery is retried on a fixed schedule for up to 24 hours, and every event is retained for 30 days and can be replayed from the dashboard. The one thing you must not do is assume the first delivery was the only delivery, so reconcile with GET /v1/orders after you catch up.',
  },
  {
    question: 'How do I get all my historical data out?',
    answer:
      'Paginate GET /v1/orders and GET /v1/ledger until you reach the end of the cursor. The ledger is append-only and is the same data behind your earnings export, so a nightly pull is enough to keep your own accounting in step. Bulk exports above 50,000 rows are handled by support on request.',
  },
]

export function DevelopersPage() {
  const navigate = useNavigate()

  return (
    <LegalShell
      eyebrow="Developers"
      title="Developer Documentation"
      description={
        <>
          The {APP_NAME} API is a REST interface over the same catalogue, orders and payout ledger
          that powers your dashboard. Create products, publish availability, read orders with their
          fee splits, and receive webhooks the moment money moves.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Careers', description: 'Open roles and how we hire', to: '/careers' }}
      next={{ title: 'Terms & Conditions', description: 'The agreement the API sits inside', to: '/terms' }}
    >
      <div className="space-y-12">
        <Section
          id="docs"
          eyebrow="01"
          title="API overview"
          description="One base URL, JSON everywhere, and money expressed as whole paise so nothing is ever lost to floating point."
        >
          <Lede>
            Every request goes to {API_BASE_URL}. There is no separate sandbox host: a test key and a
            live key address the same endpoint and differ only in what they can settle.
          </Lede>
          <KeyValueList
            items={[
              { term: 'Base URL', description: API_BASE_URL },
              { term: 'Content type', description: 'application/json for requests and responses. File uploads use multipart/form-data.' },
              { term: 'Authentication', description: 'A bearer token in the Authorization header. Keys are per account, not per user.' },
              {
                term: 'Money',
                description: 'Integer paise in every request and response. ₹149.90 is 14990. Never send a decimal amount.',
              },
              {
                term: 'Timestamps',
                description: 'ISO 8601 in UTC with a trailing Z, for example 2026-10-02T09:14:22Z. Availability you write is sent in IST.',
              },
              { term: 'Field names', description: 'snake_case everywhere, matching the dashboard payloads you already see.' },
              { term: 'Currency', description: 'INR only. One currency per account, and it cannot be changed after your first order.' },
            ]}
          />
          <SubSection title="Request conventions">
            <BulletList
              items={[
                'HTTPS only. Plain HTTP requests are refused rather than redirected, so a misconfigured client fails loudly.',
                'Send an Idempotency-Key header on every write. A retried write with the same key returns the original result instead of creating a second object.',
                'Send your own X-Request-Id on every call. We log it against the request, and it comes back on the response and on any error.',
                'Pagination is cursor based. Pass limit (1 to 100, default 25) and the next_cursor value from the previous page. There is no page number.',
                'List endpoints are sorted newest first and filtered by explicit query parameters only, never by guessing.',
              ]}
            />
          </SubSection>
          <CodeBlock
            caption="A read request with an explicit request id"
            code={`GET /v1/orders?status=paid&limit=2 HTTP/1.1
Host: api.paypage.app
Authorization: Bearer pp_live_4Kd9xQm2Lp7TnRb
Accept: application/json
X-Request-Id: 7c1f2a44-internal-batch-01`}
          />
          <Callout tone="note" title="Response envelope">
            A single resource comes back as the object itself. A list comes back as a data array with
            has_more and next_cursor alongside it. Errors always come back as an error object, never
            as a bare status code.
          </Callout>
        </Section>

        <Section
          id="authentication"
          eyebrow="02"
          title="Authentication"
          description="Every request authenticates with an API key you create yourself. There is no OAuth flow and no session cookie to manage server-side."
        >
          <SubSection title="Where to find your keys">
            <P>
              Open your dashboard, go to Settings, then Developer. Two keys exist from the moment you
              finish onboarding: a test key for building and a live key for taking money. Copy each
              one once and store it in your secret manager, because we only ever show the last four
              characters afterwards.
            </P>
          </SubSection>
          <TermTable
            caption="Key types"
            head={['Prefix', 'Mode', 'What it can do']}
            rows={[
              ['pp_test_', 'Test', 'Create and read everything, settle nothing. Use it until your flow works end to end.'],
              ['pp_live_', 'Live', 'Real checkout, real settlement, real webhooks. Anything it touches moves money.'],
            ]}
          />
          <CodeBlock
            caption="Sending a bearer token"
            code={`const response = await fetch('${API_BASE_URL}/orders?limit=1', {
  headers: {
    Authorization: 'Bearer ' + process.env.PAYPAGE_SECRET_KEY,
    Accept: 'application/json',
  },
})`}
          />
          <CodeBlock
            caption="The same call from the shell"
            code={`curl https://api.paypage.app/v1/orders?limit=1 \\
  -H "Authorization: Bearer $PAYPAGE_SECRET_KEY" \\
  -H "Accept: application/json"`}
          />
          <Callout tone="warning" title="Never ship a secret key to a client">
            A secret key is a password for your account. Anything embedded in a browser bundle, a
            mobile app, or a public repository is already compromised, and key usage cannot be traced
            to a specific visitor. Call the API from your own server. For anything a buyer interacts
            with, send them to the hosted checkout page instead of building a payment form yourself.
          </Callout>
          <SubSection title="Scopes">
            <P>
              A key is created with one scope. Start read-only and request write access only when the
              integration needs it, because a leaked read key cannot create or refund anything.
            </P>
            <TermTable
              head={['Scope', 'Allows']}
              rows={[
                ['read', 'Every GET endpoint. Catalogue, orders, bookings, ledger, balance, storefront.'],
                ['write', 'Everything read allows, plus POST, PATCH, PUT and DELETE across the same resources.'],
              ]}
            />
          </SubSection>
          <SubSection title="Key rotation">
            <NumberedList
              items={[
                'Create a second key with the same scope as the one in production.',
                'Deploy it to your servers and confirm traffic on the new key has started.',
                'Revoke the old key. Revocation is immediate and any request still using it returns key_revoked.',
                'Repeat on a schedule. We recommend rotating every 90 days and immediately after anyone with access leaves your team.',
              ]}
            />
          </SubSection>
        </Section>

        <Section
          id="endpoints"
          eyebrow="03"
          title="Endpoints"
          description="The full surface, grouped by resource. Every path below is relative to the base URL, so a real call is the base URL plus the path."
        >
          <SubSection title="Products">
            <TermTable head={['Method', 'Path', 'Auth', 'Description']} rows={productEndpointRows} />
          </SubSection>
          <SubSection title="Sessions">
            <TermTable head={['Method', 'Path', 'Auth', 'Description']} rows={sessionEndpointRows} />
          </SubSection>
          <SubSection title="Orders and bookings">
            <TermTable head={['Method', 'Path', 'Auth', 'Description']} rows={orderEndpointRows} />
          </SubSection>
          <SubSection title="Payouts">
            <TermTable head={['Method', 'Path', 'Auth', 'Description']} rows={payoutEndpointRows} />
          </SubSection>
          <SubSection title="Storefront">
            <TermTable head={['Method', 'Path', 'Auth', 'Description']} rows={storefrontEndpointRows} />
          </SubSection>
          <CodeBlock
            caption="Create a product"
            code={`curl -X POST ${API_BASE_URL}/products \\
  -H "Authorization: Bearer $PAYPAGE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: 4f2c1a9e-product-drop-01" \\
  -d '{
    "title": "Notion Creator OS",
    "description": "A Notion workspace template for creators.",
    "pricing_type": "fixed",
    "price": 149900,
    "status": "draft"
  }'`}
          />
          <CodeBlock
            caption="A published order, as it comes back from GET /v1/orders/:id"
            code={`{
  "object": "order",
  "id": "ord_7Kd2mQ9xR4bT1",
  "product_id": "prd_3Fp8nL2vW6yH",
  "product_title": "Notion Creator OS",
  "buyer_email": "buyer@example.com",
  "status": "paid",
  "pricing_type": "fixed",
  "priced_fixed_amount": 149900,
  "customer_selected_amount": null,
  "is_free": false,
  "gross_amount": 149900,
  "commission_amount": 7495,
  "transaction_fee_amount": 0,
  "creator_net_amount": 142405,
  "fee_config_version": 3,
  "created_at": "2026-10-02T09:14:22Z",
  "request_id": "req_8f2c1a9e4b7d4c0a"
}`}
          />
          <Callout tone="info" title="The same limits your dashboard enforces">
            A product title is {PRODUCT_LIMITS.titleMin} to {PRODUCT_LIMITS.title} characters, the
            description holds up to {PRODUCT_LIMITS.description} characters, and price is an integer
            in paise capped at {PRODUCT_LIMITS.maxPrice.toLocaleString('en-IN')}, which is ₹1,00,000.
            Sessions use the same title and description limits, with a duration between{' '}
            {SESSION_LIMITS.durationMin} and {SESSION_LIMITS.durationMax} minutes. The API rejects
            anything the dashboard would reject, and names the parameter in the error body.
          </Callout>
        </Section>

        <Section
          id="integration"
          eyebrow="04"
          title="Integration guide"
          description="The shortest path from a fresh key to a working flow. If you only read one section of this page, read this one."
        >
          <NumberedList
            items={[
              <>
                <span className="font-medium text-foreground">Get your keys.</span> Create a test key
                in Settings, then Developer. Store it as an environment variable, never in source
                control. See <a className="font-medium text-foreground underline underline-offset-2" href="#authentication">authentication</a>.
              </>,
              <>
                <span className="font-medium text-foreground">Create a product.</span> POST to
                {' '}/v1/products with a title, a description, and a pricing mode. Send
                pricing_type fixed with a price, or customer_decides with a minimum_price. The
                product comes back as a draft until you publish it.
              </>,
              <>
                <span className="font-medium text-foreground">Render the checkout link.</span> Every
                listing has a public URL you can share anywhere. Point your link in bio, your email
                signature, or your own site at it.
              </>,
              <>
                <span className="font-medium text-foreground">Verify with a webhook.</span> Point an
                endpoint at the order.paid event and confirm the signature before you trust the body.
                Do not fulfil from a browser redirect, because the buyer can close the tab before it
                runs. See <a className="font-medium text-foreground underline underline-offset-2" href="#webhooks">webhooks</a>.
              </>,
              <>
                <span className="font-medium text-foreground">Handle fulfilment.</span> A product
                order is delivered automatically the moment payment clears. Your handler adds whatever
                sits alongside the file: a welcome email, an access invite, a Discord role, or an
                AutoDM message.
              </>,
              <>
                <span className="font-medium text-foreground">Reconcile.</span> Once a night, page
                through GET /v1/orders and GET /v1/ledger with the cursor, match them against your own
                records using fee_config_version, and alert on anything that does not line up.
              </>,
            ]}
          />
          <CodeBlock
            caption="The public URLs your buyers land on"
            code={`// Product checkout page
https://paypage.app/your-username/product/3Fp8nL2vW6yH

// 1:1 session booking page
https://paypage.app/your-username/session/9Rt4wK1zP8bC

// Direct checkout, if you want to skip the listing page
https://paypage.app/checkout/product/3Fp8nL2vW6yH`}
          />
          <CodeBlock
            caption="Building those links in your own code"
            code={`const store = 'https://paypage.app/' + username

const productUrl = store + '/product/' + productId
const sessionUrl = store + '/session/' + sessionId

// Send the buyer straight to a checkout they can pay now
const checkoutUrl = 'https://paypage.app/checkout/product/' + productId`}
          />
          <CheckList
            items={[
              'Test key live and the flow verified against order.paid at least once.',
              'Signature verification on the webhook endpoint before any fulfilment logic.',
              'Idempotency-Key on every write so a retry cannot create a duplicate.',
              'HTTPS everywhere, including the machine that calls us.',
              'Nightly reconciliation job against the ledger, with an alert when it fails.',
              'Secret key in a secret manager, scoped to write only if you actually write.',
            ]}
          />
          <Callout tone="note" title="You do not need to build a payment form">
            Card, UPI and net banking are collected on our hosted checkout page, which opens from any
            of the links above. That is also why a secret key never reaches a buyer, and why you do
            not need to handle card data or PCI obligations yourself.
          </Callout>
        </Section>

        <Section
          id="webhooks"
          eyebrow="05"
          title="Webhooks"
          description="The push channel. Instead of polling for money, you tell us where to send it, and we send an event the moment the state changes."
        >
          <SubSection title="Events">
            <TermTable head={['Event', 'Sent when', 'What it is good for']} rows={eventRows} />
          </SubSection>
          <SubSection title="The delivery contract">
            <BulletList
              items={[
                'We POST JSON to the URL you registered, with Content-Type application/json and an X-PayPage-Event header naming the event.',
                'Every event body carries a unique id, the event name, the account it belongs to, and a created timestamp. The id is what you deduplicate on.',
                'Respond with any 2xx status within 10 seconds. Anything slower or any other status is treated as a failure and retried.',
                'We do not guarantee ordering between events, but events for the same object are delivered in the order they happened.',
                'A response body is ignored, so reply with an empty 200 rather than an explanation.',
              ]}
            />
          </SubSection>
          <SubSection title="Verifying the signature">
            <P>
              Every delivery carries an X-PayPage-Signature header of the form
              {' '}<code className="text-xs">t=1781234567,v1=9f2c...</code>. The v1 value is a hex HMAC
              SHA-256 of your endpoint secret over the timestamp, a full stop, and the raw request
              body, read exactly as it arrived. Check the timestamp first, then compare in constant
              time. Anything that fails either step is not from us.
            </P>
            <CodeBlock
              caption="Verification pseudo-code"
              code={`const raw = readBodyUnmodified()
const header = request.headers['x-paypage-signature'] // "t=1781234567,v1=9f2c..."

const parts = {}
for (const pair of header.split(',')) {
  const [key, value] = pair.split('=')
  parts[key] = value
}

// Reject anything older than five minutes to stop replays
if (Math.abs(nowInSeconds() - Number(parts.t)) > 300) return reject('stale')

const expected = hmacSha256Hex(endpointSecret, parts.t + '.' + raw)
if (!timingSafeEqual(expected, parts.v1)) return reject('bad signature')

return handle(JSON.parse(raw))`}
            />
            <Callout tone="warning" title="Read the raw body">
              A signature is computed over the bytes we sent. If your framework parses JSON and
              re-serialises it before you verify, whitespace and key order change and every
              signature check fails. Capture the raw body first, verify, then parse.
            </Callout>
          </SubSection>
          <SubSection title="Retries">
            <TermTable
              caption="Delivery schedule, with exponential backoff"
              head={['Attempt', 'Wait after the previous failure', 'Total elapsed']}
              rows={[
                ['1', 'Immediate', '0 seconds'],
                ['2', '1 minute', 'About 1 minute'],
                ['3', '5 minutes', 'About 6 minutes'],
                ['4', '30 minutes', 'About 36 minutes'],
                ['5', '2 hours', 'About 2 hours 36 minutes'],
                ['6', '6 hours', 'About 8 hours 36 minutes'],
                ['7', '12 hours', 'About 20 hours 36 minutes'],
              ]}
            />
            <P>
              Attempts stop after the seventh failure or 24 hours, whichever comes first. Each
              delivery carries X-PayPage-Delivery-Attempt, so you can log how many times an endpoint
              has been retried. Events are retained for 30 days and can be replayed from the
              dashboard if a long outage means you still have gaps.
            </P>
          </SubSection>
          <SubSection title="Writing idempotent handlers">
            <P>
              Save the event id before you do the work. If a handler sees an id it has already
              processed, return 200 immediately. That single guard covers duplicate deliveries,
              replayed events, and a retry that landed while the first attempt was still running.
            </P>
            <CodeBlock
              caption="The whole handler"
              code={`async function handle(event) {
  if (await alreadyProcessed(event.id)) return 200

  if (event.type === 'order.paid') {
    await grantAccess(event.data.buyer_email, event.data.product_id)
    await notifyBuyer(event.data.buyer_email, event.data.product_title)
  }

  if (event.type === 'booking.confirmed') {
    await blockCalendarTime(event.data.slot.start_time, event.data.slot.end_time)
  }

  await markProcessed(event.id)
  return 200
}`}
            />
          </SubSection>
          <Callout tone="note" title="Delivery is at-least-once">
            We never promise exactly once. Networks retry, our own workers retry, and a timeout looks
            identical to a failure. Handlers that are not idempotent will eventually double-deliver,
            so treat the event id as the source of truth about what you have already done.
          </Callout>
        </Section>

        <Section
          id="sdk"
          eyebrow="06"
          title="SDKs"
          description="Thin client libraries for the languages most integrations are written in. None of them are required, and none of them wrap anything you cannot call directly."
        >
          <TermTable
            caption="Client libraries"
            head={['Library', 'Install', 'What it wraps', 'Support']}
            rows={sdks.map((sdk) => [sdk.name, sdk.install, sdk.wraps, sdk.status])}
          />
          <Callout tone="warning" title="Be honest about what these are">
            The Node and Python libraries are maintained by us but are still pre-1.0, so treat minor
            versions as capable of breaking changes and pin an exact version in production. The PHP
            and Go libraries are community maintained and move on their own schedule. All four talk to
            the same public API, so if a library lags behind you can drop to raw HTTP for that one
            call rather than wait.
          </Callout>
          <FeatureGrid
            items={[
              {
                title: 'Authentication handled',
                description: 'Sets the bearer header, and refuses to run if the key is missing rather than sending an unauthenticated request.',
                icon: KeyRound,
              },
              {
                title: 'Retries and backoff',
                description: 'Retries 429 and 5xx responses with exponential backoff, and honours Retry-After instead of guessing.',
                icon: Repeat,
              },
              {
                title: 'Signature verification',
                description: 'Verifies the timestamp and HMAC on a raw body, with constant-time comparison built in.',
                icon: Fingerprint,
              },
              {
                title: 'Cursor pagination',
                description: 'Follows next_cursor transparently so you can stream a large ledger into your own storage.',
                icon: ArrowLeftRight,
              },
            ]}
          />
          <P>
            Building something the libraries do not cover, or working in a language we do not ship?
            The API is documented fully above and the error bodies are consistent, so raw HTTP is a
            supported way to integrate, not a workaround. Send questions to{' '}
            <a
              className="font-medium text-foreground underline underline-offset-2"
              href="mailto:paypageapp@yahoo.com?subject=API%20or%20integration%20question"
            >
              paypageapp@yahoo.com
            </a>{' '}
            using the API or integration question subject line, and include the request id from the
            failing call.
          </P>
        </Section>

        <Section
          id="errors"
          eyebrow="07"
          title="Errors"
          description="Errors are JSON, always. The shape is stable, so one handler covers every endpoint."
        >
          <TermTable head={['Status', 'Code', 'What to do']} rows={errorRows} />
          <CodeBlock
            caption="A validation failure"
            code={`HTTP/1.1 400 Bad Request
Content-Type: application/json

{
  "error": {
    "code": "price_out_of_range",
    "message": "price must be an integer between 0 and 10000000 paise.",
    "param": "price",
    "request_id": "req_8f2c1a9e4b7d4c0a"
  }
}`}
          />
          <BulletList
            items={[
              'Never retry a 4xx. The request is wrong, and retrying it unchanged produces the same error and eats your rate limit.',
              'Retry a 429 after the interval in Retry-After, and retry a 5xx with exponential backoff and the same idempotency key.',
              'Log the request_id on every failure. It is the fastest way for us to find the exact request in our logs.',
              'Branch on error.code, not on the message text. Messages are written for humans and may be reworded.',
              'If you receive an error code that is not listed here, treat it as internal_error and retry once.',
            ]}
          />
        </Section>

        <Section
          id="rate-limits"
          eyebrow="08"
          title="Rate limits"
          description="Limits protect your integration as much as they protect ours. They are applied per API key, on a sliding window."
        >
          <StatGrid
            items={[
              { value: '60 / min', label: 'Read requests', hint: 'Applies to every GET endpoint' },
              { value: '10 / min', label: 'Write requests', hint: 'POST, PATCH, PUT and DELETE' },
              { value: '1,000 / day', label: 'Daily ceiling', hint: 'Reads and writes combined' },
              { value: 'HTTP 429', label: 'When you exceed it', hint: 'Retry-After carries the delay' },
            ]}
          />
          <SubSection title="Headers on every response">
            <TermTable head={['Header', 'Meaning']} rows={rateLimitHeaderRows} />
          </SubSection>
          <SubSection title="Staying under the limit">
            <BulletList
              items={[
                'Prefer webhooks to polling. A busy storefront polled every minute will hit the read ceiling long before the daily one.',
                'If you must poll, ask for limit 100 and back off exponentially from one minute up to fifteen.',
                'Queue writes rather than firing them concurrently. A burst of catalogue edits is the most common way to hit the write limit.',
                'Cache what does not change: a published product listing is safe to hold for a few minutes.',
                'Never wrap a 429 in a tight retry loop. Waiting is the fix, and Retry-After tells you exactly how long to wait.',
              ]}
            />
          </SubSection>
          <CodeBlock
            caption="A throttled response"
            code={`HTTP/1.1 429 Too Many Requests
Retry-After: 23
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1781234620`}
          />
          <Callout tone="note" title="Need a higher limit?">
            If a genuine integration needs more than 1,000 requests a day, tell us what you are
            building and roughly how many calls it makes. We raise limits per key rather than
            removing them, so the ceiling stays meaningful.
          </Callout>
        </Section>

        <Section
          id="versioning"
          eyebrow="09"
          title="Versioning"
          description="The version lives in the path, so a request always says which contract it expects. Pin it and nothing moves under you."
        >
          <SubSection title="What counts as a breaking change">
            <BulletList
              items={[
                'Removing or renaming a field, or changing what a field means.',
                'Changing the type of a field, such as amount from an integer to a string.',
                'Making an optional field required, or an accepted value invalid.',
                'Changing a default, a validation limit, or an error code that you branch on.',
                'Changing the shape of the error object itself.',
              ]}
            />
          </SubSection>
          <SubSection title="What can ship without a new version">
            <BulletList
              items={[
                'New endpoints and new fields on existing ones. Ignore anything you do not recognise.',
                'New values for an open field such as pricing_type. Treat an unknown value as unknown rather than as an error.',
                'New webhook events, new error codes, and wording changes in error messages.',
                'Rate limit changes, which are always announced before they take effect.',
              ]}
            />
          </SubSection>
          <SubSection title="Support windows">
            <TermTable
              head={['Stage', 'Notice given', 'What happens']}
              rows={[
                ['Deprecation announced', 'At least 90 days ahead', 'Email to the developer contact, a banner in the dashboard, and a Deprecation header on every response.'],
                ['Migration window', '90 days minimum', 'The old version keeps working. Our support replies with migration help inside the normal targets.'],
                ['Sunset', 'On the published date', 'Requests to the retired version return 410 with the version you should move to.'],
                ['v1 support', 'At least 12 months from launch', 'After that a successor version may be introduced, with the same 90-day notice.'],
              ]}
            />
          </SubSection>
          <Callout tone="note" title="Practical advice">
            Send the version explicitly on every call, as in the examples above, and do not parse it
            out of a URL to build the next one. Log the Deprecation and Sunset headers if you send
            them, so an upgrade is a planned task rather than a surprise incident.
          </Callout>
        </Section>

        <Section id="faq" eyebrow="10" title="Developer questions">
          <FaqList items={developerFaqs} />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Security & Compliance',
                description: 'How keys, data and disclosure are handled.',
                to: '/security',
                icon: ShieldCheck,
              },
              {
                title: 'Help Center',
                description: 'Dashboard walkthroughs for creators, written for humans.',
                to: '/help',
                icon: LifeBuoy,
              },
              {
                title: 'Terms & Conditions',
                description: 'The agreement that governs API access.',
                to: '/terms',
                icon: FileText,
              },
            ]}
          />
        </Section>

        <CtaBanner
          title="Get a key and make your first API call"
          description="Create a free account, mint a test key in Settings, and have a signed webhook endpoint live before you take your first rupee."
          primary={{ label: 'Create free account', onPress: () => navigate('/signup') }}
          secondary={{ label: 'Read the terms', onPress: () => navigate('/terms') }}
        />
      </div>
    </LegalShell>
  )
}