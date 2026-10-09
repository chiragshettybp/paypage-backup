/**
 * Clip-code helpers (docs §16 `codeFormat.test.ts`).
 *
 * The code is six numeric digits and is stored as text. It is *displayed*
 * uppercase for legibility but compared case-insensitively, so nothing here
 * ever changes what was issued - only how it is rendered and matched.
 */

const SIX_DIGITS = /^\d{6}$/

/** True only for exactly six digits, which is the Phase 1 constraint. */
export function isValidClipCode(code: string | null | undefined): code is string {
  return typeof code === 'string' && SIX_DIGITS.test(code.trim())
}

/** Uppercase, digit-only rendering. Non-conforming input is passed through. */
export function formatClipCode(code: string): string {
  return code.trim().toUpperCase()
}

/** Case-insensitive, whitespace-tolerant comparison. Never uppercases storage. */
export function clipCodesMatch(a: string, b: string): boolean {
  return formatClipCode(a) === formatClipCode(b)
}

/** Groups the six digits so the chip stays legible: 123 456 */
export function formatClipCodeGrouped(code: string): string {
  const digits = formatClipCode(code)
  return digits.length === 6 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits
}

export interface CopyResult {
  ok: boolean
  /** True when the async clipboard API was unavailable or rejected. */
  fellBack: boolean
}

/**
 * Writes the code to the clipboard.
 *
 * `navigator.clipboard` needs a secure context, so a rejected or missing
 * clipboard degrades to selecting the text rather than silently losing the code
 * (docs §9: "clipboard write failure degrades to a selectable text field rather
 * than losing the code"). Returns which path was taken so the caller can
 * announce the right thing to a screen reader.
 */
export async function copyClipCode(code: string, doc: Document = document): Promise<CopyResult> {
  const value = formatClipCode(code)
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return { ok: true, fellBack: false }
    }
  } catch {
    // Fall through to the legacy path below.
  }

  // `execCommand` is deprecated and can throw outright in some browsers, so the
  // scratch textarea is removed in a finally: leaking a hidden node into the
  // document on every failed copy is a bug that compounds.
  const area = doc.createElement('textarea')
  try {
    area.value = value
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    doc.body.appendChild(area)
    area.select()
    return { ok: doc.execCommand('copy'), fellBack: true }
  } catch {
    return { ok: false, fellBack: true }
  } finally {
    area.remove()
  }
}
