import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button, toast } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EMPTY_SESSION_FORM, type SessionFormValues } from '../lib/sessionForm'
import { SessionForm } from '../components/SessionForm'
import { useCreateSession } from '../hooks/useSessionMutations'
import confetti from 'canvas-confetti'

export function SessionNewPage() {
  const navigate = useNavigate()
  const createMutation = useCreateSession()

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
      navigate(`/dashboard/sessions/${session.id}`)
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : 'Could not create the session.')
    }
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
