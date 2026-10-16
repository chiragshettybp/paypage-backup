import { useMutation } from '@tanstack/react-query'
import { authRedirectUrl } from '../../../lib/config'
import { supabase } from '../../../lib/supabase'

export interface SignUpInput {
  name: string
  email: string
  phone: string
  password: string
  acceptedTerms: boolean
  /** C11 — present only when CAPTCHA is configured; validated by Supabase Auth. */
  captchaToken?: string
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
            phone: input.phone,
            accepted_terms: input.acceptedTerms ? 'true' : 'false',
          },
          ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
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
  /** C11 — present only when CAPTCHA is configured; validated by Supabase Auth. */
  captchaToken?: string
}

export function useLogin() {
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: input.email.trim().toLowerCase(),
        password: input.password,
        options: input.captchaToken ? { captchaToken: input.captchaToken } : {},
      })
      if (error) throw error
      return data
    },
  })
}

export interface ForgotPasswordInput {
  email: string
  /** C11 — present only when CAPTCHA is configured; validated by Supabase Auth. */
  captchaToken?: string
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: async (input: ForgotPasswordInput) => {
      const { data, error } = await supabase.auth.resetPasswordForEmail(
        input.email.trim().toLowerCase(),
        {
          redirectTo: authRedirectUrl('/reset-password'),
          ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
        },
      )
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

export interface ResendVerificationInput {
  email: string
  /** C11 — present only when CAPTCHA is configured; validated by Supabase Auth. */
  captchaToken?: string
}

export function useResendVerification() {
  return useMutation({
    mutationFn: async (input: ResendVerificationInput) => {
      const { data, error } = await supabase.auth.resend({
        type: 'signup',
        email: input.email.trim().toLowerCase(),
        options: {
          emailRedirectTo: authRedirectUrl('/auth/callback'),
          ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
        },
      })
      if (error) throw error
      return data
    },
  })
}
