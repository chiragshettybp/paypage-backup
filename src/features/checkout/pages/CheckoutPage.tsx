import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@heroui/react'
import { Lock, ShoppingBag } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { ErrorState } from '../../../components/ui/ErrorState'
import { FullPageLoader } from '../../../components/ui/LoadingState'
import { useAuth } from '../../../hooks/useAuth'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { ACCENT_COLOR_DEFAULT, APP_NAME } from '../../../lib/constants'
import { env, isRazorpayConfigured } from '../../../lib/config'
import { errorMessage } from '../../../lib/validators'
import type { CreateCheckoutIntentInput } from '../../../lib/api'
import { useCheckoutItem, useCreateCheckoutIntent, useVerifyPayment } from '../hooks/useCheckout'
import {
  checkoutIdempotencyKey,
  clearCheckoutIdempotencyKey,
  clearPendingVerification,
  savePendingVerification,
} from '../lib/idempotency'
import { loadRazorpay, openRazorpayCheckout } from '../lib/razorpay'
import { BuyerDetailsForm } from '../components/BuyerDetailsForm'
import { OrderSummaryCard } from '../components/OrderSummaryCard'
import { ProcessingModal } from '../components/ProcessingModal'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isCheckoutType(value: string | undefined): value is 'product' | 'session' {
  return value === 'product' || value === 'session'
}

export function CheckoutPage() {
  const { type, id } = useParams<{ type: string; id: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { profile, email } = useAuth()

  const slotId = searchParams.get('slot')
  const validType = isCheckoutType(type)
  const itemQuery = useCheckoutItem(
    validType ? type : 'product',
    validType ? (id ?? null) : null,
    slotId,
  )

  const createIntent = useCreateCheckoutIntent()
  const verify = useVerifyPayment()

  const [name, setName] = useState('')
  const [buyerEmail, setBuyerEmail] = useState('')
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({})
  const [prefilled, setPrefilled] = useState(false)
  const [stage, setStage] = useState<'idle' | 'creating' | 'awaiting' | 'verifying'>('idle')
  const payingRef = useRef(false)

  useDocumentTitle('Checkout')

  useEffect(() => {
    if (prefilled) return
    if (profile || email) {
      setName((current) => current || profile?.name || '')
      setBuyerEmail((current) => current || email || '')
      setPrefilled(true)
    }
  }, [profile, email, prefilled])

  const item = itemQuery.data ?? null
  const idempotencyScope = useMemo(
    () => `${validType ? type : 'product'}:${id ?? ''}:${slotId ?? 'none'}`,
    [validType, type, id, slotId],
  )

  if (!validType || !id) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="Checkout not found"
          description="This checkout link is invalid or has expired."
          onRetry={() => navigate('/')}
          retryLabel="Go to home"
        />
      </div>
    )
  }

  if (itemQuery.isLoading) return <FullPageLoader label="Preparing checkout…" />

  if (itemQuery.isError) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn’t load this checkout"
          description="Something went wrong while preparing your order. Please try again."
          isRetrying={itemQuery.isFetching}
          onRetry={() => void itemQuery.refetch()}
        />
      </div>
    )
  }

  if (!item) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title={type === 'session' ? 'That time slot is no longer available' : 'This item is no longer available'}
          description={
            type === 'session'
              ? 'Someone may have just booked it. Head back to the session to pick another time.'
              : 'The creator may have unpublished it. Head back to the storefront to browse other items.'
          }
          onRetry={() => navigate(-1)}
          retryLabel="Go back"
        />
      </div>
    )
  }

  const isBusy = stage !== 'idle' || createIntent.isPending || verify.isPending
  const canPay = isRazorpayConfigured && item.price > 0

  function validate(): boolean {
    const next: { name?: string; email?: string } = {}
    if (!name.trim()) next.name = 'Please enter your name.'
    if (!buyerEmail.trim()) next.email = 'Please enter your email address.'
    else if (!EMAIL_RE.test(buyerEmail.trim())) next.email = 'Please enter a valid email address.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handlePay() {
    if (isBusy || !item || payingRef.current) return
    if (!isCheckoutType(type) || !id) return
    if (!validate()) return

    payingRef.current = true
    setStage('creating')
    try {
      const loaded = await loadRazorpay()
      if (!loaded) {
        setStage('idle')
        toast.danger('Could not load the secure payment window. Check your connection and try again.')
        return
      }

      const input: CreateCheckoutIntentInput = {
        type,
        id,
        slotId: type === 'session' ? (slotId ?? undefined) : undefined,
        buyerName: name.trim(),
        buyerEmail: buyerEmail.trim().toLowerCase(),
        idempotencyKey: checkoutIdempotencyKey(idempotencyScope),
      }

      const intent = await createIntent.mutateAsync(input)
      if (!intent) {
        setStage('idle')
        toast.danger('Could not start checkout. Please try again.')
        return
      }
      const usernameParam = item.creator_username ? `&username=${item.creator_username}` : ''
      if (intent.status === 'captured') {
        clearCheckoutIdempotencyKey(idempotencyScope)
        navigate(`/payment/success?payment=${intent.payment_id}${usernameParam}`, { replace: true })
        return
      }

      setStage('awaiting')
      const outcome = await openRazorpayCheckout({
        key: env.razorpayKeyId,
        amount: intent.amount,
        currency: intent.currency,
        name: APP_NAME,
        description: intent.item.title,
        order_id: intent.razorpay_order_id ?? '',
        prefill: { name: name.trim(), email: buyerEmail.trim().toLowerCase() },
        notes: { payment_id: intent.payment_id },
        theme: { color: ACCENT_COLOR_DEFAULT },
      })

      if (outcome.status === 'unavailable') {
        setStage('idle')
        toast.danger('The secure payment window could not open. Please try again.')
        return
      }

      if (outcome.status === 'dismissed' || outcome.status === 'failed') {
        clearCheckoutIdempotencyKey(idempotencyScope)
        setStage('idle')
        const reason = outcome.status === 'failed' ? 'failed' : 'cancelled'
        if (outcome.status === 'failed') toast.danger(outcome.reason)
        navigate(
          `/payment/failed?payment=${intent.payment_id}&reason=${reason}&type=${type}&id=${id}${
            slotId ? `&slot=${slotId}` : ''
          }${usernameParam}`,
        )
        return
      }

      savePendingVerification(intent.payment_id, {
        razorpay_order_id: outcome.result.razorpay_order_id,
        razorpay_payment_id: outcome.result.razorpay_payment_id,
        razorpay_signature: outcome.result.razorpay_signature,
      })

      setStage('verifying')
      try {
        const verified = await verify.mutateAsync({
          payment_id: intent.payment_id,
          razorpay_order_id: outcome.result.razorpay_order_id,
          razorpay_payment_id: outcome.result.razorpay_payment_id,
          razorpay_signature: outcome.result.razorpay_signature,
        })
        // Verified here — success page only needs to poll, not re-capture.
        // Clear so it doesn't fire a concurrent confirm alongside the webhook.
        if (verified.status === 'captured' || verified.status === 'failed' || verified.status === 'refunded') {
          clearPendingVerification(intent.payment_id)
        }
      } catch {
        // The success page reconciles + polls the server state, so this is recoverable.
      }
      clearCheckoutIdempotencyKey(idempotencyScope)
      setStage('idle')
      navigate(`/payment/success?payment=${intent.payment_id}${usernameParam}`)
    } catch (error) {
      setStage('idle')
      toast.danger(errorMessage(error))
    } finally {
      payingRef.current = false
    }
  }

  return (
    <div className="page-narrow page-pad-comfort">
      <div className="mb-6 flex items-center gap-2 text-sm leading-5 text-muted">
        <ShoppingBag className="size-4" aria-hidden="true" />
        <h1 className="text-sm font-normal leading-5">Secure checkout</h1>
      </div>

      <div className="space-y-5">
        <OrderSummaryCard item={item} />
        <BuyerDetailsForm
          name={name}
          email={buyerEmail}
          onNameChange={(value) => {
            setName(value)
            if (errors.name) setErrors((current) => ({ ...current, name: undefined }))
          }}
          onEmailChange={(value) => {
            setBuyerEmail(value)
            if (errors.email) setErrors((current) => ({ ...current, email: undefined }))
          }}
          nameError={errors.name ?? null}
          emailError={errors.email ?? null}
          isDisabled={isBusy}
        />

        {!canPay ? (
          <p role="note" className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm leading-5 text-warning-soft-foreground">
            Online payments aren’t available right now. Please try again later.
          </p>
        ) : null}

        <Button fullWidth size="lg" className="min-h-12" isPending={isBusy} isDisabled={!canPay || isBusy} onPress={handlePay}>
          <Lock className="size-4" aria-hidden="true" />
          Pay <Amount value={item.price} /> securely
        </Button>

        <p className="text-center text-xs leading-4 text-muted">
          Payments are processed securely by Razorpay. You’ll get a receipt by email.
        </p>
      </div>

      <ProcessingModal
        isOpen={stage === 'creating' || stage === 'verifying'}
        title={stage === 'verifying' ? 'Confirming your payment' : 'Opening secure payment'}
        description={
          stage === 'verifying'
            ? 'Please wait while we verify this with the payment provider.'
            : 'Contacting the payment provider…'
        }
      />
      {stage === 'awaiting' ? (
        <p
          role="status"
          className="rounded-xl border border-accent/30 bg-accent-soft p-4 text-center text-sm leading-5 text-accent-soft-foreground"
        >
          Secure Razorpay window is open — complete your payment there to continue. Do not refresh this page.
        </p>
      ) : null}
    </div>
  )
}
