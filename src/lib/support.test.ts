import { describe, expect, it } from 'vitest'
import { formatSupportBytes, resolveSupportMacro, supportCreatorName } from './support'

describe('resolveSupportMacro', () => {
  const ticket = { ticket_number: 'SUP-00042', subject: 'Payout never arrived', creatorName: '@ana' }

  it('resolves all three template variables', () => {
    expect(resolveSupportMacro('Hi {{creator_name}} — {{ticket_number}}: {{subject}}.', ticket)).toBe(
      'Hi @ana — SUP-00042: Payout never arrived.',
    )
  })

  it('leaves unknown placeholders untouched', () => {
    expect(resolveSupportMacro('Hello {{unknown}} {{creator_name}}', ticket)).toBe('Hello {{unknown}} @ana')
  })

  it('resolves repeated variables', () => {
    expect(resolveSupportMacro('{{subject}} / {{subject}}', ticket)).toBe('Payout never arrived / Payout never arrived')
  })

  it('returns plain content unchanged when there are no variables', () => {
    expect(resolveSupportMacro('Thanks for writing in.', ticket)).toBe('Thanks for writing in.')
  })
})

describe('supportCreatorName', () => {
  it('prefers the username with @', () => {
    expect(supportCreatorName({ username: 'ana', name: 'Ana' })).toBe('@ana')
  })

  it('falls back to the display name', () => {
    expect(supportCreatorName({ username: null, name: 'Ana' })).toBe('Ana')
  })

  it('falls back to a generic greeting', () => {
    expect(supportCreatorName({ username: null, name: null })).toBe('there')
  })
})

describe('formatSupportBytes', () => {
  it('formats bytes, kilobytes and megabytes', () => {
    expect(formatSupportBytes(512)).toBe('512 B')
    expect(formatSupportBytes(2048)).toBe('2.0 KB')
    expect(formatSupportBytes(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})
