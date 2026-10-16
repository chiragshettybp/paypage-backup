import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@heroui/react'
import { CheckCircle2, Lock, ShoppingBag } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { ErrorState } from '../../../components/ui/ErrorState'
import { FullPageLoader } from '../../../components/ui/LoadingState'
import { PayWhatYouLikeField } from '../../../components/ui/PayWhatYouLikeField'
import { Turnstile } from '../../../components/Turnstile'
import { captchaEnabled } from '../../../lib/captcha'
import { useAuth } from '../../../hooks/useAuth'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { ACCENT_COLOR_DEFAULT, APP_NAME } from '../../../lib/constants'
import { env, isRazorpayConfigured } from '../../../lib/config'
import { formatInrWhole } from '../../../lib/format'
import {
  getCheckoutAmount,
  getMinimumPrice,
  getSuggestedPrice,
  parseMoney,
  toPricingConfig,
  toMoneyInput,
} from '../../../lib/pricing'
import { errorMessage } from '../../../lib/validators'
import type { CreateCheckoutIntentInput } from '../../../lib/api'
import {
  useCheckoutItem,
  useCompleteFreePurchase,
  useCreateCheckoutIntent,
  useVerifyPayment,
} from '../hooks/useCheckout'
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
  const completeFree = useCompleteFreePurchase()
  const verify = useVerifyPayment()

  const [name, setName] = useState('')
  const [buyerEmail, setBuyerEmail] = useState('')
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({})
  const [prefilled, setPrefilled] = useState(false)
  const [stage, setStage] = useState<'idle' | 'creating' | 'awaiting' | 'verifying'>('idle')
  const [selectedAmount, setSelectedAmount] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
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

  /**
   * The pricing configuration, resolved once and reused for the selector, the
   * summary, the idempotency scope and the button label — so those can never
   * disagree about what is being charged.
   */
  const pricing = useMemo(() => toPricingConfig(item ?? {}), [item])
  const needsCustomerChoice = item !== null && pricing.type === 'customer_decides'
  const resolvedAmount = useMemo(
    () => getCheckoutAmount(pricing, selectedAmount),
    [pricing, selectedAmount],
  )

  // Seed the choice so the recommended amount is preselected, then reset whenever
  // the item (or its pricing) changes so a previous amount is never carried over.
  useEffect(() => {
    if (!item || !needsCustomerChoice) {
      setSelectedAmount('')
      return
    }
    setSelectedAmount(toMoneyInput(getSuggestedPrice(pricing) ?? getMinimumPrice(pricing)))
  }, [item, needsCustomerChoice, pricing])

  const idempotencyScope = useMemo(
    () => `${validType ? type : 'product'}:${id ?? ''}:${slotId ?? 'none'}:${resolvedAmount ?? 'unset'}`,
    [validType, type, id, slotId, resolvedAmount],
  )

  if (!validType || !id) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="Checkout unavailable"
          description="This link is invalid or expired."
          onRetry={() => navigate('/')}
          retryLabel="Go home"
        />
      </div>
    )
  }

  if (itemQuery.isLoading) return <FullPageLoader label="Preparing checkout…" />

  if (itemQuery.isError) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn't load checkout"
          description="Check your connection and try again."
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
          title={type === 'session' ? 'This slot is booked' : 'This item is unavailable'}
          description={
            type === 'session'
              ? 'Pick another time on the session page.'
              : 'It was removed. Browse other items on the storefront.'
          }
          onRetry={() => navigate(-1)}
          retryLabel="Go back"
        />
      </div>
    )
  }

  const isBusy = stage !== 'idle' || createIntent.isPending || completeFree.isPending || verify.isPending

  /** ₹0 never reaches a gateway, so it needs no Razorpay configuration. */
  const isFreeAmount = resolvedAmount === 0
  const amountIsValid = resolvedAmount !== null
  const canPay = amountIsValid && (isFreeAmount || isRazorpayConfigured)

  function validate(): boolean {
    const next: { name?: string; email?: string } = {}
    if (!name.trim()) next.name = 'Enter your name.'
    if (!buyerEmail.trim()) next.email = 'Enter your email.'
    else if (!EMAIL_RE.test(buyerEmail.trim())) next.email = 'Enter a valid email.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handlePay() {
    if (isBusy || !item || payingRef.current) return
    if (!isCheckoutType(type) || !id) return
    if (!validate()) return
    if (resolvedAmount === null) {
      toast.danger('Choose an amount to continue.')
      return
    }
    if (captchaEnabled() && !captchaToken) {
      toast.danger('Please complete the CAPTCHA to continue.')
      return
    }

    payingRef.current = true
    setStage('creating')

    const input: CreateCheckoutIntentInput = {
      type,
      id,
      slotId: type === 'session' ? (slotId ?? undefined) : undefined,
      // Only sent for a customer-decided item; the server ignores it for a
      // fixed price and re-validates it against the configured minimum.
      ...(needsCustomerChoice ? { amount: resolvedAmount } : {}),
      buyerName: name.trim(),
      buyerEmail: buyerEmail.trim().toLowerCase(),
      idempotencyKey: checkoutIdempotencyKey(idempotencyScope),
      ...(captchaEnabled() && captchaToken ? { captcha_token: captchaToken } : {}),
    }
    const usernameParam = item.creator_username ? `&username=${item.creator_username}` : ''

    try {
      // ---- Free path -------------------------------------------------------
      // A ₹0 purchase is completed entirely server-side. No Razorpay order is
      // created and no gateway script is loaded.
      if (isFreeAmount) {
        const intent = await completeFree.mutateAsync(input)
        clearCheckoutIdempotencyKey(idempotencyScope)
        if (!intent) {
          setStage('idle')
          toast.danger("Couldn't complete your order. Try again.")
          return
        }
        setStage('idle')
        navigate(`/payment/success?payment=${intent.payment_id}${usernameParam}`, { replace: true })
        return
      }

      // ---- Paid path -------------------------------------------------------
      const loaded = await loadRazorpay()
      if (!loaded) {
        setStage('idle')
        toast.danger('Could not load the secure payment window. Check your connection and try again.')
        return
      }

      const intent = await createIntent.mutateAsync(input)
      if (!intent) {
        setStage('idle')
        toast.danger("Couldn't start checkout. Try again.")
        return
      }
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
        toast.danger("Payment window didn't open. Try again.")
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
        <OrderSummaryCard item={item} selectedAmount={selectedAmount} finalAmount={resolvedAmount} />

        {needsCustomerChoice ? (
          <div className="rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5">
            <PayWhatYouLikeField
              config={pricing}
              value={selectedAmount}
              onChange={setSelectedAmount}
              isDisabled={isBusy}
            />
          </div>
        ) : null}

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

        {!canPay && amountIsValid ? (
          <p role="note" className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm leading-5 text-warning-soft-foreground">
            Online payments are down. Try again later.
          </p>
        ) : null}

        {!amountIsValid ? (
          <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm leading-5 text-danger-soft-foreground">
            {parseMoney(selectedAmount) === null
              ? 'Enter a valid amount to continue.'
              : `Minimum is ${formatInrWhole(getMinimumPrice(pricing))}.`}
          </p>
        ) : null}

        <Turnstile onToken={setCaptchaToken} className="flex justify-center" />

        <Button
          fullWidth
          size="lg"
          className="min-h-12"
          isPending={isBusy}
          isDisabled={!canPay || isBusy || (captchaEnabled() && !captchaToken)}
          onPress={handlePay}
        >
          {isFreeAmount ? (
            <>
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Get for free
            </>
          ) : (
            <>
              <Lock className="size-4" aria-hidden="true" />
              Pay {resolvedAmount !== null ? <Amount value={resolvedAmount} /> : ''} securely
            </>
          )}
        </Button>

        <p className="text-center text-xs leading-4 text-muted">
          {isFreeAmount
            ? 'Free — instant access after you confirm.'
            : 'Secured by Razorpay. Receipt by email.'}
        </p>
      </div>

      <ProcessingModal
        isOpen={stage === 'creating' || stage === 'verifying'}
        title={stage === 'verifying' ? 'Confirming payment' : isFreeAmount ? 'Preparing your item' : 'Opening payment'}
        description={
          stage === 'verifying'
            ? 'Verifying with the payment provider…'
            : isFreeAmount
              ? 'Preparing your item…'
              : 'Connecting to Razorpay…'
        }
      />
      {stage === 'awaiting' ? (
        <p
          role="status"
          className="rounded-xl border border-accent/30 bg-accent-soft p-4 text-center text-sm leading-5 text-accent-soft-foreground"
        >
          Complete payment in the Razorpay window. Do not refresh this page.
        </p>
      ) : null}
    </div>
  )
}
