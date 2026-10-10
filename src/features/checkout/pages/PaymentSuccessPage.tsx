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
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn't find that payment"
          description="This link is incomplete or expired."
          onRetry={() => navigate('/')}
          retryLabel="Go home"
        />
      </div>
    )
  }

  if (statusQuery.isLoading && !statusQuery.data) {
    return <FullPageLoader label="Checking your payment…" />
  }

  if (statusQuery.isError && !statusQuery.data) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn't check payment"
          description="Network issue. Try again."
          isRetrying={statusQuery.isFetching}
          onRetry={() => void statusQuery.refetch()}
        />
      </div>
    )
  }

  const storefrontLink = username ? (
    <Link
      to={`/@${username}`}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <Store className="size-4" aria-hidden="true" />
      Back to storefront
    </Link>
  ) : null

  if (status === 'failed' || status === 'refunded') {
    return (
      <div className="page-narrow page-pad-airy">
        <div className="space-y-4 rounded-xl border border-border bg-surface p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto size-8 text-danger" aria-hidden="true" />
          <h1 className="text-balance text-xl font-bold leading-7 tracking-tight text-foreground">Payment didn't go through</h1>
          <p className="mx-auto max-w-md text-sm leading-5 text-muted">
            {status === 'refunded'
              ? 'Refunded. Contact the creator with questions.'
              : statusQuery.data?.is_free
                ? 'That slot was just booked. Pick another time.'
                : "Your payment didn't go through, so you haven't been charged."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onPress={() => navigate(-1)}>Try again</Button>
            {username ? (
              <Button variant="secondary" onPress={() => navigate(`/@${username}`)}>
                Back to storefront
              </Button>
            ) : (
              <Button variant="secondary" onPress={() => navigate('/')}>
                Go home
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const isFreePurchase = statusQuery.data?.is_free === true

  if (status === 'captured') {
    return (
      <div className="page-narrow page-pad-comfort space-y-6">
        <div className="space-y-3 text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden="true" />
          <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground">
            {isFreePurchase ? "You're all set" : 'Payment successful'}
          </h1>
          <p className="mx-auto max-w-md text-sm leading-5 text-muted">
            {statusQuery.data?.item_title ? (
              <>
                You got <span className="font-medium text-foreground">{statusQuery.data.item_title}</span>
                {isFreePurchase ? (
                  ' for free.'
                ) : statusQuery.data.amount ? (
                  <>
                    {' '}
                    for <Amount value={statusQuery.data.amount} className="font-medium" />
                  </>
                ) : (
                  '.'
                )}
              </>
            ) : isFreePurchase ? (
              'This was free.'
            ) : (
              'Payment confirmed.'
            )}
          </p>
        </div>

        {statusQuery.data?.slot_unavailable ? (
          <div className="space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-4 shadow-sm sm:p-5">
            <div className="flex items-center gap-2 text-sm font-semibold leading-5 text-warning-soft-foreground">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              Slot just taken
            </div>
            <p className="text-sm leading-5 text-warning-soft-foreground">
              Paid, but that slot was just booked. The creator will email{' '}
              <span className="font-medium text-foreground">{statusQuery.data?.buyer_email}</span> to
              arrange a refund or a new time.
            </p>
          </div>
        ) : isOrder ? (
          <DownloadAccessCard
            delivery={deliveryQuery.data}
            isLoading={deliveryQuery.isLoading}
            isError={deliveryQuery.isError}
            isRetrying={deliveryQuery.isFetching}
            onRetry={() => void deliveryQuery.refetch()}
          />
        ) : (
          <BookingConfirmationCard delivery={deliveryQuery.data} isLoading={deliveryQuery.isLoading} />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {storefrontLink ?? <span />}
          {profile ? (
            <Button variant="secondary" size="md" className="min-h-11" onPress={() => navigate('/dashboard')}>
              Go to dashboard
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="page-narrow page-pad-airy">
      <div className="space-y-4 rounded-xl border border-border bg-surface p-6 text-center shadow-sm sm:p-8">
        <Clock className="mx-auto size-9 text-muted" aria-hidden="true" />
        <StatusPill tone="amber" label="Confirming payment" />
        <h1 className="text-balance text-xl font-bold leading-7 tracking-tight text-foreground">Confirming payment…</h1>
        <p className="mx-auto max-w-md text-sm leading-5 text-muted">
          Takes a few seconds. Keep this page open.
        </p>
        {slow ? (
          <p className="text-xs leading-4 text-muted" role="status">
            Taking longer than usual. Safe to refresh.
          </p>
        ) : null}
        <Button
          variant="secondary"
          size="md"
          className="min-h-11"
          isPending={statusQuery.isFetching}
          onPress={() => void statusQuery.refetch()}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Check again
        </Button>
      </div>
    </div>
  )
}
