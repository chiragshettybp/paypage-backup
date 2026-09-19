const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function isHexColor(value: string): boolean {
  return HEX_RE.test(value.trim())
}

export function normalizeHex(value: string): string | null {
  const v = value.trim()
  if (!HEX_RE.test(v)) return null
  return v.toLowerCase()
}

/**
 * WCAG-aware foreground for a solid accent swatch: pick near-black or white
 * based on relative luminance so scoped per-creator accents stay legible.
 */
export function readableForeground(hex: string): '#0b0b0f' | '#ffffff' {
  const normalized = normalizeHex(hex) ?? '#6366f1'
  const channel = (start: number) => {
    const c = parseInt(normalized.slice(start, start + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  return luminance > 0.179 ? '#0b0b0f' : '#ffffff'
}
