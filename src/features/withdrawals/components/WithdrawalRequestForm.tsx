import { useState, useRef, FormEvent } from 'react'
import { Info, Loader2, Lock, ShieldCheck, Wallet } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Label, TextField, toast } from '@heroui/react'
import { createWithdrawal } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import { useAuth } from '../../../hooks/useAuth'
import { usePlatformSettings } from '../../../hooks/usePlatformSettings'
import { formatInr } from '../../../lib/format'
import { cn } from '../../../lib/utils'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { insufficientBalanceMessage, withdrawalLockedLine } from '../lib/lockedMoneyCopy'
import { clearWithdrawalIdempotencyKey, withdrawalIdempotencyKey } from '../lib/idempotency'

const DEFAULT_MIN_WITHDRAWAL_AMOUNT = 100

interface WithdrawalRequestFormProps {
  /**
   * Server-computed spendable figure (ledger minus locked clipping rewards),
   * never a client-side subtraction — the value the caller passes is the
   * `available` the server produced (docs §4).
   */
  availableBalance: number
  /**
   * Locked clipping rewards (server-sourced: the RPC's `locked_clips` or
   * `creator_clipped_summary.locked_total`). Drives the muted lock line and
   * the specific insufficient-balance message. Defaults to 0 — pre-Phase-9
   * behaviour, no empty lock row (docs §9).
   */
  lockedClips?: number
  payoutReady: boolean
  onSuccess?: () => void
}

export function WithdrawalRequestForm({
  availableBalance,
  lockedClips = 0,
  payoutReady,
  onSuccess,
}: WithdrawalRequestFormProps) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  /**
   * The attempt currently in flight, captured so the success handler can
   * release exactly the key that was submitted (the `amount` state may already
   * have moved on by the time the response lands).
   */
  const submittedAttempt = useRef<{ userId: string; amount: number } | null>(null)

  // Minimum withdrawal is platform config (Phase 13). Server re-checks it at
  // reservation time via create_withdrawal_reservation; this is the client
  // mirror used for inline validation and the quick-amount shortcut.
  const platformSettings = usePlatformSettings()
  const minimumWithdrawal =
    typeof platformSettings.data?.minimum_withdrawal_amount === 'number'
      ? platformSettings.data.minimum_withdrawal_amount
      : DEFAULT_MIN_WITHDRAWAL_AMOUNT

  const mutation = useMutation({
    mutationFn: async (input: { amount: number; idempotencyKey: string }) => {
      return createWithdrawal(input)
    },
    onSuccess: (data: { already_exists?: boolean }) => {
      if (data.already_exists) {
        toast.warning('This withdrawal was already submitted — no duplicate created.')
      } else {
        toast.success(`Withdrawal request for ${formatInr(Number(amount))} submitted for review.`)
      }
      // The attempt is settled server-side (new or replayed): release its key so
      // a later withdrawal of the same amount is a genuinely new intent.
      if (submittedAttempt.current) {
        clearWithdrawalIdempotencyKey(
          submittedAttempt.current.userId,
          submittedAttempt.current.amount,
        )
        submittedAttempt.current = null
      }
      // Invalidate all finance queries (clips summary too: it carries the
      // spendable/locked figures this form quotes)
      queryClient.invalidateQueries({ queryKey: queryKeys.balance(user?.id ?? null) })
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions(user?.id ?? null) })
      queryClient.invalidateQueries({ queryKey: queryKeys.withdrawals(user?.id ?? null) })
      queryClient.invalidateQueries({ queryKey: queryKeys.overview(user?.id ?? null) })
      queryClient.invalidateQueries({ queryKey: queryKeys.clipsSummary(user?.id ?? null) })
      onSuccess?.()
      setAmount('')
    },
    onError: (error: Error) => {
      toast.danger(error.message)
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setLocalError(null)

    const numAmount = Number(amount)

    // Client-side validation
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setLocalError('Enter an amount greater than ₹0.')
      return
    }
    if (!Number.isInteger(numAmount)) {
      setLocalError('Enter whole rupees only — no paise or decimals.')
      return
    }
    if (numAmount < minimumWithdrawal) {
      setLocalError(`Minimum withdrawal is ${formatInr(minimumWithdrawal, 0)}.`)
      return
    }
    if (numAmount > availableBalance) {
      // Specific when locked money exists, generic otherwise (docs §15); a
      // submission the server refuses still shows the server's own message —
      // this is only the pre-submit mirror.
      setLocalError(insufficientBalanceMessage(availableBalance, lockedClips))
      return
    }
    if (!payoutReady) {
      setLocalError('Add your bank details in Settings → Payout details before withdrawing.')
      return
    }

    // Banking-grade confirmation: show WHO / WHAT / HOW MUCH / DESTINATION
    // before the irreversible ledger reservation.
    setConfirmOpen(true)
  }

  const handleConfirmWithdraw = () => {
    const numAmount = Number(amount)
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setConfirmOpen(false)
      return
    }
    // The key is derived from (creator, amount) and persisted, so a double
    // submit, a retry after a timeout, or a stale second tab all reuse ONE key
    // — and the server's idempotent reservation can only debit once.
    const userId = user?.id ?? 'anonymous'
    submittedAttempt.current = { userId, amount: numAmount }
    mutation.mutate(
      { amount: numAmount, idempotencyKey: withdrawalIdempotencyKey(userId, numAmount) },
      { onSettled: () => setConfirmOpen(false) },
    )
  }

  const pendingAmount = Number(amount) || 0
  const lockedLine = withdrawalLockedLine(lockedClips)

  const handleAmountChange = (value: string) => {
    // Only allow digits
    const digitsOnly = value.replace(/\D/g, '')
    setAmount(digitsOnly)
    setLocalError(null)
  }

  const isDisabled = mutation.isPending || !payoutReady || availableBalance < minimumWithdrawal

  const exceedsBalance = amount !== '' && Number(amount) > availableBalance
  const remaining = Math.max(0, availableBalance - pendingAmount)
  const maxWhole = Math.floor(availableBalance)

  const quickAmounts: { label: string; value: number }[] = [
    { label: `Min ${formatInr(minimumWithdrawal, 0)}`, value: minimumWithdrawal },
    { label: '₹500', value: 500 },
    { label: 'Max', value: maxWhole },
  ]

  return (
    <form onSubmit={handleSubmit}>
      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-separator px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
              <Wallet className="size-4" aria-hidden="true" />
            </span>
            <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">
              Request a withdrawal
            </h2>
          </div>
          <span className="rounded-full bg-surface-secondary px-3 py-1 text-xs font-semibold leading-4 text-muted">
            Available: {formatInr(availableBalance)}
          </span>
        </div>

        <div className="space-y-4 px-4 py-4 sm:px-5">
          {lockedLine ? (
            <p className="flex items-start gap-2 rounded-xl bg-surface-secondary px-3 py-2.5 text-xs leading-4 text-muted">
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{lockedLine}</span>
            </p>
          ) : null}
          <TextField
            id="amount"
            name="amount"
            fullWidth
            isDisabled={mutation.isPending}
          >
            <Label>
              Amount in rupees
              <span className="text-danger" aria-hidden="true"> *</span>
            </Label>
            <div
              className={cn(
                'mt-1.5 flex items-center gap-1 rounded-xl border border-border bg-surface px-4 transition-colors focus-within:border-focus',
                localError && 'border-danger',
              )}
            >
              <span className="text-xl font-semibold text-muted" aria-hidden="true">
                ₹
              </span>
              <input
                type="text"
                value={amount}
                onChange={(e) => handleAmountChange(e.target.value)}
                placeholder="0"
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="done"
                aria-invalid={Boolean(localError)}
                aria-describedby="withdraw-amount-hint"
                className="h-14 w-full bg-transparent text-3xl font-bold tabular-nums text-foreground outline-none placeholder:text-muted/40"
              />
            </div>
            <p id="withdraw-amount-hint" className="mt-1.5 min-h-4 text-xs font-medium leading-4 text-danger" role="alert">
              {localError || (exceedsBalance ? `Amount exceeds your available balance of ${formatInr(availableBalance)}` : '')}
            </p>
          </TextField>

          <div className="flex flex-wrap gap-2">
            {quickAmounts.map((chip) => (
              <Button
                key={chip.label}
                type="button"
                variant="secondary"
                size="md"
                className="min-h-11"
                isDisabled={mutation.isPending || chip.value < minimumWithdrawal || chip.value > availableBalance}
                onPress={() => {
                  setAmount(String(chip.value))
                  setLocalError(null)
                }}
              >
                {chip.label}
              </Button>
            ))}
          </div>

          <dl className="divide-y divide-separator rounded-xl bg-surface-secondary px-4 text-sm leading-5">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted">Withdrawal amount</dt>
              <dd className="font-semibold tabular-nums text-foreground">{formatInr(pendingAmount, 0)}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted">Remaining balance</dt>
              <dd className="font-semibold tabular-nums text-foreground">{formatInr(remaining)}</dd>
            </div>
          </dl>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            className="min-h-12"
            isDisabled={isDisabled}
            isPending={mutation.isPending}
          >
            {mutation.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin mr-2" aria-hidden="true" />
                Processing...
              </>
            ) : (
              'Review withdrawal'
            )}
          </Button>

          <div className="flex items-start gap-2 text-xs leading-4 text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <p>
              Minimum {formatInr(minimumWithdrawal, 0)} · whole rupees only · net earnings only.
              Requests are reviewed before payout; rejected amounts are returned automatically.
            </p>
          </div>
          <p className="flex items-center gap-1.5 text-xs leading-4 text-muted">
            <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
            This amount is reserved from your balance immediately to prevent duplicate withdrawals.
          </p>
        </div>
      </section>

      <ConfirmDialog
        isOpen={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Confirm withdrawal"
        confirmLabel="Confirm withdrawal"
        isPending={mutation.isPending}
        onConfirm={handleConfirmWithdraw}
        description={
          <span className="block space-y-1.5">
            <span className="flex items-center justify-between gap-4">
              <span>Amount</span>
              <strong className="text-foreground">{formatInr(pendingAmount)}</strong>
            </span>
            <span className="flex items-center justify-between gap-4">
              <span>Fee</span>
              <strong className="text-foreground">No fee (₹0)</strong>
            </span>
            <span className="flex items-center justify-between gap-4">
              <span>You'll receive</span>
              <strong className="text-foreground">{formatInr(pendingAmount)}</strong>
            </span>
            <span className="flex items-center justify-between gap-4">
              <span>Destination</span>
              <strong className="text-foreground">Verified payout account</strong>
            </span>
            <span className="block pt-1">
              Balance after this withdrawal: {formatInr(Math.max(0, availableBalance - pendingAmount))}.
              You can't cancel this once it's approved.
            </span>
          </span>
        }
      />
    </form>
  )
}
