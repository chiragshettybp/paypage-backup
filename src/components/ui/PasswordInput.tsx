import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@heroui/react'
import { FormField, type FormFieldProps } from './FormField'

type PasswordInputProps = Omit<FormFieldProps, 'type' | 'endAdornment' | 'inputMode'> & {
  autoComplete?: string
}

export function PasswordInput({ autoComplete = 'current-password', ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false)

  return (
    <FormField
      {...props}
      type={visible ? 'text' : 'password'}
      autoComplete={autoComplete}
      endAdornment={
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          className="min-h-10 min-w-10"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      }
    />
  )
}
