import { cn } from '../../../lib/utils'
import { formatTime } from '../../../lib/format'
import type { SessionSlot } from '../../../lib/types'
import { groupSlotsByDate } from '../lib/storefront'

interface SlotPickerProps {
  slots: SessionSlot[]
  selectedId: string | null
  onSelect: (id: string) => void
  name?: string
}

export function SlotPicker({ slots, selectedId, onSelect, name = 'session-slot' }: SlotPickerProps) {
  const groups = groupSlotsByDate(slots)

  return (
    <fieldset className="space-y-5">
      <legend className="text-sm font-medium text-foreground">Choose a time</legend>
      {groups.map((group) => (
        <div key={group.key} className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{group.label}</p>
          <div className="flex flex-wrap gap-2">
            {group.slots.map((slot) => {
              const checked = slot.id === selectedId
              return (
                <label
                  key={slot.id}
                  className={cn(
                    'cursor-pointer rounded-xl border px-3.5 py-2 text-sm font-medium transition',
                    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
                    checked
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'border-border bg-surface text-foreground hover:border-accent',
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    value={slot.id}
                    checked={checked}
                    onChange={() => onSelect(slot.id)}
                    className="sr-only"
                  />
                  {formatTime(slot.start_time)}
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </fieldset>
  )
}
