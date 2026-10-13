import { Button } from '@heroui/react'
import { GripVertical, Plus, X } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { FormField } from '../../../components/ui/FormField'

interface Option<T extends string> {
  value: T
  label: string
}

interface OptionGroupProps<T extends string> {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
  columns?: 2 | 3 | 4
}

export function OptionGroup<T extends string>({ label, value, options, onChange, columns = 3 }: OptionGroupProps<T>) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium leading-5 text-foreground">{label}</legend>
      <div className={cn('grid gap-1.5', columns === 2 ? 'grid-cols-2' : columns === 4 ? 'grid-cols-4' : 'grid-cols-3')}>
        {options.map((option) => {
          const active = option.value === value
          return (
            <Button
              key={option.value}
              size="sm"
              variant={active ? 'primary' : 'secondary'}
              className="min-h-9 justify-center text-xs"
              aria-pressed={active}
              onPress={() => onChange(option.value)}
            >
              {option.label}
            </Button>
          )
        })}
      </div>
    </fieldset>
  )
}

interface ColorFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
}

export function ColorField({ label, value, onChange }: ColorFieldProps) {
  return (
    <div className="flex items-end gap-2">
      <span
        className="mb-2 size-9 shrink-0 rounded-lg border border-border"
        style={{ background: value }}
        aria-hidden="true"
      />
      <FormField
        label={label}
        value={value}
        maxLength={7}
        onChange={(next) => onChange(next)}
        aria-label={`${label} hex`}
      />
    </div>
  )
}

interface ItemListFieldProps {
  label: string
  items: string[]
  onChange: (items: string[]) => void
  placeholder?: string
  maxItems: number
  maxLength: number
  multiline?: boolean
}

export function ItemListField({ label, items, onChange, placeholder, maxItems, maxLength, multiline }: ItemListFieldProps) {
  function update(index: number, value: string) {
    const next = [...items]
    next[index] = value
    onChange(next)
  }
  function remove(index: number) {
    onChange(items.filter((_, i) => i !== index))
  }
  function add() {
    if (items.length >= maxItems) return
    onChange([...items, ''])
  }

  return (
    <div className="space-y-2">
      <span className="text-sm font-medium leading-5 text-foreground">{label}</span>
      <ul className="space-y-2">
        {items.map((item, index) => (
          <li key={index} className="flex items-start gap-1.5">
            <span className="mt-2.5 flex size-5 shrink-0 items-center justify-center text-muted" aria-hidden="true">
              <GripVertical className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <FormField
                label={`${label} item ${index + 1}`}
                aria-label={`${label} item ${index + 1}`}
                value={item}
                maxLength={maxLength}
                onChange={(value) => update(index, value)}
                placeholder={placeholder}
              />
            </div>
            <button
              type="button"
              aria-label={`Remove ${label} item ${index + 1}`}
              onClick={() => remove(index)}
              className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-9"
        isDisabled={items.length >= maxItems}
        onPress={add}
      >
        <Plus className="size-3.5" aria-hidden="true" />
        Add item
      </Button>
      {multiline ? <p className="text-xs leading-4 text-muted">Use a new line inside an item where needed.</p> : null}
    </div>
  )
}
