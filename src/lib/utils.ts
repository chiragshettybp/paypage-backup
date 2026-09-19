import type { BookingStatus, OrderStatus, PaymentStatus, ProductStatus, SessionStatus, SlotStatus, WithdrawalStatus } from './types'

export function cn(...parts: Array<string | null | false | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function orderStatusMeta(status: OrderStatus): { label: string; tone: string } {
  switch (status) {
    case 'paid':
      return { label: 'Paid', tone: 'green' }
    case 'pending':
      return { label: 'Pending', tone: 'amber' }
    case 'failed':
      return { label: 'Failed', tone: 'red' }
    case 'refunded':
      return { label: 'Refunded', tone: 'slate' }
  }
}

export function bookingStatusMeta(status: BookingStatus): { label: string; tone: string } {
  switch (status) {
    case 'confirmed':
      return { label: 'Confirmed', tone: 'green' }
    case 'pending':
      return { label: 'Pending', tone: 'amber' }
    case 'completed':
      return { label: 'Completed', tone: 'blue' }
    case 'cancelled':
      return { label: 'Cancelled', tone: 'slate' }
    case 'failed':
      return { label: 'Failed', tone: 'red' }
  }
}

export function productStatusMeta(status: ProductStatus): { label: string; tone: string } {
  switch (status) {
    case 'published':
      return { label: 'Published', tone: 'green' }
    case 'draft':
      return { label: 'Draft', tone: 'slate' }
    case 'archived':
      return { label: 'Archived', tone: 'amber' }
  }
}

export function sessionStatusMeta(status: SessionStatus): { label: string; tone: string } {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'green' }
    case 'inactive':
      return { label: 'Inactive', tone: 'slate' }
    case 'archived':
      return { label: 'Archived', tone: 'amber' }
  }
}

export function slotStatusMeta(status: SlotStatus): { label: string; tone: string } {
  switch (status) {
    case 'available':
      return { label: 'Available', tone: 'green' }
    case 'reserved':
      return { label: 'Reserved', tone: 'amber' }
    case 'booked':
      return { label: 'Booked', tone: 'blue' }
    case 'cancelled':
      return { label: 'Cancelled', tone: 'slate' }
  }
}

export function paymentStatusMeta(status: PaymentStatus): { label: string; tone: string } {
  switch (status) {
    case 'captured':
      return { label: 'Captured', tone: 'green' }
    case 'created':
    case 'pending':
    case 'authorized':
      return { label: 'Pending', tone: 'amber' }
    case 'failed':
      return { label: 'Failed', tone: 'red' }
    case 'refunded':
      return { label: 'Refunded', tone: 'slate' }
  }
}

export function withdrawalStatusMeta(status: WithdrawalStatus): { label: string; tone: string } {
  switch (status) {
    case 'pending':
      return { label: 'Pending', tone: 'amber' }
    case 'processing':
      return { label: 'Processing', tone: 'blue' }
    case 'completed':
      return { label: 'Completed', tone: 'green' }
    case 'failed':
      return { label: 'Failed', tone: 'red' }
  }
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 0) return '?'
  const first = parts[0]?.[0] ?? '?'
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] : ''
  return (first + last).toUpperCase()
}