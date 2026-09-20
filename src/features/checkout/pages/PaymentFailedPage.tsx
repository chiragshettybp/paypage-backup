import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { Clock, Store, XCircle } from 'lucide-react'
import { ErrorState } from '../../../components/ui/ErrorState'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { usePaymentStatus } from '../hooks/useCheckout'

type FailureReason = 'cancelled' | 'failed' | 'timeout'

const COPY: Record<FailureReason, { title: string; description: string }> = {
  cancelled: {
    title: 'Payment cancelled',
    description: 'You closed the payment window before finishing. You haven’t been charged.',
  },
  failed: {
    title: 'Payment failed',
    description:
      'The payment didn’t go through. No money has left your account — you can try again safely.',
  },
  timeout: {
    title: 'Payment wasn’t completed',
    description:
      'We didn’t hear back from the payment provider in time. If you were charged, your payment will still be confirmed and emailed to you.',
  },
}

function parseReason(value: string | null): FailureReason {
  return value === 'failed' || value === 'timeout' ? value : 'cancelled'
}

export function PaymentFailedPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const paymentId = searchParams.get('payment')
  const reason = parseReason(searchParams.get('reason'))
  const username = searchParams.get('username')
  const type = searchParams.get('type')
  const id = searchParams.get('id')
  const slot = searchParams.get('slot')

  useDocumentTitle('Payment failed')

  const statusQuery = usePaymentStatus(paymentId, false)
  const status = statusQuery.data?.status

  if (status === 'captured') {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="Good news — your payment went through"
          description="We’ve confirmed your payment after all. Open your confirmation to continue."
          onRetry={() => navigate(`/payment/success?payment=${paymentId}`)}
          retryLabel="View confirmation"
        />
      </div>
    )
  }

  const copy = COPY[reason]

  let retryPath: string | null = null
  if (username && type === 'product' && id) retryPath = `/@${username}/product/${id}`
  else if (username && type === 'session' && id) retryPath = `/@${username}/session/${id}`

  const retryHref = retryPath
    ? `${retryPath}${type === 'session' && slot ? `?slot=${slot}` : ''}`
    : null

  return (
    <div className="page-narrow page-pad-airy">
      <div className="space-y-5 rounded-xl border border-border bg-surface p-6 text-center shadow-sm sm:p-8">
        <XCircle className="mx-auto size-10 text-danger" aria-hidden="true" />
        <div className="space-y-2">
          <h1 className="text-balance text-xl font-bold leading-7 tracking-tight text-foreground">{copy.title}</h1>
          <p className="mx-auto max-w-md text-sm leading-5 text-muted">{copy.description}</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {retryHref ? (
            <Button className="min-h-11" onPress={() => navigate(retryHref)}>Try again</Button>
          ) : (
            <Button className="min-h-11" onPress={() => navigate(-1)}>Go back</Button>
          )}
          {username ? (
            <Button variant="secondary" className="min-h-11" onPress={() => navigate(`/@${username}`)}>
              <Store className="size-4" aria-hidden="true" />
              Back to storefront
            </Button>
          ) : (
            <Button variant="secondary" onPress={() => navigate('/')}>
              Go to home
            </Button>
          )}
        </div>

        {statusQuery.isLoading || status === 'created' || status === 'pending' || status === 'authorized' ? (
          <p className="inline-flex items-center gap-2 text-xs text-muted" role="status">
            <Clock className="size-3.5" aria-hidden="true" />
            Checking with the payment provider…
          </p>
        ) : null}

        {type === 'session' && id && username ? (
          <p className="text-xs text-muted">
            Tip: pick a different time on the{' '}
            <Link to={retryPath ?? `/@${username}`} className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              session page
            </Link>
            .
          </p>
        ) : null}
      </div>
    </div>
  )
}
