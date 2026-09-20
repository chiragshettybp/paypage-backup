import { FormField } from '../../../components/ui/FormField'

interface BuyerDetailsFormProps {
  name: string
  email: string
  onNameChange: (value: string) => void
  onEmailChange: (value: string) => void
  nameError: string | null
  emailError: string | null
  isDisabled?: boolean
}

export function BuyerDetailsForm({
  name,
  email,
  onNameChange,
  onEmailChange,
  nameError,
  emailError,
  isDisabled = false,
}: BuyerDetailsFormProps) {
  return (
    <section aria-labelledby="buyer-details-heading" className="space-y-4 rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5">
      <div>
        <h2 id="buyer-details-heading" className="text-sm font-semibold leading-5 tracking-tight text-foreground">Your details</h2>
        <p className="mt-0.5 text-xs leading-4 text-muted">
          We’ll send your receipt and delivery here. No account needed.
        </p>
      </div>
      <FormField
        id="checkout-name"
        name="name"
        label="Full name"
        value={name}
        onChange={onNameChange}
        error={nameError}
        placeholder="Your name"
        autoComplete="name"
        maxLength={120}
        required
        isDisabled={isDisabled}
      />
      <FormField
        id="checkout-email"
        name="email"
        type="email"
        inputMode="email"
        label="Email address"
        value={email}
        onChange={onEmailChange}
        error={emailError}
        placeholder="you@example.com"
        autoComplete="email"
        maxLength={254}
        required
        isDisabled={isDisabled}
      />
    </section>
  )
}
