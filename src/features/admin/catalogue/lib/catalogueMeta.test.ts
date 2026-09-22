import { describe, expect, it } from 'vitest'
import {
  catalogueAuditActionMeta,
  describeCatalogueChange,
  merchandisingMeta,
  productStatusMeta,
  sessionStatusMeta,
} from './catalogueMeta'
import type { AdminAuditDetails } from '../../lib/types'

describe('productStatusMeta', () => {
  it('maps product statuses to tone and label', () => {
    expect(productStatusMeta('published')).toEqual({ tone: 'green', label: 'Published' })
    expect(productStatusMeta('draft')).toEqual({ tone: 'amber', label: 'Draft' })
    expect(productStatusMeta('archived')).toEqual({ tone: 'slate', label: 'Archived' })
  })

  it('falls back to the raw status for unknown values', () => {
    expect(productStatusMeta('retired')).toEqual({ tone: 'slate', label: 'retired' })
    expect(productStatusMeta(null)).toEqual({ tone: 'slate', label: 'Unknown' })
  })
})

describe('sessionStatusMeta', () => {
  it('maps session statuses to tone and label', () => {
    expect(sessionStatusMeta('active')).toEqual({ tone: 'green', label: 'Active' })
    expect(sessionStatusMeta('inactive')).toEqual({ tone: 'amber', label: 'Inactive' })
    expect(sessionStatusMeta('archived')).toEqual({ tone: 'slate', label: 'Archived' })
  })

  it('falls back to the raw status for unknown values', () => {
    expect(sessionStatusMeta('paused')).toEqual({ tone: 'slate', label: 'paused' })
    expect(sessionStatusMeta(undefined)).toEqual({ tone: 'slate', label: 'Unknown' })
  })
})

describe('merchandisingMeta', () => {
  it('combines featured and bestseller flags', () => {
    expect(merchandisingMeta(true, true)).toEqual({ tone: 'blue', label: 'Featured & bestseller' })
    expect(merchandisingMeta(true, false)).toEqual({ tone: 'blue', label: 'Featured' })
    expect(merchandisingMeta(false, true)).toEqual({ tone: 'blue', label: 'Bestseller' })
    expect(merchandisingMeta(false, false)).toEqual({ tone: 'slate', label: 'Standard' })
  })
})

describe('catalogueAuditActionMeta', () => {
  it('maps the two admin.catalogue actions to human labels', () => {
    expect(catalogueAuditActionMeta('admin.product.moderate').label).toBe('Moderated product')
    expect(catalogueAuditActionMeta('admin.session.moderate').label).toBe('Moderated session')
  })

  it('falls back to the raw action for unknown events', () => {
    expect(catalogueAuditActionMeta('admin.settings.commission_update')).toEqual({
      label: 'admin.settings.commission_update',
      tone: 'slate',
    })
  })
})

describe('describeCatalogueChange', () => {
  it('describes boolean transitions', () => {
    const details: AdminAuditDetails = {
      before: { is_featured: false },
      after: { is_featured: true },
    }
    expect(describeCatalogueChange(details)).toBe('is_featured: off \u2192 on')
  })

  it('describes string transitions', () => {
    const details: AdminAuditDetails = {
      before: { status: 'published' },
      after: { status: 'archived' },
    }
    expect(describeCatalogueChange(details)).toBe('status: published \u2192 archived')
  })

  it('joins multiple changed fields', () => {
    const details: AdminAuditDetails = {
      before: { status: 'published', is_featured: true },
      after: { status: 'archived', is_featured: true },
    }
    expect(describeCatalogueChange(details)).toBe('status: published \u2192 archived')
  })

  it('returns null when nothing changed or details are missing', () => {
    expect(describeCatalogueChange(undefined)).toBeNull()
    expect(
      describeCatalogueChange({
        before: { is_bestseller: false },
        after: { is_bestseller: false },
      }),
    ).toBeNull()
    expect(describeCatalogueChange({})).toBeNull()
  })
})