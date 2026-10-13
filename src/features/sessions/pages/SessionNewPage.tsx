import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { Button, toast } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState } from '../../../components/ui/EmptyState'
import { EMPTY_SESSION_FORM, type SessionFormValues } from '../lib/sessionForm'
import { SessionForm } from '../components/SessionForm'
import { CustomizePageButton } from '../../pages/components/CustomizePageButton'
import { useCreateSession } from '../hooks/useSessionMutations'
import confetti from 'canvas-confetti'

export function SessionNewPage() {
  const navigate = useNavigate()
  const createMutation = useCreateSession()
  const [createdId, setCreatedId] = useState<string | null>(null)

  async function handleSubmit(values: SessionFormValues) {
    try {
      const session = await createMutation.mutateAsync(values)
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#fef004', '#ffffff', '#111111']
      })
      toast.success('Session created successfully.')
      setCreatedId(session.id)
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : 'Could not create the session.')
    }
  }

  if (createdId) {
    return (
      <div className="space-y-6">
        <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=sessions')}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to sessions
        </Button>
        <EmptyState
          icon={CheckCircle2}
          title="Your session is created"
          description="Set its availability and design its public page so it looks the way you want before you share it."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <CustomizePageButton entityType="session" entityId={createdId} />
              <Button variant="tertiary" className="min-h-11" onPress={() => navigate(`/dashboard/sessions/${createdId}`)}>
                Add availability
              </Button>
            </div>
          }
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=sessions')}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to sessions
      </Button>
      <PageHeader
        title="New session"
        description="Describe your 1:1 session, then add availability and activate it."
      />
      <SessionForm
        initialValues={EMPTY_SESSION_FORM}
        onSubmit={handleSubmit}
        isSubmitting={createMutation.isPending}
        submitLabel="Create session"
        onCancel={() => navigate('/dashboard?view=sessions')}
      />
    </div>
  )
}
