import { Dropdown } from '@heroui/react'
import { ChevronDown, ChevronUp, Copy, Eye, EyeOff, GripVertical, Plus, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils'
import type { PageSection } from '../../../lib/types'
import { PAGE_SECTION_META, type PageSectionMeta } from '../lib/sections'
import { sectionHasContent } from '../lib/edit'

interface SectionsPanelProps {
  sections: PageSection[]
  selectedId: string | null
  available: PageSectionMeta[]
  onSelect: (id: string) => void
  onAdd: (type: PageSectionMeta['type']) => void
  onToggle: (id: string) => void
  onMove: (id: string, direction: -1 | 1) => void
  onDuplicate: (id: string) => void
  onRemove: (id: string) => void
}

export function SectionsPanel({
  sections,
  selectedId,
  available,
  onSelect,
  onAdd,
  onToggle,
  onMove,
  onDuplicate,
  onRemove,
}: SectionsPanelProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-separator px-3 py-2.5">
        <h2 className="text-sm font-semibold leading-5 text-foreground">Sections</h2>
        <Dropdown>
          <Dropdown.Trigger
            aria-label="Add section"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold leading-4 text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add
          </Dropdown.Trigger>
          <Dropdown.Popover>
            <Dropdown.Menu aria-label="Add section" onAction={(key) => onAdd(key as PageSectionMeta['type'])}>
              {available.map((meta) => {
                const Icon = meta.icon
                return (
                  <Dropdown.Item key={meta.type} id={meta.type} textValue={meta.label}>
                    <Icon className="size-4" aria-hidden="true" />
                    {meta.label}
                  </Dropdown.Item>
                )
              })}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </div>

      <ul className="flex flex-1 flex-col gap-1 overflow-y-auto p-2" aria-label="Page sections">
        {sections.map((section, index) => {
          const meta = PAGE_SECTION_META[section.type]
          const Icon = meta.icon
          const selected = section.id === selectedId
          const needsContent = section.visible && !sectionHasContent(section)
          return (
            <li key={section.id}>
              <div
                className={cn(
                  'flex items-center gap-1 rounded-xl border px-2 py-1.5 transition-colors',
                  selected ? 'border-focus bg-surface-secondary' : 'border-transparent hover:bg-surface-secondary',
                )}
              >
                <span className="flex size-6 shrink-0 items-center justify-center text-muted" aria-hidden="true">
                  <GripVertical className="size-3.5" />
                </span>
                <button
                  type="button"
                  onClick={() => onSelect(section.id)}
                  aria-current={selected}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <Icon className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium leading-5 text-foreground">
                      {meta.shortLabel}
                    </span>
                    {needsContent ? (
                      <span className="block truncate text-[11px] leading-4 text-warning">Needs content</span>
                    ) : !section.visible ? (
                      <span className="block truncate text-[11px] leading-4 text-muted">Hidden</span>
                    ) : null}
                  </span>
                </button>

                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    aria-label={section.visible ? `Hide ${meta.label}` : `Show ${meta.label}`}
                    aria-pressed={section.visible}
                    onClick={() => onToggle(section.id)}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    {section.visible ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Move section up"
                    onClick={() => onMove(section.id, -1)}
                    disabled={index === 0}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-30"
                  >
                    <ChevronUp className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move section down"
                    onClick={() => onMove(section.id, 1)}
                    disabled={index === sections.length - 1}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-30"
                  >
                    <ChevronDown className="size-4" aria-hidden="true" />
                  </button>
                  <Dropdown>
                    <Dropdown.Trigger
                      aria-label={`More actions for ${meta.label}`}
                      className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      <ChevronDown className="size-4" aria-hidden="true" />
                    </Dropdown.Trigger>
                    <Dropdown.Popover>
                      <Dropdown.Menu
                        aria-label={`More actions for ${meta.label}`}
                        onAction={(key) => {
                          if (key === 'duplicate') onDuplicate(section.id)
                          if (key === 'remove') onRemove(section.id)
                        }}
                      >
                        {meta.duplicable ? (
                          <Dropdown.Item id="duplicate" textValue="Duplicate">
                            <Copy className="size-4" aria-hidden="true" />
                            Duplicate
                          </Dropdown.Item>
                        ) : null}
                        {!meta.required ? (
                          <Dropdown.Item id="remove" textValue="Remove" className="text-danger">
                            <Trash2 className="size-4" aria-hidden="true" />
                            Remove
                          </Dropdown.Item>
                        ) : null}
                      </Dropdown.Menu>
                    </Dropdown.Popover>
                  </Dropdown>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
