import { useEffect, useState } from 'react'
import { Alert, Button, toast } from '@heroui/react'
import { MailWarning } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { errorMessage } from '../../../lib/validators'
import { authRedirectUrl } from '../../../lib/config'

const COOLDOWN_SECONDS = 60

export function VerifyEmailNotice() {
  const { session, emailVerified, email, loading } = useAuth()
  const [isSending, setIsSending] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  if (loading || !session || emailVerified || !email) return null

  const handleResend = async () => {
    setIsSending(true)
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: authRedirectUrl() },
      })
      if (error) throw error
      toast.success('Verification email sent. Check your inbox.')
      setCooldown(COOLDOWN_SECONDS)
    } catch (error) {
      toast.danger(errorMessage(error))
    } finally {
      setIsSending(false)
    }
  }

  return (
    <Alert status="warning" className="rounded-none border-x-0 border-t-0">
      <Alert.Indicator>
        <MailWarning className="size-5" aria-hidden="true" />
      </Alert.Indicator>
      <Alert.Content>
        <Alert.Title>Verify your email to start selling</Alert.Title>
        <Alert.Description>
          You can browse and create drafts now. Publishing products or sessions and requesting withdrawals
          unlocks once your email is confirmed.
        </Alert.Description>
      </Alert.Content>
      <Button
        variant="secondary"
        size="md"
        className="min-h-11 shrink-0"
        isDisabled={isSending || cooldown > 0}
        isPending={isSending}
        onPress={handleResend}
      >
        {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'}
      </Button>
    </Alert>
  )
}
