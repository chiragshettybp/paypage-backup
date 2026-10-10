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
      <legend className="text-sm font-semibold leading-5 tracking-tight text-foreground">Choose a time slot</legend>
      {groups.map((group) => (
        <div key={group.key} className="space-y-2">
          <p className="text-xs font-semibold uppercase leading-4 tracking-wider text-muted">{group.label}</p>
          <div className="flex flex-wrap gap-2">
            {group.slots.map((slot) => {
              const checked = slot.id === selectedId
              return (
                <label
                  key={slot.id}
                  className={cn(
                    'inline-flex min-h-11 cursor-pointer items-center rounded-xl border px-4 py-2 text-sm font-medium leading-5 tabular-nums transition-[background-color,border-color,color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] press-subtle motion-reduce:transform-none',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                    checked
                      ? 'border-accent bg-accent text-accent-foreground shadow-xs'
                      : 'border-border bg-surface text-foreground hover:border-muted',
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

