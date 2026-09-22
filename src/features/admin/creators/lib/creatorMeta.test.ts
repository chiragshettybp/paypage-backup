import { describe, expect, it } from 'vitest'
import {
  auditActionMeta,
  creatorRoleMeta,
  creatorSuspensionMeta,
  describeCreatorChange,
  storefrontVisibilityMeta,
} from './creatorMeta'
import type { AdminAuditDetails } from '../../lib/types'

describe('creatorSuspensionMeta', () => {
  it('maps suspension flags to tone and label', () => {
    expect(creatorSuspensionMeta(true)).toEqual({ tone: 'red', label: 'Suspended' })
    expect(creatorSuspensionMeta(false)).toEqual({ tone: 'green', label: 'Active' })
  })
})

describe('creatorRoleMeta', () => {
  it('maps roles to tone and label', () => {
    expect(creatorRoleMeta('admin')).toEqual({ tone: 'blue', label: 'Admin' })
    expect(creatorRoleMeta('creator')).toEqual({ tone: 'slate', label: 'Creator' })
  })
})

describe('storefrontVisibilityMeta', () => {
  it('maps visibility to tone and label', () => {
    expect(storefrontVisibilityMeta(true)).toEqual({ tone: 'green', label: 'Visible' })
    expect(storefrontVisibilityMeta(false)).toEqual({ tone: 'amber', label: 'Hidden' })
  })
})

describe('auditActionMeta', () => {
  it('maps the four admin.creator actions to human labels', () => {
    expect(auditActionMeta('admin.creator.suspend').label).toBe('Suspended creator')
    expect(auditActionMeta('admin.creator.restore').label).toBe('Restored creator')
    expect(auditActionMeta('admin.creator.role_change').label).toBe('Changed role')
    expect(auditActionMeta('admin.creator.storefront_visibility').label).toBe('Changed storefront visibility')
  })

  it('falls back to the raw action for unknown events', () => {
    expect(auditActionMeta('admin.settings.commission_update')).toEqual({
      label: 'admin.settings.commission_update',
      tone: 'slate',
    })
  })
})

describe('describeCreatorChange', () => {
  it('describes boolean transitions', () => {
    const details: AdminAuditDetails = {
      before: { is_suspended: true },
      after: { is_suspended: false },
    }
    expect(describeCreatorChange(details)).toBe('is_suspended: on \u2192 off')
  })

  it('describes string transitions', () => {
    const details: AdminAuditDetails = {
      before: { role: 'creator' },
      after: { role: 'admin' },
    }
    expect(describeCreatorChange(details)).toBe('role: creator \u2192 admin')
  })

  it('joins multiple changed fields', () => {
    const details: AdminAuditDetails = {
      before: { role: 'creator', is_suspended: false },
      after: { role: 'admin', is_suspended: false },
    }
    expect(describeCreatorChange(details)).toBe('role: creator \u2192 admin')
  })

  it('returns null when nothing changed or details are missing', () => {
    expect(describeCreatorChange(undefined)).toBeNull()
    expect(
      describeCreatorChange({
        before: { is_suspended: true },
        after: { is_suspended: true },
      }),
    ).toBeNull()
    expect(describeCreatorChange({})).toBeNull()
  })
})