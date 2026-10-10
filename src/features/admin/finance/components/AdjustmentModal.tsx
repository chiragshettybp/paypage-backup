import { useEffect, useMemo, useState } from 'react'
import { Button, Modal } from '@heroui/react'
import { Search, X } from 'lucide-react'
import { FormField } from '../../../../components/ui/FormField'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { Amount } from '../../../../components/ui/Amount'
import { cn } from '../../../../lib/utils'
import { useAdminCreators } from '../../creators/hooks/useAdminCreators'
import { useAdminAddAdjustment } from '../hooks/useAdminFinance'
import type { AdminCreator } from '../../lib/types'

interface AdjustmentModalProps {
  isOpen: boolean
  onClose: () => void
}

const REASON_MIN = 10
const REASON_MAX = 280

export function AdjustmentModal({ isOpen, onClose }: AdjustmentModalProps) {
  const add = useAdminAddAdjustment()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [creatorId, setCreatorId] = useState('')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)

  const creators = useAdminCreators(debouncedQuery, 'all', '', 0)

  useEffect(() => {
    if (!isOpen) return
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [query, isOpen])

  useEffect(() => {
    if (!isOpen) {
      setQuery('')
      setDebouncedQuery('')
      setCreatorId('')
      setAmount('')
      setReason('')
      setConfirm('')
      setError(null)
    }
  }, [isOpen])

  const matching = useMemo(() => creators.data?.rows ?? [], [creators.data])

  const selected: AdminCreator | null = useMemo(
    () => (creatorId ? matching.find((row) => row.id === creatorId) ?? null : null),
    [creatorId, matching],
  )

  const rawAmount = useMemo(() => {
    const normalized = amount.trim().replace(/,/g, '')
    if (!normalized) return NaN
    const value = Number(normalized)
    return Number.isFinite(value) ? value : NaN
  }, [amount])

  const amountError = amount.trim() && Number.isNaN(rawAmount) ? 'Enter a valid amount (e.g. -2500 or 1500.50).' : null

  const reasonError =
    reason.length > 0 && reason.length < REASON_MIN ? `The reason must be at least ${REASON_MIN} characters.` : null

  const matchText = amount.trim() ? rawAmount.toFixed(2) : ''
  const confirmMatches = confirm === matchText && matchText !== ''
  const confirmError = confirm.length > 0 && !confirmMatches ? 'The confirmation must match the exact amount.' : null

  const canConfirm =
    Boolean(selected) &&
    !Number.isNaN(rawAmount) &&
    rawAmount !== 0 &&
    reason.trim().length >= REASON_MIN &&
    confirmMatches &&
    !add.isPending

  const after = selected && !Number.isNaN(rawAmount) ? Math.round((selected.balance + rawAmount) * 100) / 100 : null
  const isDebit = rawAmount < 0

  function resetError() {
    if (error) setError(null)
  }

  async function handleConfirm() {
    if (!canConfirm || !selected) return
    setError(null)
    try {
      const result = await add.run({ creator_id: selected.id, amount: rawAmount, reason: reason.trim() })
      if (result?.ok) onClose()
    } catch {
      // The mutation surfaced a toast with the failure detail; keep the modal open.
    }
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => { if (!open && !add.isPending) onClose() }}>
      <Modal.Backdrop isDismissable={!add.isPending}>
        <Modal.Container placement="center" size="md">
          <Modal.Dialog aria-label="Record a balance adjustment">
            <Modal.Header>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Adjustment
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={add.isPending} />
            </Modal.Header>
            <Modal.Body className="space-y-4">
              <p className="text-sm leading-5 text-muted">
                A manual, signed ledger write against a creator balance. Positive adds a credit, negative
                removes one. This writes directly to the ledger and is recorded in the audit trail.
              </p>

              <div className="space-y-2">
                <label htmlFor="adjustment-creator" className="text-sm font-medium leading-5 text-foreground">
                  Creator
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute inset-y-0 left-3 m-auto size-4 text-muted" aria-hidden="true" />
                  <input
                    id="adjustment-creator"
                    type="search"
                    role="searchbox"
                    value={query}
                    onChange={(event) => { setQuery(event.target.value) }}
                    placeholder="Search name, username or email…"
                    className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-9 text-sm leading-5 text-foreground transition-colors placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear creator search"
                      className="absolute inset-y-0 right-2.5 m-auto inline-flex size-6 items-center justify-center rounded-full text-muted hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
                <select
                  id="adjustment-creator-select"
                  aria-label="Pick the creator for this adjustment"
                  value={creatorId}
                  onChange={(event) => setCreatorId(event.target.value)}
                  className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <option value="">Select a creator…</option>
                  {matching.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}{row.username ? ` (@${row.username})` : ''} — {row.email}
                    </option>
                  ))}
                </select>
                <p className="text-xs leading-4 text-muted">
                  {selected ? 'Current balance:' : 'Type to narrow the list, then pick the creator.'}
                  {selected ? (
                    <span className="ml-1 font-medium tabular-nums text-foreground">
                      <Amount value={selected.balance} />
                    </span>
                  ) : null}
                </p>
              </div>

              <FormField
                id="adjustment-amount"
                label="Amount"
                value={amount}
                onChange={(value) => { setAmount(value); resetError() }}
                error={amountError ?? error}
                placeholder="e.g. -2500 or 1500.50"
                inputMode="decimal"
                autoComplete="off"
                description="Positive credits the balance, negative debits it."
              />

              <TextareaField
                id="adjustment-reason"
                label="Reason"
                value={reason}
                onChange={(value) => { setReason(value); resetError() }}
                error={reasonError}
                required
                description="Required — recorded with the audit trail."
                placeholder="e.g. refund reconciliation, support payout correction, commission error"
                maxLength={REASON_MAX}
                rows={3}
              />

              {selected && !Number.isNaN(rawAmount) && rawAmount !== 0 ? (
                <dl className="space-y-2 rounded-xl border border-border bg-surface-secondary/40 p-3 text-sm leading-5">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Balance before</dt>
                    <dd className="tabular-nums text-foreground">
                      <Amount value={selected.balance} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Adjustment</dt>
                    <dd className="tabular-nums">
                      <Amount value={rawAmount} signed tone={isDebit ? 'negative' : 'positive'} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-separator pt-2">
                    <dt className="font-medium text-foreground">Balance after</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      <Amount value={after} />
                    </dd>
                  </div>
                  {selected.balance + rawAmount < 0 ? (
                    <p className="text-xs leading-4 text-danger" role="status">
                      This would take the balance negative.
                    </p>
                  ) : null}
                </dl>
              ) : null}

              <div className="space-y-2">
                <p className="text-sm font-medium leading-5 text-foreground">
                  Type the exact amount <span className="tabular-nums">{matchText}</span> to confirm
                </p>
                <FormField
                  id="adjustment-confirm"
                  label="Confirm amount"
                  value={confirm}
                  onChange={(value) => setConfirm(value)}
                  error={confirmError}
                  placeholder={matchText || '0.00'}
                  inputMode="decimal"
                  autoComplete="off"
                />
              </div>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={add.isPending} onPress={onClose}>
                Cancel
              </Button>
              <Button
                variant="danger"
                className={cn('min-h-11', !canConfirm && 'opacity-60')}
                isDisabled={!canConfirm}
                isPending={add.isPending}
                onPress={() => void handleConfirm()}
              >
                {isDebit ? 'Debit balance' : 'Credit balance'}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}