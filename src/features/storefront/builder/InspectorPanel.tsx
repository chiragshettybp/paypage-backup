import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Switch } from '@heroui/react'
import { ChevronDown, Eye, EyeOff, LayoutGrid, Plus, Rows3, Trash2 } from 'lucide-react'
import type { StorefrontComponent, StorefrontTheme } from '../../../lib/types'
import { cn } from '../../../lib/utils'
import { SECTION_META, type ComponentKind } from '../lib/sections'
import { FaqEditor } from '../components/StorefrontFaqEditor'
import { TestimonialsEditor } from '../components/StorefrontTestimonialsEditor'

const ICON_OPTIONS = [
  'award', 'badgecheck', 'book', 'bot', 'coffee', 'compass', 'file', 'flame',
  'globe', 'graduation', 'heart', 'music', 'puzzle', 'rocket', 'shield',
  'sparkle', 'star', 'trophy', 'users', 'zap',
]

const FONT_OPTIONS = [
  { key: 'Inter, ui-sans-serif, system-ui, sans-serif', label: 'Inter' },
  { key: 'ui-sans-serif, system-ui, sans-serif', label: 'System' },
  { key: 'Georgia, ui-serif, serif', label: 'Serif' },
  { key: 'Space Grotesk, Inter, sans-serif', label: 'Space Grotesk' },
  { key: 'Playfair Display, Georgia, serif', label: 'Playfair Display' },
]

const COLOR_GROUPS: {
  title: string
  tokens: { key: keyof StorefrontTheme; label: string }[]
}[] = [
  {
    title: 'Appearance',
    tokens: [
      { key: 'headerBackground', label: 'Header background' },
      { key: 'headerText', label: 'Header text' },
      { key: 'pageBackground', label: 'Page background' },
      { key: 'primaryText', label: 'Body text' },
      { key: 'secondaryText', label: 'Muted text' },
      { key: 'accent', label: 'Accent (verified, pins)' },
    ],
  },
  {
    title: 'Buttons',
    tokens: [
      { key: 'buttonBackground', label: 'Button background' },
      { key: 'buttonText', label: 'Button text' },
    ],
  },
  {
    title: 'Cards & badges',
    tokens: [
      { key: 'cardBackground', label: 'Card background' },
      { key: 'cardBorder', label: 'Card border' },
      { key: 'badgeBackground', label: 'Badge fill' },
      { key: 'badgeText', label: 'Badge text' },
    ],
  },
  {
    title: 'Tabs',
    tokens: [
      { key: 'tabActiveBackground', label: 'Active tab' },
      { key: 'tabActiveText', label: 'Active tab text' },
      { key: 'tabInactiveBackground', label: 'Inactive tab' },
      { key: 'tabInactiveText', label: 'Inactive tab text' },
    ],
  },
]

const inputClass =
  'w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm leading-5 text-foreground outline-none transition focus:border-focus focus:ring-2 focus:ring-focus/40 disabled:opacity-60'

const selectClass = `${inputClass} appearance-none`

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={className}>
      <span className="mb-1 block text-xs font-medium leading-4 text-foreground">{label}</span>
      {children}
    </label>
  )
}

const HEX_RE = /^#(?:[0-9a-f]{6}|[0-9a-f]{3})$/i

function normalizeHex(input: string): string | null {
  const match = input.trim().match(HEX_RE)
  if (!match) return null
  let hex = match[0].toLowerCase()
  if (hex.length === 4) {
    hex = `#${Array.from(hex.slice(1)).map((c) => c + c).join('')}`
  }
  return hex
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    setText(value)
    setTouched(false)
  }, [value])

  const invalid = touched && normalizeHex(text) === null

  const commit = () => {
    const normalized = normalizeHex(text)
    if (normalized) {
      setText(normalized)
      onChange(normalized)
    } else {
      setText(value)
    }
    setTouched(false)
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-1.5">
      <span className="text-xs font-medium leading-4 text-foreground">{label}</span>
      <span className="flex items-center gap-1.5">
        <input
          type="color"
          value={value || '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className="size-6 cursor-pointer rounded-md border-none bg-transparent p-0"
          aria-label={`${label} colour`}
        />
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setTouched(true)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
          }}
          aria-invalid={invalid}
          className={cn(
            'w-18 rounded-md border bg-surface px-2 py-0.5 text-xs leading-4 text-foreground outline-none focus:border-focus',
            invalid ? 'border-danger/70 focus:border-danger' : 'border-border',
          )}
          aria-label={`${label} hex`}
          spellCheck={false}
        />
      </span>
    </div>
  )
}

function DesignGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl border border-border bg-surface px-3 py-2" open>
      <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between text-xs font-semibold leading-4 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-3.5 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-2.5 space-y-2">{children}</div>
    </details>
  )
}

interface InspectorPanelProps {
  theme: StorefrontTheme
  components: StorefrontComponent[]
  selectedKind: ComponentKind | null
  onPatchTheme: (patch: Partial<StorefrontTheme>) => void
  onPatchComponent: (kind: ComponentKind, patch: Partial<StorefrontComponent>) => void
  onToggle: (kind: ComponentKind) => void
  onRemove: (kind: ComponentKind) => void
  creatorId: string | null
}

/**
 * Contextual inspector: the selected section's settings first, global
 * design tokens below. Sections whose content lives elsewhere (products,
 * sessions, profile) offer visibility plus a jump link — never duplicated
 * editors.
 */
export function InspectorPanel({
  theme,
  components,
  selectedKind,
  onPatchTheme,
  onPatchComponent,
  onToggle,
  onRemove,
  creatorId,
}: InspectorPanelProps) {
  const selected = components.find((c) => c.kind === selectedKind) ?? null

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain px-4 py-4">
      <div className="space-y-4">
        {selected ? (
          <SectionCard component={selected} onToggle={() => onToggle(selected.kind)} />
        ) : null}

        {selected ? (
          <SectionBody
            component={selected}
            theme={theme}
            onPatchTheme={onPatchTheme}
            onPatchComponent={onPatchComponent}
            creatorId={creatorId}
          />
        ) : null}

        <section aria-labelledby="inspector-design-title" className="space-y-3">
          <div>
            <h2 id="inspector-design-title" className="text-sm font-semibold leading-5 tracking-tight text-foreground">
              Design
            </h2>
            <p className="mt-0.5 text-xs leading-4 text-muted">Colours and type apply to every section.</p>
          </div>
          <div className="space-y-2">
            <DesignGroup title="Typography & Structure">
              <div className="space-y-3">
                <Field label="Font">
                  <select
                    className={selectClass}
                    value={theme.fontFamily}
                    onChange={(e) => onPatchTheme({ fontFamily: e.target.value })}
                  >
                    {FONT_OPTIONS.map((option) => (
                      <option key={option.key} value={option.key} style={{ fontFamily: option.key }}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Corners">
                    <select
                      className={selectClass}
                      value={theme.radius || 'xl'}
                      onChange={(e) => onPatchTheme({ radius: e.target.value as StorefrontTheme['radius'] })}
                    >
                      <option value="sm">Small</option>
                      <option value="md">Medium</option>
                      <option value="lg">Large</option>
                      <option value="xl">Extra Large</option>
                      <option value="full">Round</option>
                    </select>
                  </Field>
                  <Field label="Shadows">
                    <select
                      className={selectClass}
                      value={theme.shadow || 'sm'}
                      onChange={(e) => onPatchTheme({ shadow: e.target.value as StorefrontTheme['shadow'] })}
                    >
                      <option value="none">Flat</option>
                      <option value="sm">Subtle</option>
                      <option value="md">Medium</option>
                      <option value="lg">Elevated</option>
                    </select>
                  </Field>
                </div>
              </div>
            </DesignGroup>
            {COLOR_GROUPS.map((group) => (
              <DesignGroup key={group.title} title={group.title}>
                <div className="space-y-1.5">
                  {group.tokens.map((token) => (
                    <ColorField
                      key={token.key}
                      label={token.label}
                      value={theme[token.key]}
                      onChange={(value) => onPatchTheme({ [token.key]: value } as Partial<StorefrontTheme>)}
                    />
                  ))}
                </div>
              </DesignGroup>
            ))}
          </div>
        </section>

        {selected && SECTION_META[selected.kind].removable ? (
          <section aria-label="Danger zone" className="rounded-xl border border-danger/30 p-3">
            <h2 className="text-xs font-semibold uppercase leading-4 tracking-wider text-muted">Danger zone</h2>
            <button
              type="button"
              onClick={() => onRemove(selected.kind)}
              className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold leading-5 text-danger transition hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Remove {SECTION_META[selected.kind].label}
            </button>
          </section>
        ) : null}
      </div>
    </div>
  )
}

function SectionCard({
  component,
  onToggle,
}: {
  component: StorefrontComponent
  onToggle: () => void
}) {
  const meta = SECTION_META[component.kind]
  const Icon = meta.icon
  const visible = component.visible !== false

  return (
    <section aria-labelledby="inspector-section-title" className="rounded-xl border border-border bg-surface p-3 shadow-sm">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="inspector-section-title" className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
            {meta.label}
          </h2>
          <p className="truncate text-xs leading-4 text-muted">{meta.description}</p>
        </div>
        <Switch
          isSelected={visible}
          aria-label={`${visible ? 'Hide' : 'Show'} ${meta.label}`}
          onChange={onToggle}
        >
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
          </Switch.Content>
        </Switch>
      </div>
      {!visible ? (
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-surface-secondary px-2.5 py-1.5 text-xs leading-4 text-muted">
          <EyeOff className="size-3.5 shrink-0" aria-hidden="true" />
          Hidden from your public page. Toggle to show it again.
        </p>
      ) : null}
    </section>
  )
}

function SectionBody({
  component,
  theme,
  onPatchTheme,
  onPatchComponent,
  creatorId,
}: {
  component: StorefrontComponent
  theme: StorefrontTheme
  onPatchTheme: (patch: Partial<StorefrontTheme>) => void
  onPatchComponent: (kind: ComponentKind, patch: Partial<StorefrontComponent>) => void
  creatorId: string | null
}) {
  const patch = (next: Record<string, unknown>) =>
    onPatchComponent(component.kind, next as Partial<StorefrontComponent>)

  switch (component.kind) {
    case 'products': {
      const grid = theme.contentType === 'grid'
      return (
        <section className="space-y-3" aria-label="Products layout">
          <div>
            <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Layout</h3>
            <p className="mt-0.5 text-xs leading-4 text-muted">How products appear on your page.</p>
          </div>
          <div role="group" aria-label="Product card layout" className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'products', label: 'Horizontal', icon: Rows3 },
                { id: 'grid', label: 'Grid', icon: LayoutGrid },
              ] as const
            ).map((option) => {
              const active = (grid ? 'grid' : 'products') === option.id
              const OptionIcon = option.icon
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPatchTheme({ contentType: option.id })}
                  className={cn(
                    'flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-medium leading-5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    active
                      ? 'border-focus bg-accent-soft/30 text-foreground'
                      : 'border-border bg-surface text-muted hover:border-muted hover:text-foreground',
                  )}
                >
                  <OptionIcon className="size-4" aria-hidden="true" />
                  {option.label}
                </button>
              )
            })}
          </div>
          <Link
            to="/dashboard?view=products"
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-1 text-xs font-semibold leading-4 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Eye className="size-3.5" aria-hidden="true" />
            Manage products
          </Link>
        </section>
      )
    }

    case 'sessions': {
      return (
        <section className="space-y-2" aria-label="Sessions info">
          <p className="rounded-xl border border-border bg-surface p-3 text-xs leading-5 text-muted">
            Time slots are managed with each session. Availability updates appear here automatically.
          </p>
          <Link
            to="/dashboard?view=sessions"
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-1 text-xs font-semibold leading-4 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Eye className="size-3.5" aria-hidden="true" />
            Manage sessions
          </Link>
        </section>
      )
    }

    case 'testimonials': {
      return (
        <section className="space-y-3" aria-label="Testimonials manager">
          <TestimonialsEditor creatorId={creatorId} />
        </section>
      )
    }

    case 'faq': {
      return (
        <section className="space-y-3" aria-label="FAQ manager">
          <FaqEditor creatorId={creatorId} />
        </section>
      )
    }

    case 'profile':
    case 'stats':
    case 'categories':
    case 'footer': {
      const copy: Record<string, string> = {
        profile: 'Your photo, name, bio and links come from your profile and update automatically.',
        stats: 'Rating, bookings and counts are computed from your live activity.',
        categories: 'Tabs appear automatically when you have both products and sessions.',
        footer: 'The footer trust line is part of every PayPage.',
      }
      return (
        <section className="space-y-2" aria-label={`${SECTION_META[component.kind].label} info`}>
          <p className="rounded-xl border border-border bg-surface p-3 text-xs leading-5 text-muted">
            {copy[component.kind]}
          </p>
          {component.kind === 'profile' ? (
            <Link
              to="/dashboard?view=settings"
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-1 text-xs font-semibold leading-4 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              Edit profile
            </Link>
          ) : null}
        </section>
      )
    }

    case 'badges': {
      const badges = component.badges
      return (
        <section className="space-y-3" aria-label="Badges editor">
          <div>
            <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Badges</h3>
            <p className="mt-0.5 text-xs leading-4 text-muted">Show up to 4 chips beside your name.</p>
          </div>
          <ul className="space-y-2">
            {badges.map((badge, index) => (
              <li key={index} className="rounded-xl border border-border bg-surface p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium leading-4 text-foreground">Badge {index + 1}</span>
                  <button
                    type="button"
                    aria-label="Remove badge"
                    onClick={() => patch({ badges: badges.filter((_, i) => i !== index) })}
                    className="inline-flex size-10 items-center justify-center rounded-md text-muted transition hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="grid gap-2">
                  <Field label="Label">
                    <input
                      className={inputClass}
                      value={badge.label}
                      onChange={(e) =>
                        patch({ badges: badges.map((b, i) => (i === index ? { ...b, label: e.target.value } : b)) })
                      }
                      placeholder="e.g. Top rated"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Icon">
                      <select
                        className={selectClass}
                        value={badge.icon}
                        onChange={(e) =>
                          patch({ badges: badges.map((b, i) => (i === index ? { ...b, icon: e.target.value } : b)) })
                        }
                      >
                        {ICON_OPTIONS.map((icon) => (
                          <option key={icon} value={icon}>
                            {icon}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Style">
                      <select
                        className={selectClass}
                        value={badge.kind}
                        onChange={(e) =>
                          patch({
                            badges: badges.map((b, i) =>
                              i === index ? { ...b, kind: e.target.value as 'accent' | 'outline' | 'gold' } : b,
                            ),
                          })
                        }
                      >
                        <option value="accent">Accent</option>
                        <option value="outline">Outline</option>
                        <option value="gold">Gold</option>
                      </select>
                    </Field>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => patch({ badges: [...badges, { label: '', icon: 'sparkle', kind: 'accent' }] })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2 text-xs font-medium leading-4 text-muted transition hover:border-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add badge
          </button>
        </section>
      )
    }

    case 'custom_card': {
      const card = component.card
      return (
        <section className="space-y-3" aria-label="Custom card editor">
          <div>
            <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Custom card</h3>
            <p className="mt-0.5 text-xs leading-4 text-muted">A highlight card with an optional link.</p>
          </div>
          <div className="grid gap-3 rounded-xl border border-border bg-surface p-3">
            <Field label="Title">
              <input className={inputClass} value={card.title} onChange={(e) => patch({ card: { ...card, title: e.target.value } })} />
            </Field>
            <Field label="Description">
              <textarea
                className={inputClass}
                rows={2}
                value={card.description}
                onChange={(e) => patch({ card: { ...card, description: e.target.value } })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Icon">
                <select className={selectClass} value={card.icon} onChange={(e) => patch({ card: { ...card, icon: e.target.value } })}>
                  {ICON_OPTIONS.map((icon) => (
                    <option key={icon} value={icon}>
                      {icon}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Link label">
                <input
                  className={inputClass}
                  value={card.linkLabel ?? ''}
                  onChange={(e) => patch({ card: { ...card, linkLabel: e.target.value || null } })}
                  placeholder="Optional"
                />
              </Field>
            </div>
            <Field label="Link URL">
              <input
                className={inputClass}
                value={card.linkUrl ?? ''}
                onChange={(e) => patch({ card: { ...card, linkUrl: e.target.value || null } })}
                placeholder="https://"
              />
            </Field>
          </div>
        </section>
      )
    }

    case 'text': {
      const text = component.text
      return (
        <section className="space-y-3" aria-label="Text block editor">
          <div>
            <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Text block</h3>
            <p className="mt-0.5 text-xs leading-4 text-muted">A short paragraph in the middle of your page.</p>
          </div>
          <div className="grid gap-3 rounded-xl border border-border bg-surface p-3">
            <Field label="Content">
              <textarea
                className={inputClass}
                rows={3}
                value={text.content}
                onChange={(e) => patch({ text: { ...text, content: e.target.value } })}
              />
            </Field>
            <Field label="Alignment">
              <select
                className={selectClass}
                value={text.align}
                onChange={(e) =>
                  patch({ text: { ...text, align: e.target.value as 'left' | 'center' | 'right' } })
                }
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </Field>
          </div>
        </section>
      )
    }

    case 'button': {
      const button = component.button
      return (
        <section className="space-y-3" aria-label="Button editor">
          <div>
            <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Button</h3>
            <p className="mt-0.5 text-xs leading-4 text-muted">A call to action linking anywhere.</p>
          </div>
          <div className="grid gap-3 rounded-xl border border-border bg-surface p-3">
            <Field label="Label">
              <input className={inputClass} value={button.label} onChange={(e) => patch({ button: { ...button, label: e.target.value } })} />
            </Field>
            <Field label="Link URL">
              <input
                className={inputClass}
                value={button.url}
                onChange={(e) => patch({ button: { ...button, url: e.target.value } })}
                placeholder="https://"
              />
            </Field>
          </div>
        </section>
      )
    }

    case 'testimonial_cta': {
      const cta = component.cta
      return (
        <section className="space-y-3" aria-label="CTA banner editor">
          <div>
            <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">CTA banner</h3>
            <p className="mt-0.5 text-xs leading-4 text-muted">A highlighted testimonial-style banner.</p>
          </div>
          <div className="grid gap-3 rounded-xl border border-border bg-surface p-3">
            <Field label="Content">
              <textarea
                className={inputClass}
                rows={3}
                value={cta.content}
                onChange={(e) => patch({ cta: { ...cta, content: e.target.value } })}
              />
            </Field>
            <Field label="Alignment">
              <select
                className={selectClass}
                value={cta.align}
                onChange={(e) =>
                  patch({ cta: { ...cta, align: e.target.value as 'left' | 'center' | 'right' } })
                }
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </Field>
          </div>
        </section>
      )
    }

    default: {
      return (
        <section className="space-y-2" aria-label="Section options">
          <h3 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Section options</h3>
          <p className="rounded-xl border border-dashed border-border p-4 text-xs leading-5 text-muted">
            Use the toggle above to show or hide this section.
          </p>
        </section>
      )
    }
  }
}
