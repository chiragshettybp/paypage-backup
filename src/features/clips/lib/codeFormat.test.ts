import { afterEach, describe, expect, it } from 'vitest'
import {
  clipCodesMatch,
  copyClipCode,
  formatClipCode,
  formatClipCodeGrouped,
  isValidClipCode,
} from './codeFormat'

/**
 * The code is the creator's fingerprint on their video, so these helpers are the
 * one place that decides what a code looks like and whether two codes are the
 * same code. They must render consistently, compare case-insensitively, and
 * never lose a code when the clipboard is unavailable.
 */
describe('isValidClipCode', () => {
  it('accepts exactly six digits', () => {
    expect(isValidClipCode('100000')).toBe(true)
    expect(isValidClipCode('999999')).toBe(true)
  })

  it('tolerates surrounding whitespace, since a pasted code may carry it', () => {
    expect(isValidClipCode(' 123456 ')).toBe(true)
  })

  it('rejects anything that is not six digits', () => {
    expect(isValidClipCode('12345')).toBe(false)
    expect(isValidClipCode('1234567')).toBe(false)
    expect(isValidClipCode('12345a')).toBe(false)
    expect(isValidClipCode('12 456')).toBe(false)
    expect(isValidClipCode('')).toBe(false)
  })

  it('rejects null and undefined rather than treating them as blank', () => {
    expect(isValidClipCode(null)).toBe(false)
    expect(isValidClipCode(undefined)).toBe(false)
  })
})

describe('formatClipCode', () => {
  it('trims and uppercases', () => {
    expect(formatClipCode(' 12a456 ')).toBe('12A456')
  })
})

describe('clipCodesMatch', () => {
  it('compares case-insensitively', () => {
    expect(clipCodesMatch('123456', '123456')).toBe(true)
    expect(clipCodesMatch('12a456', ' 12A456 ')).toBe(true)
  })

  it('separates different codes', () => {
    expect(clipCodesMatch('123456', '123457')).toBe(false)
  })
})

describe('formatClipCodeGrouped', () => {
  it('groups six digits in threes', () => {
    expect(formatClipCodeGrouped('123456')).toBe('123 456')
  })

  it('passes non-conforming input through rather than inventing digits', () => {
    expect(formatClipCodeGrouped('12345')).toBe('12345')
    expect(formatClipCodeGrouped('1234567')).toBe('1234567')
  })
})

/**
 * happy-dom ships a real `navigator.clipboard` on the prototype, so the mock has
 * to be installed on the instance; `document.execCommand` does not exist at all
 * and has to be supplied. Both are restored per test because `restoreMocks` does
 * not cover a defineProperty or a plain assignment.
 */
const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
const originalExec = document.execCommand

function setClipboard(value: Partial<Clipboard> | undefined) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true, writable: true })
}

function setExecCommand(impl: (command: string) => boolean) {
  Object.defineProperty(document, 'execCommand', { value: impl, configurable: true, writable: true })
}

function restoreEnvironment() {
  if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
  else Reflect.deleteProperty(navigator, 'clipboard')
  if (originalExec === undefined) Reflect.deleteProperty(document, 'execCommand')
  else Object.defineProperty(document, 'execCommand', { value: originalExec, configurable: true, writable: true })
}

describe('copyClipCode', () => {
  afterEach(restoreEnvironment)

  it('uses the async clipboard and reports no fallback', async () => {
    let written: string | null = null
    setClipboard({
      writeText: (value: string) => {
        written = value
        return Promise.resolve()
      },
    } as Partial<Clipboard>)

    await expect(copyClipCode('123456')).resolves.toEqual({ ok: true, fellBack: false })
    expect(written).toBe('123456')
  })

  it('copies the normalised form, not the raw input', async () => {
    let written: string | null = null
    setClipboard({
      writeText: (value: string) => {
        written = value
        return Promise.resolve()
      },
    } as Partial<Clipboard>)

    await copyClipCode(' 12a456 ')
    expect(written).toBe('12A456')
  })

  it('falls back to execCommand when the clipboard API is missing', async () => {
    setClipboard(undefined)
    setExecCommand(() => true)

    await expect(copyClipCode('123456')).resolves.toEqual({ ok: true, fellBack: true })
  })

  it('falls back when the clipboard API rejects', async () => {
    setClipboard({ writeText: () => Promise.reject(new Error('not allowed')) } as Partial<Clipboard>)
    let called = false
    setExecCommand(() => {
      called = true
      return true
    })

    await expect(copyClipCode('123456')).resolves.toEqual({ ok: true, fellBack: true })
    expect(called).toBe(true)
  })

  it('reports failure rather than claiming a copy that never happened', async () => {
    setClipboard(undefined)
    setExecCommand(() => false)

    await expect(copyClipCode('123456')).resolves.toEqual({ ok: false, fellBack: true })
  })

  it('leaves no scratch textarea behind, so a failed copy cannot leak a node', async () => {
    setClipboard(undefined)
    setExecCommand(() => true)

    await copyClipCode('123456')
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
  })

  it('cleans up even when execCommand itself throws', async () => {
    setClipboard(undefined)
    setExecCommand(() => {
      throw new Error('deprecated and gone')
    })

    await expect(copyClipCode('123456')).resolves.toEqual({ ok: false, fellBack: true })
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
  })
})
