import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarX } from 'lucide-react'
import { Button, toast } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { ErrorState } from '../../../components/ui/ErrorState'
import { EmptyState } from '../../../components/ui/EmptyState'
import { PageSkeleton } from '../../../components/ui/LoadingState'
import { StatusPill } from '../../../components/ui/StatusPill'
import { MerchTagChips } from '../../../components/ui/MerchTagChips'
import { SESSION_STATUS_META, sessionToFormValues, type SessionFormValues } from '../lib/sessionForm'
import { SessionForm } from '../components/SessionForm'
import { SessionStatusActions } from '../components/SessionStatusActions'
import { CustomizePageButton } from '../../pages/components/CustomizePageButton'
import { SlotEditor } from '../components/SlotEditor'
import { useSession, useSessionSlots, useUpdateSession } from '../hooks/useSessionMutations'

export function SessionEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: session, isLoading, isFetching, isError, refetch } = useSession(id)
  const slotsQuery = useSessionSlots(session?.id)
  const updateMutation = useUpdateSession()

  const initialValues = useMemo<SessionFormValues | null>(
    () => (session ? sessionToFormValues(session) : null),
    [session],
  )

  async function handleSubmit(values: SessionFormValues) {
    if (!session) return
    try {
      await updateMutation.mutateAsync({ values, previous: session })
      toast.success('Session updated.')
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : 'Could not update the session.')
    }
  }

  if (isLoading) return <PageSkeleton />

  if (isError) {
    return (
      <ErrorState
        title="We couldn’t load this session"
        description="Something went wrong while fetching the session. Please try again."
        isRetrying={isFetching}
        onRetry={() => refetch()}
      />
    )
  }

  if (!session || !initialValues) {
    return (
      <div className="space-y-6">
        <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=sessions')}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to sessions
        </Button>
        <EmptyState
          icon={CalendarX}
          title="Session not found"
          description="This session may have been deleted, or it doesn’t belong to your account."
          action={<Button onPress={() => navigate('/dashboard?view=sessions')}>Back to sessions</Button>}
        />
      </div>
    )
  }

  const meta = SESSION_STATUS_META[session.status]

  return (
    <div className="space-y-6">
      <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=sessions')}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to sessions
      </Button>

      <PageHeader
        title={session.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPill tone={meta.tone} label={meta.label} />
            <MerchTagChips isFeatured={session.is_featured} isBestseller={session.is_bestseller} />
            <span className="text-xs text-muted">{session.duration_minutes} minutes per session</span>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CustomizePageButton entityType="session" entityId={session.id} />
            <SessionStatusActions session={session} />
          </div>
        }
      />

      <SessionForm
        initialValues={initialValues}
        onSubmit={handleSubmit}
        isSubmitting={updateMutation.isPending}
        submitLabel="Save changes"
        onCancel={() => navigate('/dashboard?view=sessions')}
      />

      <SlotEditor
        session={session}
        slots={slotsQuery.data ?? []}
        isLoading={slotsQuery.isLoading}
        isError={slotsQuery.isError}
        isRetrying={slotsQuery.isFetching}
        onRetry={() => slotsQuery.refetch()}
      />
    </div>
  )
}
