import { ACCENT_COLOR_DEFAULT } from '../../../lib/constants'
import { normalizeHex } from '../../../lib/color'
import { cn } from '../../../lib/utils'
import { FormField } from '../../../components/ui/FormField'

const PRESETS = [
  '#7c3aed',
  '#6366f1',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#0f172a',
]

interface AccentColorPickerProps {
  value: string
  onChange: (hex: string) => void
  error?: string | null
  isDisabled?: boolean
}

export function AccentColorPicker({ value, onChange, error, isDisabled }: AccentColorPickerProps) {
  const normalized = normalizeHex(value)

  return (
    <div className="space-y-3">
      <span className="text-sm font-medium text-foreground">Accent colour</span>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Accent colour presets">
        {PRESETS.map((hex) => (
          <button
            key={hex}
            type="button"
            disabled={isDisabled}
            aria-label={`Use accent ${hex}`}
            aria-pressed={normalized === hex}
            onClick={() => onChange(hex)}
            className={cn(
              'size-8 rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-50',
              normalized === hex ? 'border-foreground ring-2 ring-foreground/30' : 'border-border',
            )}
            style={{ backgroundColor: hex }}
          />
        ))}
        <label
          className="relative inline-flex size-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-border focus-within:ring-2 focus-within:ring-focus focus-within:ring-offset-2"
          style={{ background: 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #0ea5e9, #7c3aed, #ec4899, #ef4444)' }}
          title="Custom colour"
        >
          <span className="sr-only">Custom accent colour</span>
          <input
            type="color"
            value={normalized ?? ACCENT_COLOR_DEFAULT}
            disabled={isDisabled}
            onChange={(event) => onChange(event.target.value)}
            className="sr-only"
          />
        </label>
      </div>

      <FormField
        id="storefront-accent"
        label="Hex value"
        value={value}
        onChange={onChange}
        error={error}
        placeholder={ACCENT_COLOR_DEFAULT}
        maxLength={7}
        isDisabled={isDisabled}
      />
      <p className="text-xs text-muted">
        Themes the buttons, links and highlights across your public PayPage.
      </p>
    </div>
  )
}
