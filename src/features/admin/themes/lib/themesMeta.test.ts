import { describe, expect, it } from 'vitest'
import { describeThemeChange, themeAuditActionMeta, themeStatusMeta } from './themesMeta'

describe('themeStatusMeta', () => {
  it('maps theme statuses to tone and label', () => {
    expect(themeStatusMeta('published')).toEqual({ tone: 'green', label: 'Published' })
    expect(themeStatusMeta('draft')).toEqual({ tone: 'amber', label: 'Draft' })
    expect(themeStatusMeta('archived')).toEqual({ tone: 'slate', label: 'Archived' })
  })

  it('falls back to Unknown for empty values', () => {
    expect(themeStatusMeta(null)).toEqual({ tone: 'slate', label: 'Unknown' })
    expect(themeStatusMeta(undefined)).toEqual({ tone: 'slate', label: 'Unknown' })
    expect(themeStatusMeta('retired')).toEqual({ tone: 'slate', label: 'Unknown' })
  })
})

describe('themeAuditActionMeta', () => {
  it('maps the five admin.theme.* actions to human labels', () => {
    expect(themeAuditActionMeta('admin.theme.create').label).toBe('Created theme')
    expect(themeAuditActionMeta('admin.theme.save').label).toBe('Saved theme')
    expect(themeAuditActionMeta('admin.theme.duplicate').label).toBe('Duplicated theme')
    expect(themeAuditActionMeta('admin.theme.publish').label).toBe('Published theme')
    expect(themeAuditActionMeta('admin.theme.status').label).toBe('Changed theme status')
  })

  it('falls back to the raw action for unknown events', () => {
    expect(themeAuditActionMeta('admin.payments.pair')).toEqual({
      label: 'admin.payments.pair',
      tone: 'slate',
    })
  })
})

describe('describeThemeChange', () => {
  it('describes a string status transition', () => {
    expect(
      describeThemeChange({ before: { status: 'draft' }, after: { status: 'published' } }),
    ).toBe('status: draft → published')
  })

  it('joins multiple changed fields', () => {
    expect(
      describeThemeChange({
        before: { name: 'Coral', status: 'draft' },
        after: { name: 'Coral II', status: 'archived' },
      }),
    ).toBe('name: Coral → Coral II · status: draft → archived')
  })

  it('returns null when nothing changed or details are missing', () => {
    expect(describeThemeChange({})).toBeNull()
    expect(
      describeThemeChange({ before: { status: 'draft' }, after: { status: 'draft' } }),
    ).toBeNull()
  })
})