import type { AutoDMRequestStatus } from '../../../lib/types'

export type { StatusMeta } from '../../finance/lib/status'

/** Status → pill tone + copy. `approved` is the only status that carries the
 *  action, which is why the tone stays blue (neutral "you're in") rather than
 *  green — green reads as a money signal elsewhere in this app. */
export function autodmStatusMeta(status: AutoDMRequestStatus): { tone: 'amber' | 'blue' | 'red'; label: string } {
  switch (status) {
    case 'pending':
      return { tone: 'amber', label: 'Pending review' }
    case 'approved':
      return { tone: 'blue', label: 'Approved' }
    case 'rejected':
      return { tone: 'red', label: 'Rejected' }
    default:
      return { tone: 'amber', label: status }
  }
}

/** Human sentence shown under the pill, per state. Keeps the page's copy in one
 *  place so the four panels stay consistent. */
export function autodmStatusHeadline(status: AutoDMRequestStatus): string {
  switch (status) {
    case 'pending':
      return 'We have your request and a human is reviewing it.'
    case 'approved':
      return 'AutoDM is unlocked for your account.'
    case 'rejected':
      return 'We could not approve this request yet.'
    default:
      return ''
  }
}