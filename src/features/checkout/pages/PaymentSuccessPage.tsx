import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, Store } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { ErrorState } from '../../../components/ui/ErrorState'
import { FullPageLoader } from '../../../components/ui/LoadingState'
import { StatusPill } from '../../../components/ui/StatusPill'
import { useAuth } from '../../../hooks/useAuth'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { useDelivery, usePaymentStatus, useVerifyPayment } from '../hooks/useCheckout'
import { clearPendingVerification, readPendingVerification } from '../lib/idempotency'
import { BookingConfirmationCard } from '../components/BookingConfirmationCard'
import { DownloadAccessCard } from '../components/DownloadAccessCard'

export function PaymentSuccessPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const paymentId = searchParams.get('payment')
  const username = searchParams.get('username')
  const { profile } = useAuth()

  useDocumentTitle('Payment successful')

  const [poll, setPoll] = useState(true)
  const statusQuery = usePaymentStatus(paymentId, poll)
  const status = statusQuery.data?.status
  const terminal = status === 'captured' || status === 'failed' || status === 'refunded'

  useEffect(() => {
    if (terminal && poll) setPoll(false)
  }, [terminal, poll])

  const verify = useVerifyPayment()
  const reconcileRef = useRef(false)
  useEffect(() => {
    if (!paymentId || reconcileRef.current) return
    reconcileRef.current = true
    const pending = readPendingVerification(paymentId)
    if (!pending) return
    verify.mutate(
      { payment_id: paymentId, ...pending },
      {
        onSuccess: (data) => {
          if (data.status === 'captured' || data.status === 'failed' || data.status === 'refunded') {
            clearPendingVerification(paymentId)
          }
        },
      },
    )
  }, [paymentId, verify])

  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (terminal || !paymentId) return
    const timer = setTimeout(() => setSlow(true), 45_000)
    return () => clearTimeout(timer)
  }, [terminal, paymentId])

  const isOrder = statusQuery.data?.reference_type === 'order'
  const deliveryQuery = useDelivery(paymentId, status === 'captured')

  if (!paymentId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <ErrorState
          title="We couldn’t find that payment"
          description="The link may be incomplete or has expired."
          onRetry={() => navigate('/')}
          retryLabel="Go to home"
        />
      </div>
    )
  }

  if (statusQuery.isLoading && !statusQuery.data) {
    return <FullPageLoader label="Checking your payment…" />
  }

  if (statusQuery.isError && !statusQuery.data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <ErrorState
          title="We couldn’t check your payment"
          description="This is usually a temporary network problem. Please try again."
          onRetry={() => void statusQuery.refetch()}
        />
      </div>
    )
  }

  const storefrontLink = username ? (
    <Link
      to={`/@${username}`}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
    >
      <Store className="size-4" aria-hidden="true" />
      Back to storefront
    </Link>
  ) : null

  if (status === 'failed' || status === 'refunded') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="space-y-4 rounded-2xl border border-border bg-surface p-6 text-center">
          <AlertTriangle className="mx-auto size-8 text-danger" aria-hidden="true" />
          <h1 className="text-xl font-bold text-foreground">Payment not completed</h1>
          <p className="text-sm text-muted">
            {status === 'refunded'
              ? 'This payment was refunded. If you have questions, contact the creator.'
              : 'Your payment didn’t go through, so you haven’t been charged.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onPress={() => navigate(-1)}>Try again</Button>
            {username ? (
              <Button variant="secondary" onPress={() => navigate(`/@${username}`)}>
                Back to storefront
              </Button>
            ) : (
              <Button variant="secondary" onPress={() => navigate('/')}>
                Go to home
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (status === 'captured') {
    return (
      <div className="mx-auto max-w-2xl space-y-5 px-4 py-10 sm:py-14">
        <div className="space-y-3 text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden="true" />
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Payment successful</h1>
          <p className="text-sm text-muted">
            {statusQuery.data?.item_title ? (
              <>
                You bought <span className="font-medium text-foreground">{statusQuery.data.item_title}</span>
                {statusQuery.data.amount ? (
                  <>
                    {' '}
                    for <Amount value={statusQuery.data.amount} className="font-medium" />
                  </>
                ) : null}
                .
              </>
            ) : (
              'Your payment has been confirmed.'
            )}
          </p>
        </div>

        {statusQuery.data?.slot_unavailable ? (
          <div className="space-y-2 rounded-2xl border border-warning/40 bg-warning-soft p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
              Slot was taken
            </div>
            <p className="text-sm text-muted">
              Your payment was received, but the time slot was booked by someone else moments before.
              The creator will contact you at{' '}
              <span className="font-medium text-foreground">{statusQuery.data?.buyer_email}</span> to
              arrange a refund or a new time.
            </p>
          </div>
        ) : isOrder ? (
          <DownloadAccessCard
            delivery={deliveryQuery.data}
            isLoading={deliveryQuery.isLoading}
            isError={deliveryQuery.isError}
            onRetry={() => void deliveryQuery.refetch()}
          />
        ) : (
          <BookingConfirmationCard delivery={deliveryQuery.data} isLoading={deliveryQuery.isLoading} />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {storefrontLink ?? <span />}
          {profile ? (
            <Button variant="secondary" size="sm" onPress={() => navigate('/dashboard')}>
              Go to dashboard
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-8 text-center">
        <Clock className="mx-auto size-9 text-accent" aria-hidden="true" />
        <StatusPill tone="amber" label="Confirming payment" />
        <h1 className="text-xl font-bold text-foreground">Confirming your payment…</h1>
        <p className="text-sm text-muted">
          This usually takes a few seconds. Please don’t close this page — we’ll show your
          confirmation here as soon as the payment provider confirms it.
        </p>
        {slow ? (
          <p className="text-xs text-muted" role="status">
            This is taking longer than usual. Your payment is safe — you can refresh to check again.
          </p>
        ) : null}
        <Button variant="secondary" size="sm" onPress={() => void statusQuery.refetch()}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Check again
        </Button>
      </div>
    </div>
  )
}
