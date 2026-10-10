import { useState } from 'react'
import { Button } from '@heroui/react'
import { ArrowUpRight, Clock, MessageCircle, Send, Sparkles } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { Card } from '../../../components/ui/Card'
import { PageHeader } from '../../../components/ui/PageHeader'
import { StatusPill } from '../../../components/ui/StatusPill'
import { FormField } from '../../../components/ui/FormField'
import { TextareaField } from '../../../components/ui/TextareaField'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { formatDateTime } from '../../../lib/format'
import {
  AUTODM_APP_URL,
  AUTODM_HANDLE_MAX,
  AUTODM_HANDLE_MIN,
  AUTODM_NOTE_MAX,
} from '../lib/constants'
import { autodmStatusHeadline, autodmStatusMeta } from '../lib/status'
import { autoDMSubmitErrorMessage, normalizeAutoDMHandle, validateAutoDMRequest } from '../lib/validation'
import { useAutoDMAccess, useAutoDMHistory } from '../hooks/useAutoDMAccess'
import { useSubmitAutoDMRequest } from '../hooks/useSubmitAutoDMRequest'

/** Shared shell for the three "no form" states. */
function StatusPanel({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <Card padding="lg">
      <div className="space-y-4">{children}</div>
    </Card>
  )
}

function RequestDetails({ label, value }: { label: string; value: string | null }) {
  if (!value) return null
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <dt className="text-xs font-medium leading-4 text-muted">{label}</dt>
      <dd className="text-sm leading-5 text-foreground">{value}</dd>
    </div>
  )
}

/**
 * The request form. Shared by the `none` (first request) and `rejected`
 * (re-request) states so the fields, limits and copy never drift apart.
 */
function AutoDMRequestForm({ isReRequest }: { isReRequest: boolean }) {
  const { user } = useAuth()
  const [handle, setHandle] = useState('')
  const [note, setNote] = useState('')
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const submit = useSubmitAutoDMRequest()

  const validation = validateAutoDMRequest(handle, note)
  const showHandleError = touched && validation.handleError !== null
  const showNoteError = touched && validation.noteError !== null
  const normalized = normalizeAutoDMHandle(handle)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setTouched(true)
    setServerError(null)
    if (!validation.isValid) return

    void submit
      .run({ userId: user?.id ?? '', instagramHandle: normalized, note: note.trim() || null })
      .then((result) => {
        if (result.ok) {
          setHandle('')
          setNote('')
          setTouched(false)
          return
        }
        // Field-level codes belong on the field; anything else is form-level.
        const fieldMessage = result.error ? autoDMSubmitErrorMessage(result.error) : null
        setServerError(
          fieldMessage ??
            'We could not send your request. Please check your details and try again.',
        )
      })
      .catch(() => {
        setServerError('We could not send your request. Please try again.')
      })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="space-y-1.5">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">
          {isReRequest ? 'Request access again' : 'Request access'}
        </h2>
        <p className="text-sm leading-5 text-muted">
          Tell us which Instagram account you will run AutoDM from. A member of the team reviews
          every request by hand.
        </p>
      </div>

      <FormField
        id="autodm-handle"
        name="instagram_handle"
        label="Instagram username"
        value={handle}
        onChange={setHandle}
        onBlur={() => setTouched(true)}
        error={showHandleError ? validation.handleError : null}
        description={
          normalized && !showHandleError ? (
            <>We will store this as <span className="font-medium text-foreground">@{normalized}</span>.</>
          ) : (
            `The username only — no @, profile link or full name. ${AUTODM_HANDLE_MIN}–${AUTODM_HANDLE_MAX} characters, letters, numbers, underscores and periods.`
          )
        }
        placeholder="yourbrand"
        autoComplete="off"
        inputMode="text"
        // One extra character so a pasted "@handle" is not truncated before the
        // normaliser can strip the @.
        maxLength={AUTODM_HANDLE_MAX + 1}
        required
        isDisabled={submit.isPending}
      />

      <TextareaField
        id="autodm-note"
        name="note"
        label="Anything we should know? (optional)"
        value={note}
        onChange={setNote}
        error={showNoteError ? validation.noteError : null}
        description="What you plan to automate helps us review faster."
        placeholder="I run a fitness studio and want to answer pricing questions automatically."
        maxLength={AUTODM_NOTE_MAX}
        rows={4}
        isDisabled={submit.isPending}
      />

      {serverError ? (
        <p role="alert" className="text-sm font-medium leading-5 text-danger">
          {serverError}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="min-h-11 w-full sm:w-auto" isPending={submit.isPending}>
        <Send className="size-4" aria-hidden="true" />
        {isReRequest ? 'Send new request' : 'Request access'}
      </Button>
    </form>
  )
}

/**
 * Creator AutoDM gateway.
 *
 * Exactly one of four states renders: no request, pending, approved, rejected.
 * The external AutoDM URL is imported by the approved panel only, so no other
 * state — including a stale or errored one — can reveal the destination.
 */
export function AutoDMPage() {
  const { user } = useAuth()
  const access = useAutoDMAccess(user?.id)
  const history = useAutoDMHistory(user?.id, access.data?.status !== 'none')

  if (access.isLoading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <PageHeader title="AutoDM" description="Request access to AutoDM from PayPage." />
        </div>
        <ListSkeleton rows={2} />
      </div>
    )
  }

  if (access.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="AutoDM" description="Request access to AutoDM from PayPage." />
        <ErrorState
          title="We couldn’t load your AutoDM access"
          description="Something went wrong while checking your request. Please try again."
          isRetrying={access.isFetching}
          onRetry={() => void access.refetch()}
        />
      </div>
    )
  }

  const status = access.data?.status ?? 'none'

  return (
    <div className="space-y-6">
      <PageHeader
        title="AutoDM"
        description="AutoDM is a separate product. Request access here, and we will unlock the link once a member of the team approves it."
      />

      {status === 'none' ? (
        <Card padding="lg">
          <AutoDMRequestForm isReRequest={false} />
        </Card>
      ) : null}

      {status === 'pending' ? (
        <StatusPanel>
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill tone={autodmStatusMeta('pending').tone} label={autodmStatusMeta('pending').label} size="md" />
            <p className="text-sm leading-5 text-muted">{autodmStatusHeadline('pending')}</p>
          </div>
          <dl className="space-y-2 border-t border-separator pt-4">
            <RequestDetails label="Instagram" value={access.data?.instagramHandle ? `@${access.data.instagramHandle}` : null} />
            <RequestDetails label="Submitted" value={formatDateTime(access.data?.requestedAt)} />
          </dl>
          <p className="flex items-start gap-2 rounded-xl bg-surface-secondary p-3 text-xs leading-5 text-muted">
            <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Reviews are done by hand, usually within a day. You do not need to do anything else — this
            page updates by itself when there is news.
          </p>
        </StatusPanel>
      ) : null}

      {status === 'rejected' ? (
        <div className="space-y-6">
          <StatusPanel>
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill tone={autodmStatusMeta('rejected').tone} label={autodmStatusMeta('rejected').label} size="md" />
              <p className="text-sm leading-5 text-muted">{autodmStatusHeadline('rejected')}</p>
            </div>
            <dl className="space-y-2 border-t border-separator pt-4">
              <RequestDetails label="Instagram" value={access.data?.instagramHandle ? `@${access.data.instagramHandle}` : null} />
              <RequestDetails label="Reviewed" value={formatDateTime(access.data?.reviewedAt)} />
            </dl>
            {access.data?.adminNote ? (
              <div className="rounded-xl border border-border bg-surface-secondary p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Why</p>
                <p className="mt-1.5 text-sm leading-6 text-foreground">{access.data.adminNote}</p>
              </div>
            ) : null}
          </StatusPanel>

          <Card padding="lg">
            <AutoDMRequestForm isReRequest />
          </Card>

          {history.data && history.data.length > 1 ? (
            <Card padding="lg">
              <div className="space-y-4">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Previous requests</h2>
                  <p className="text-sm leading-5 text-muted">
                    Kept for your records — submitting again does not remove them.
                  </p>
                </div>
                <ul className="space-y-2">
                  {history.data.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-secondary px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium leading-5 text-foreground">
                          Attempt {entry.attemptNo} · @{entry.instagramHandle}
                        </p>
                        <p className="text-xs leading-4 text-muted">{formatDateTime(entry.createdAt)}</p>
                      </div>
                      <StatusPill
                        tone={autodmStatusMeta(entry.status).tone}
                        label={autodmStatusMeta(entry.status).label}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}

      {status === 'approved' ? (
        <Card padding="lg">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill tone={autodmStatusMeta('approved').tone} label={autodmStatusMeta('approved').label} size="md" />
              <p className="text-sm leading-5 text-muted">{autodmStatusHeadline('approved')}</p>
            </div>
            <dl className="space-y-2 border-t border-separator pt-4">
              <RequestDetails label="Instagram" value={access.data?.instagramHandle ? `@${access.data.instagramHandle}` : null} />
              <RequestDetails label="Approved" value={formatDateTime(access.data?.reviewedAt)} />
            </dl>

            <div className="rounded-xl border border-border bg-surface-secondary p-4">
              <div className="flex items-start gap-3">
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-foreground">
                  <Sparkles className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold leading-5 text-foreground">Open AutoDM</p>
                  <p className="text-xs leading-5 text-muted">
                    AutoDM runs on its own site. Sign in with your approved Instagram account.
                  </p>
                </div>
              </div>
            </div>

            {/* The one and only place the external destination appears. A real
                anchor (not a router Link): new tab, no opener, no referrer. */}
            <a
              href={AUTODM_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-[filter,transform] duration-[var(--motion-fast)] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[var(--press-subtle)] motion-reduce:transform-none sm:w-auto"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              Open AutoDM
              <ArrowUpRight className="size-4" aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        </Card>
      ) : null}

      {/* Announce state changes for screen readers once the data settles. */}
      <p className="sr-only" role="status" aria-live="polite">
        {status === 'none' ? 'No AutoDM request yet.' : autodmStatusHeadline(status)}
      </p>
    </div>
  )
}