import { Plus, Trash2 } from 'lucide-react'
import type { StorefrontComponent, StorefrontTheme } from '../../../lib/types'
import { FaqEditor } from '../components/StorefrontFaqEditor'
import { TestimonialsEditor } from '../components/StorefrontTestimonialsEditor'

type ComponentKind = StorefrontComponent['kind']

const ICON_OPTIONS = [
  'award',
  'badgecheck',
  'book',
  'bot',
  'coffee',
  'compass',
  'file',
  'flame',
  'globe',
  'graduation',
  'heart',
  'music',
  'puzzle',
  'rocket',
  'shield',
  'sparkle',
  'star',
  'trophy',
  'users',
  'zap',
]

const FONT_OPTIONS = [
  { key: 'Inter, ui-sans-serif, system-ui, sans-serif', label: 'Inter' },
  { key: 'ui-sans-serif, system-ui, sans-serif', label: 'System' },
  { key: 'Georgia, ui-serif, serif', label: 'Serif' },
  { key: 'Space Grotesk, Inter, sans-serif', label: 'Space Grotesk' },
  { key: 'Playfair Display, Georgia, serif', label: 'Playfair Display' },
]

const THEME_TOKENS: {
  key: keyof StorefrontTheme
  label: string
  group: 'Header' | 'Page' | 'Buttons' | 'Cards' | 'Tabs'
}[] = [
  { key: 'headerBackground', label: 'Header background', group: 'Header' },
  { key: 'headerText', label: 'Header text', group: 'Header' },
  { key: 'pageBackground', label: 'Page background', group: 'Page' },
  { key: 'primaryText', label: 'Body text', group: 'Page' },
  { key: 'secondaryText', label: 'Muted text', group: 'Page' },
  { key: 'accent', label: 'Accent (verified, pins)', group: 'Page' },
  { key: 'buttonBackground', label: 'Button background', group: 'Buttons' },
  { key: 'buttonText', label: 'Button text', group: 'Buttons' },
  { key: 'cardBackground', label: 'Card background', group: 'Cards' },
  { key: 'cardBorder', label: 'Card border', group: 'Cards' },
  { key: 'badgeBackground', label: 'Badge fill', group: 'Cards' },
  { key: 'badgeText', label: 'Badge text', group: 'Cards' },
  { key: 'tabActiveBackground', label: 'Active tab', group: 'Tabs' },
  { key: 'tabActiveText', label: 'Active tab text', group: 'Tabs' },
  { key: 'tabInactiveBackground', label: 'Inactive tab', group: 'Tabs' },
  { key: 'tabInactiveText', label: 'Inactive tab text', group: 'Tabs' },
]

const inputClass =
  'w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-focus/40'

const selectClass = inputClass + ' appearance-none'

function Field({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={className}>
      <span className="mb-1 block text-xs font-medium text-foreground">{label}</span>
      {children}
    </label>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-1.5">
      <span className="text-xs font-medium text-foreground">{label}</span>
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
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-[4.5rem] rounded-md border border-border bg-surface px-1.5 py-0.5 text-xs text-foreground outline-none focus:border-accent"
          aria-label={`${label} hex`}
          spellCheck={false}
        />
      </span>
    </div>
  )
}

interface StorefrontBuilderSettingsProps {
  theme: StorefrontTheme
  onPatchTheme: (patch: Partial<StorefrontTheme>) => void
  components: StorefrontComponent[]
  selectedKind: ComponentKind | null
  onPatchComponent: (kind: ComponentKind, patch: Partial<StorefrontComponent>) => void
  creatorId: string | null
}

export function StorefrontBuilderSettings({
  theme,
  onPatchTheme,
  components,
  selectedKind,
  onPatchComponent,
  creatorId,
}: StorefrontBuilderSettingsProps) {
  const selected = components.find((c) => c.kind === selectedKind) ?? null

  return (
    <div className="h-full space-y-5 overflow-y-auto px-4 py-5">
      <section aria-labelledby="design-title" className="space-y-3">
        <div>
          <h2 id="design-title" className="text-sm font-semibold text-foreground">Design</h2>
          <p className="text-xs text-muted">Colours apply to every section on your page.</p>
        </div>

        <div className="space-y-2">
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
          <Field label="Product layout">
            <select
              className={selectClass}
              value={theme.contentType}
              onChange={(e) =>
                onPatchTheme({ contentType: e.target.value === 'grid' ? 'grid' : 'products' })
              }
            >
              <option value="products">Horizontal cards</option>
              <option value="grid">Compact grid</option>
            </select>
          </Field>
        </div>

        <div className="space-y-1.5">
          {THEME_TOKENS.map((token) => (
            <ColorField
              key={token.key}
              label={token.label}
              value={theme[token.key]}
              onChange={(value) => onPatchTheme({ [token.key]: value } as Partial<StorefrontTheme>)}
            />
          ))}
        </div>
      </section>

      <hr className="border-border" />

      {selected ? (
        <ComponentSettings component={selected} onPatchComponent={onPatchComponent} />
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted">
          Select a section on the left to edit its options.
        </p>
      )}

      <hr className="border-border" />

      <div className="space-y-6">
        <TestimonialsEditor creatorId={creatorId} />
        <FaqEditor creatorId={creatorId} />
      </div>
    </div>
  )
}

function ComponentSettings({
  component,
  onPatchComponent,
}: {
  component: StorefrontComponent
  onPatchComponent: (kind: ComponentKind, patch: Partial<StorefrontComponent>) => void
}) {
  const patch = (next: Record<string, unknown>) =>
    onPatchComponent(component.kind, next as Partial<StorefrontComponent>)

  switch (component.kind) {
    case 'badges': {
      const badges = component.badges
      return (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Badges</h3>
            <p className="text-xs text-muted">Show up to 4 chips beside your name.</p>
          </div>
          <ul className="space-y-2">
            {badges.map((badge, index) => (
              <li key={index} className="rounded-xl border border-border bg-surface p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">Badge {index + 1}</span>
                  <button
                    type="button"
                    aria-label="Remove badge"
                    onClick={() => patch({ badges: badges.filter((_, i) => i !== index) })}
                    className="rounded-md p-1 text-muted transition hover:bg-danger/10 hover:text-danger"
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
                      placeholder="e.g. Top 0.1%"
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2 text-xs font-medium text-muted transition hover:border-accent hover:text-accent"
          >
            <Plus className="size-3.5" aria-hidden="true" /> Add badge
          </button>
        </section>
      )
    }

    case 'custom_card': {
      const card = component.card
      return (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Custom card</h3>
            <p className="text-xs text-muted">A highlight card with an optional link.</p>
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
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Text block</h3>
            <p className="text-xs text-muted">A short paragraph in the middle of your page.</p>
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
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Button</h3>
            <p className="text-xs text-muted">A call to action linking anywhere.</p>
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
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">CTA banner</h3>
            <p className="text-xs text-muted">A highlighted testimonial-style banner.</p>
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

    default:
      return (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Section options</h3>
          <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted">
            {component.kind === 'faq'
              ? 'Use the FAQ list below to manage questions. Show or hide this section from the left panel.'
              : 'This section has no extra options. Use the toggle on the left to show or hide it.'}
          </p>
        </section>
      )
  }
}