import { useState, FormEvent } from 'react'
import { Info, Loader2 } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Label, TextField, toast } from '@heroui/react'
import { createWithdrawal } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryClient'
import { useAuth } from '../../../hooks/useAuth'
import { formatInr } from '../../../lib/format'
import { cn } from '../../../lib/utils'

const MIN_WITHDRAWAL_AMOUNT = 100

interface WithdrawalRequestFormProps {
  availableBalance: number
  payoutReady: boolean
  onSuccess?: () => void
}

export function WithdrawalRequestForm({ availableBalance, payoutReady, onSuccess }: WithdrawalRequestFormProps) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: async (input: { amount: number; idempotencyKey: string }) => {
      return createWithdrawal(input)
    },
    onSuccess: (data: { already_exists?: boolean }) => {
      if (data.already_exists) {
        toast.warning('This withdrawal request was already submitted.')
      } else {
        toast.success(`Withdrawal request for ${formatInr(Number(amount))} submitted for review.`)
      }
      // Invalidate all finance queries
      queryClient.invalidateQueries({ queryKey: queryKeys.balance(user?.id ?? null) })
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions(user?.id ?? null) })
      queryClient.invalidateQueries({ queryKey: queryKeys.withdrawals(user?.id ?? null) })
      queryClient.invalidateQueries({ queryKey: queryKeys.overview(user?.id ?? null) })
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
      setLocalError('Enter a valid amount.')
      return
    }
    if (!Number.isInteger(numAmount)) {
      setLocalError('Amount must be in whole rupees (no decimals).')
      return
    }
    if (numAmount < MIN_WITHDRAWAL_AMOUNT) {
      setLocalError(`Minimum withdrawal amount is ${formatInr(MIN_WITHDRAWAL_AMOUNT, 0)}.`)
      return
    }
    if (numAmount > availableBalance) {
      setLocalError(`Insufficient balance. Available: ${formatInr(availableBalance)}.`)
      return
    }
    if (!payoutReady) {
      setLocalError('Please add your payout bank details in Settings before withdrawing.')
      return
    }

    const idempotencyKey = `wd_${user?.id}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
    mutation.mutate({ amount: numAmount, idempotencyKey })
  }

  const handleAmountChange = (value: string) => {
    // Only allow digits
    const digitsOnly = value.replace(/\D/g, '')
    setAmount(digitsOnly)
    setLocalError(null)
  }

  const isDisabled = mutation.isPending || !payoutReady || availableBalance < MIN_WITHDRAWAL_AMOUNT

  return (
    <form onSubmit={handleSubmit}>
      <div className="space-y-4">
        <TextField id="amount" name="amount" fullWidth isDisabled={mutation.isPending} className="text-lg tabular-nums">
          <Label>
            Withdrawal amount
            <span className="text-danger" aria-hidden="true"> *</span>
          </Label>
          <input
            type="text"
            value={amount}
            onChange={(e) => handleAmountChange(e.target.value)}
            placeholder="Enter amount in ₹"
            inputMode="numeric"
            className={cn(localError && 'border-danger')}
          />
          <p className="mt-1.5 text-xs font-medium leading-4 text-danger" role="alert">
            {localError || (amount && Number(amount) > availableBalance ? `Exceeds available balance (${formatInr(availableBalance)})` : '')}
          </p>
        </TextField>

        <div className="rounded-xl border border-border bg-surface-secondary p-4 text-sm leading-5 text-muted shadow-sm">
          <div className="mb-2 flex items-center gap-2">
            <Info className="size-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold text-foreground">Withdrawal details</span>
          </div>
          <ul className="list-disc space-y-1.5 pl-6">
            <li>Minimum withdrawal: {formatInr(MIN_WITHDRAWAL_AMOUNT, 0)}</li>
            <li>Whole rupees only (no decimals)</li>
            <li>Only your NET earnings are withdrawable (platform commission already deducted)</li>
            <li>Requests are reviewed by our team before the money is sent</li>
            <li>If a request is rejected, the amount is automatically restored to your balance</li>
          </ul>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full sm:w-auto"
          isDisabled={isDisabled}
          isPending={mutation.isPending}
        >
          {mutation.isPending ? (
            <>
              <Loader2 className="size-4 animate-spin mr-2" aria-hidden="true" />
              Processing...
            </>
          ) : (
            'Request Withdrawal'
          )}
        </Button>
      </div>
    </form>
  )
}