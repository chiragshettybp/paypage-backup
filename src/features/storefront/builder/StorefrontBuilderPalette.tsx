import { Button } from '@heroui/react'
import { ChevronDown, ChevronUp, Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { STOREFRONT_COMPONENT_TYPES, type StorefrontComponent, type StorefrontComponentType } from '../../../lib/types'

type ComponentKind = StorefrontComponent['kind']

const COMPONENT_LABELS: Record<ComponentKind, string> = {
  profile: 'Profile',
  stats: 'Stats & ratings',
  badges: 'Badges',
  testimonials: 'Testimonials',
  categories: 'Category tabs',
  products: 'Digital products',
  sessions: '1:1 calls',
  custom_card: 'Custom card',
  text: 'Text block',
  button: 'Button',
  testimonial_cta: 'CTA banner',
  faq: 'FAQ',
  footer: 'Footer',
}

const ALWAYS_PRESENT: readonly ComponentKind[] = ['profile', 'stats', 'footer']

interface StorefrontBuilderPaletteProps {
  components: StorefrontComponent[]
  selectedKind: ComponentKind | null
  onSelect: (kind: ComponentKind) => void
  onToggle: (kind: ComponentKind) => void
  onMove: (kind: ComponentKind, dir: -1 | 1) => void
  onRemove: (kind: ComponentKind) => void
  onAdd: (kind: StorefrontComponentType) => void
}

export function StorefrontBuilderPalette({
  components,
  selectedKind,
  onSelect,
  onToggle,
  onMove,
  onRemove,
  onAdd,
}: StorefrontBuilderPaletteProps) {
  const hasKind = (kind: string) => components.some((c) => c.kind === kind)
  const addable = STOREFRONT_COMPONENT_TYPES.filter((kind) => !hasKind(kind))

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-5 pb-3">
        <h2 className="text-sm font-semibold text-foreground">Sections</h2>
        <p className="text-xs text-muted">Reorder, show or hide the pieces of your storefront.</p>
      </div>

      <ul className="min-h-0 max-h-[50vh] flex-1 space-y-1.5 overflow-y-auto px-3 lg:max-h-none" role="list" aria-label="Storefront sections">
        {components.map((component, index) => (
          <li key={component.kind}>
            <div
              className={cn(
                'flex items-center gap-1 rounded-xl border px-2 py-2 transition',
                selectedKind === component.kind
                  ? 'border-accent/60 bg-accent/5'
                  : 'border-transparent bg-surface hover:border-border',
              )}
            >
              <button
                type="button"
                title={component.visible ? 'Hide section' : 'Show section'}
                aria-label={`${component.visible ? 'Hide' : 'Show'} ${COMPONENT_LABELS[component.kind]}`}
                aria-pressed={component.visible}
                onClick={() => onToggle(component.kind)}
                className={cn(
                  'rounded-md p-1 transition',
                  component.visible ? 'text-primary' : 'text-muted',
                )}
              >
                {component.visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
              </button>

              <button
                type="button"
                onClick={() => onSelect(component.kind)}
                aria-current={selectedKind === component.kind ? 'true' : undefined}
                className="min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-left text-sm font-medium text-foreground transition hover:bg-muted/30"
              >
                {COMPONENT_LABELS[component.kind]}
                {!component.visible ? (
                  <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                    Hidden
                  </span>
                ) : null}
              </button>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label={`Move up ${COMPONENT_LABELS[component.kind]}`}
                  onClick={() => onMove(component.kind, -1)}
                  disabled={index === 0}
                  className="rounded p-1 text-muted transition hover:bg-muted/40 disabled:opacity-30"
                >
                  <ChevronUp className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Move down ${COMPONENT_LABELS[component.kind]}`}
                  onClick={() => onMove(component.kind, 1)}
                  disabled={index === components.length - 1}
                  className="rounded p-1 text-muted transition hover:bg-muted/40 disabled:opacity-30"
                >
                  <ChevronDown className="size-4" />
                </button>
                {!ALWAYS_PRESENT.includes(component.kind) ? (
                  <button
                    type="button"
                    aria-label={`Remove ${COMPONENT_LABELS[component.kind]}`}
                    onClick={() => onRemove(component.kind)}
                    className="rounded p-1 text-muted transition hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="size-4" />
                  </button>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="border-t border-border px-3 py-3">
        <div className="flex flex-wrap gap-1.5">
          {addable.length > 0 ? (
            addable.map((kind) => (
              <Button
                key={kind}
                size="sm"
                variant="outline"
                onPress={() => onAdd(kind)}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                {COMPONENT_LABELS[kind]}
              </Button>
            ))
          ) : (
            <p className="px-1 py-1 text-xs text-muted">All sections are added.</p>
          )}
        </div>
      </div>
    </div>
  )
}