import { useMutation } from '@tanstack/react-query'
import { authRedirectUrl } from '../../../lib/config'
import { supabase } from '../../../lib/supabase'

export interface SignUpInput {
  name: string
  username: string
  email: string
  phone: string
  password: string
  acceptedTerms: boolean
}

export function useSignUp() {
  return useMutation({
    mutationFn: async (input: SignUpInput) => {
      const { data, error } = await supabase.auth.signUp({
        email: input.email.trim().toLowerCase(),
        password: input.password,
        options: {
          emailRedirectTo: authRedirectUrl('/auth/callback'),
          data: {
            name: input.name.trim(),
            username: input.username.trim().toLowerCase(),
            phone: input.phone,
            accepted_terms: input.acceptedTerms ? 'true' : 'false',
          },
        },
      })
      if (error) throw error
      return data
    },
  })
}

export interface LoginInput {
  email: string
  password: string
}

export function useLogin() {
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: input.email.trim().toLowerCase(),
        password: input.password,
      })
      if (error) throw error
      return data
    },
  })
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: async (email: string) => {
      const { data, error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: authRedirectUrl('/reset-password'),
      })
      if (error) throw error
      return data
    },
  })
}

export function useResetPassword() {
  return useMutation({
    mutationFn: async (password: string) => {
      const { data, error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      return data
    },
  })
}

export function useResendVerification() {
  return useMutation({
    mutationFn: async (email: string) => {
      const { data, error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: authRedirectUrl('/auth/callback') },
      })
      if (error) throw error
      return data
    },
  })
}
