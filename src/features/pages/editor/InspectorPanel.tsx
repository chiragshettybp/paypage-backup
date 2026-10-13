import { useState } from 'react'
import { Button } from '@heroui/react'
import { AlertTriangle } from 'lucide-react'
import { TextareaField } from '../../../components/ui/TextareaField'
import { FormField } from '../../../components/ui/FormField'
import { PAGE_LIMITS } from '../../../lib/constants'
import { cn } from '../../../lib/utils'
import type {
  PageAnimationSetting,
  PageCustomizationConfig,
  PageDesignTokens,
  PageEntityType,
  PageSection,
  PageSectionSettings,
} from '../../../lib/types'
import { PAGE_DESIGN_PRESETS, contrastWarnings, buildPageThemeVars } from '../lib/tokens'
import { PAGE_ANIMATION_PRESETS } from '../lib/animationPresets'
import { PAGE_SECTION_META } from '../lib/sections'
import { CoverEditor } from '../components/CoverEditor'
import { AnimatedBackground } from '../components/AnimatedBackground'
import { ColorField, ItemListField, OptionGroup } from './controls'

type InspectorTab = 'section' | 'design'

interface InspectorPanelProps {
  entityType: PageEntityType
  section: PageSection | null
  config: PageCustomizationConfig
  ownerId: string
  coverFallbackUrl: string | null
  onUpdateSettings: (patch: Partial<PageSectionSettings>) => void
  onUpdateDesign: (patch: Partial<PageDesignTokens>) => void
  onUpdateAnimation: (patch: Partial<PageAnimationSetting>) => void
  onApplyPreset: (tokens: PageDesignTokens) => void
  onCoverChange: (url: string | null) => void
  onUpload: (file: File) => Promise<string>
}

export function InspectorPanel({
  entityType,
  section,
  config,
  coverFallbackUrl,
  onUpdateSettings,
  onUpdateDesign,
  onUpdateAnimation,
  onApplyPreset,
  onCoverChange,
  onUpload,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<InspectorTab>('section')

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-separator p-2">
        <div role="group" aria-label="Inspector view" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-secondary p-1">
          {(['section', 'design'] as InspectorTab[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={
                tab === id
                  ? 'inline-flex min-h-9 items-center justify-center rounded-lg bg-surface text-xs font-semibold leading-4 text-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
                  : 'inline-flex min-h-9 items-center justify-center rounded-lg text-xs font-semibold leading-4 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
              }
            >
              {id === 'section' ? 'Section' : 'Design'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'section' ? (
          section ? (
            <SectionSettings
              entityType={entityType}
              section={section}
              coverUrl={config.cover.url}
              coverFallbackUrl={coverFallbackUrl}
              onUpdate={onUpdateSettings}
              onCoverChange={onCoverChange}
              onUpload={onUpload}
            />
          ) : (
            <p className="text-sm leading-5 text-muted">Select a section to edit its content.</p>
          )
        ) : (
          <DesignSettings
            config={config}
            onUpdate={onUpdateDesign}
            onUpdateAnimation={onUpdateAnimation}
            onApplyPreset={onApplyPreset}
          />
        )}
      </div>
    </div>
  )
}

interface SectionSettingsProps {
  entityType: PageEntityType
  section: PageSection
  coverUrl: string | null
  coverFallbackUrl: string | null
  onUpdate: (patch: Partial<PageSectionSettings>) => void
  onCoverChange: (url: string | null) => void
  onUpload: (file: File) => Promise<string>
}

function SectionSettings({
  entityType,
  section,
  coverUrl,
  coverFallbackUrl,
  onUpdate,
  onCoverChange,
  onUpload,
}: SectionSettingsProps) {
  const s = section.settings
  const meta = PAGE_SECTION_META[section.type]

  const header = (
    <div className="mb-3 space-y-0.5">
      <h3 className="text-sm font-semibold leading-5 text-foreground">{meta.label}</h3>
      <p className="text-xs leading-4 text-muted">{meta.description}</p>
    </div>
  )

  switch (section.type) {
    case 'cover':
      return (
        <div className="space-y-4">
          {header}
          <CoverEditor
            coverUrl={coverUrl}
            fallbackUrl={coverFallbackUrl}
            onCoverChange={onCoverChange}
            onUpload={onUpload}
          />
          <OptionGroup
            label="Cover height"
            value={s.height ?? 'standard'}
            onChange={(height) => onUpdate({ height })}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'standard', label: 'Standard' },
              { value: 'tall', label: 'Tall' },
            ]}
          />
          <ToggleRow
            label="Show title on cover"
            value={s.showTitle ?? true}
            onChange={(showTitle) => onUpdate({ showTitle })}
          />
        </div>
      )

    case 'title':
    case 'price':
      return (
        <div className="space-y-3">
          {header}
          <p className="text-xs leading-4 text-muted">
            This section always shows the {section.type === 'price' ? 'authoritative price' : 'offering title'} from
            your {entityType}. It cannot be changed here.
          </p>
        </div>
      )

    case 'description':
      return (
        <div className="space-y-4">
          {header}
          <p className="text-xs leading-4 text-muted">
            The description comes from your {entityType}. Edit it there to change the words.
          </p>
          <OptionGroup
            label="Alignment"
            value={s.align ?? 'left'}
            onChange={(align) => onUpdate({ align })}
            options={[
              { value: 'left', label: 'Left' },
              { value: 'center', label: 'Center' },
            ]}
            columns={2}
          />
        </div>
      )

    case 'whats_included':
    case 'what_you_learn':
    case 'audience':
    case 'agenda':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Heading"
            value={s.heading ?? ''}
            maxLength={PAGE_LIMITS.heading}
            onChange={(heading) => onUpdate({ heading })}
            placeholder={meta.label}
          />
          <ItemListField
            label="Items"
            items={s.items ?? []}
            onChange={(items) => onUpdate({ items })}
            placeholder="Add a point"
            maxItems={PAGE_LIMITS.maxListItems}
            maxLength={PAGE_LIMITS.listItem}
          />
        </div>
      )

    case 'faq':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Heading"
            value={s.heading ?? ''}
            maxLength={PAGE_LIMITS.heading}
            onChange={(heading) => onUpdate({ heading })}
            placeholder="Questions"
          />
          <ItemListField
            label="Q & A"
            items={s.items ?? []}
            onChange={(items) => onUpdate({ items })}
            placeholder={'Question on the first line\nAnswer on the next'}
            maxItems={PAGE_LIMITS.maxListItems}
            maxLength={PAGE_LIMITS.listItem}
            multiline
          />
        </div>
      )

    case 'custom_text':
      return (
        <div className="space-y-4">
          {header}
          <TextareaField
            label="Text"
            value={s.content ?? ''}
            maxLength={PAGE_LIMITS.content}
            rows={5}
            onChange={(content) => onUpdate({ content })}
            placeholder="Write something for your page"
          />
          <OptionGroup
            label="Alignment"
            value={s.align ?? 'left'}
            onChange={(align) => onUpdate({ align })}
            options={[
              { value: 'left', label: 'Left' },
              { value: 'center', label: 'Center' },
            ]}
            columns={2}
          />
        </div>
      )

    case 'custom_card':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Title"
            value={s.title ?? ''}
            maxLength={PAGE_LIMITS.cardTitle}
            onChange={(title) => onUpdate({ title })}
          />
          <TextareaField
            label="Description"
            value={s.description ?? ''}
            maxLength={PAGE_LIMITS.cardDescription}
            rows={3}
            onChange={(description) => onUpdate({ description })}
          />
          <FormField
            label="Link label"
            value={s.linkLabel ?? ''}
            maxLength={PAGE_LIMITS.linkLabel}
            onChange={(value) => onUpdate({ linkLabel: value || null })}
            placeholder="Learn more"
          />
          <FormField
            label="Link URL"
            type="url"
            value={s.linkUrl ?? ''}
            maxLength={PAGE_LIMITS.linkUrl}
            onChange={(value) => onUpdate({ linkUrl: value || null })}
            placeholder="https://"
          />
        </div>
      )

    case 'delivery_format':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Format"
            value={s.label ?? ''}
            maxLength={PAGE_LIMITS.sectionLabel}
            onChange={(label) => onUpdate({ label })}
            placeholder="Video call"
          />
          <TextareaField
            label="Details"
            value={s.note ?? ''}
            maxLength={PAGE_LIMITS.ctaNote}
            rows={3}
            onChange={(note) => onUpdate({ note })}
          />
        </div>
      )

    case 'schedule':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Heading"
            value={s.heading ?? ''}
            maxLength={PAGE_LIMITS.heading}
            onChange={(heading) => onUpdate({ heading })}
            placeholder="When we meet"
          />
          <TextareaField
            label="Note"
            value={s.note ?? ''}
            maxLength={PAGE_LIMITS.ctaNote}
            rows={3}
            onChange={(note) => onUpdate({ note })}
            placeholder="Timezone, joining details, slot info"
          />
          <p className="text-xs leading-4 text-muted">Duration and bookable slots come from your session.</p>
        </div>
      )

    case 'support':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Heading"
            value={s.heading ?? ''}
            maxLength={PAGE_LIMITS.heading}
            onChange={(heading) => onUpdate({ heading })}
            placeholder="Support & delivery"
          />
          <TextareaField
            label="Content"
            value={s.content ?? ''}
            maxLength={PAGE_LIMITS.content}
            rows={4}
            onChange={(content) => onUpdate({ content })}
          />
          <FormField
            label="Link label"
            value={s.linkLabel ?? ''}
            maxLength={PAGE_LIMITS.linkLabel}
            onChange={(value) => onUpdate({ linkLabel: value || null })}
          />
          <FormField
            label="Link URL"
            type="url"
            value={s.linkUrl ?? ''}
            maxLength={PAGE_LIMITS.linkUrl}
            onChange={(value) => onUpdate({ linkUrl: value || null })}
            placeholder="https://"
          />
        </div>
      )

    case 'creator':
    case 'related':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Heading"
            value={s.heading ?? ''}
            maxLength={PAGE_LIMITS.heading}
            onChange={(heading) => onUpdate({ heading })}
          />
          <p className="text-xs leading-4 text-muted">
            {section.type === 'creator'
              ? 'Your name and username are filled in automatically.'
              : 'Your other live offerings are listed automatically.'}
          </p>
        </div>
      )

    case 'cta':
      return (
        <div className="space-y-4">
          {header}
          <FormField
            label="Button label"
            value={s.label ?? ''}
            maxLength={PAGE_LIMITS.ctaLabel}
            onChange={(label) => onUpdate({ label })}
            placeholder={entityType === 'product' ? 'Buy now' : 'Book now'}
          />
          <FormField
            label="Note"
            value={s.note ?? ''}
            maxLength={PAGE_LIMITS.ctaNote}
            onChange={(note) => onUpdate({ note })}
            placeholder="Secure checkout · Instant access"
          />
          <p className="text-xs leading-4 text-muted">
            This button always performs the real {entityType === 'product' ? 'purchase' : 'booking'}.
          </p>
        </div>
      )

    default:
      return header
  }
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium leading-5 text-foreground">{label}</span>
      <Button
        size="sm"
        variant={value ? 'primary' : 'secondary'}
        className="min-h-9"
        aria-pressed={value}
        onPress={() => onChange(!value)}
      >
        {value ? 'On' : 'Off'}
      </Button>
    </div>
  )
}

const FONT_OPTIONS: PageDesignTokens['fontFamily'][] = [
  'Inter, ui-sans-serif, system-ui, sans-serif',
  'Georgia, "Times New Roman", serif',
  '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
]

const FONT_LABELS = ['Sans', 'Serif', 'Grotesk']

function DesignSettings({
  config,
  onUpdate,
  onUpdateAnimation,
  onApplyPreset,
}: {
  config: PageCustomizationConfig
  onUpdate: (patch: Partial<PageDesignTokens>) => void
  onUpdateAnimation: (patch: Partial<PageAnimationSetting>) => void
  onApplyPreset: (tokens: PageDesignTokens) => void
}) {
  const design = config.design
  const warnings = contrastWarnings(design)

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Presets</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {PAGE_DESIGN_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              size="sm"
              variant="secondary"
              className="min-h-9 justify-start gap-2 text-xs"
              onPress={() => onApplyPreset(preset.tokens)}
            >
              <span className="flex gap-0.5" aria-hidden="true">
                <span className="size-3 rounded-full" style={{ background: preset.tokens.primary }} />
                <span className="size-3 rounded-full" style={{ background: preset.tokens.pageBackground }} />
              </span>
              {preset.label}
            </Button>
          ))}
        </div>
      </section>

      <AnimationSettings config={config} onUpdate={onUpdateAnimation} />

      <section className="space-y-3">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Colors</h3>
        <ColorField label="Page background" value={design.pageBackground} onChange={(pageBackground) => onUpdate({ pageBackground })} />
        <ColorField label="Surface" value={design.surface} onChange={(surface) => onUpdate({ surface })} />
        <ColorField label="Text" value={design.text} onChange={(text) => onUpdate({ text })} />
        <ColorField label="Muted text" value={design.muted} onChange={(muted) => onUpdate({ muted })} />
        <ColorField label="Primary" value={design.primary} onChange={(primary) => onUpdate({ primary })} />
        <ColorField label="Accent" value={design.accent} onChange={(accent) => onUpdate({ accent })} />
        <ColorField label="Secondary" value={design.secondary} onChange={(secondary) => onUpdate({ secondary })} />
        {warnings.length > 0 ? (
          <ul className="space-y-1 rounded-xl border border-warning/40 bg-warning-soft p-2.5" aria-live="polite">
            {warnings.map((warning) => (
              <li key={warning.pair} className="flex items-start gap-1.5 text-xs leading-4 text-warning-soft-foreground">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {warning.pair} contrast is {warning.ratio}:1 (aim for 4.5:1)
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Typography</h3>
        <OptionGroup
          label="Font"
          value={design.fontFamily}
          onChange={(fontFamily) => onUpdate({ fontFamily })}
          options={FONT_OPTIONS.map((value, index) => ({ value, label: FONT_LABELS[index] }))}
        />
        <OptionGroup
          label="Heading weight"
          value={design.headingWeight}
          onChange={(headingWeight) => onUpdate({ headingWeight })}
          options={[
            { value: '600', label: 'Semi' },
            { value: '700', label: 'Bold' },
            { value: '800', label: 'Heavy' },
          ]}
        />
        <OptionGroup
          label="Body weight"
          value={design.bodyWeight}
          onChange={(bodyWeight) => onUpdate({ bodyWeight })}
          options={[
            { value: '400', label: 'Regular' },
            { value: '500', label: 'Medium' },
          ]}
          columns={2}
        />
        <OptionGroup
          label="Heading size"
          value={design.headingScale}
          onChange={(headingScale) => onUpdate({ headingScale })}
          options={[
            { value: 'sm', label: 'S' },
            { value: 'md', label: 'M' },
            { value: 'lg', label: 'L' },
          ]}
        />
        <OptionGroup
          label="Body size"
          value={design.bodyScale}
          onChange={(bodyScale) => onUpdate({ bodyScale })}
          options={[
            { value: 'sm', label: 'S' },
            { value: 'md', label: 'M' },
            { value: 'lg', label: 'L' },
          ]}
        />
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Layout</h3>
        <OptionGroup
          label="Content width"
          value={design.contentWidth}
          onChange={(contentWidth) => onUpdate({ contentWidth })}
          options={[
            { value: 'narrow', label: 'Narrow' },
            { value: 'standard', label: 'Standard' },
            { value: 'wide', label: 'Wide' },
          ]}
        />
        <OptionGroup
          label="Section spacing"
          value={design.sectionSpacing}
          onChange={(sectionSpacing) => onUpdate({ sectionSpacing })}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'standard', label: 'Standard' },
            { value: 'relaxed', label: 'Relaxed' },
          ]}
        />
        <OptionGroup
          label="Section alignment"
          value={design.sectionAlign}
          onChange={(sectionAlign) => onUpdate({ sectionAlign })}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Center' },
          ]}
          columns={2}
        />
        <OptionGroup
          label="Corner radius"
          value={design.radius}
          onChange={(radius) => onUpdate({ radius })}
          options={[
            { value: 'none', label: 'None' },
            { value: 'sm', label: 'S' },
            { value: 'md', label: 'M' },
            { value: 'lg', label: 'L' },
          ]}
          columns={4}
        />
        <OptionGroup
          label="Borders"
          value={design.border}
          onChange={(border) => onUpdate({ border })}
          options={[
            { value: 'none', label: 'None' },
            { value: 'subtle', label: 'Subtle' },
            { value: 'strong', label: 'Strong' },
          ]}
        />
        <OptionGroup
          label="Card style"
          value={design.cardLayout}
          onChange={(cardLayout) => onUpdate({ cardLayout })}
          options={[
            { value: 'elevated', label: 'Elevated' },
            { value: 'outlined', label: 'Outlined' },
            { value: 'flat', label: 'Flat' },
          ]}
        />
        <OptionGroup
          label="Image fit"
          value={design.imageLayout}
          onChange={(imageLayout) => onUpdate({ imageLayout })}
          options={[
            { value: 'cover', label: 'Cover' },
            { value: 'contain', label: 'Contain' },
          ]}
          columns={2}
        />
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Button</h3>
        <OptionGroup
          label="Style"
          value={design.buttonStyle}
          onChange={(buttonStyle) => onUpdate({ buttonStyle })}
          options={[
            { value: 'solid', label: 'Solid' },
            { value: 'outline', label: 'Outline' },
            { value: 'soft', label: 'Soft' },
          ]}
        />
        <OptionGroup
          label="Size"
          value={design.buttonSize}
          onChange={(buttonSize) => onUpdate({ buttonSize })}
          options={[
            { value: 'sm', label: 'S' },
            { value: 'md', label: 'M' },
            { value: 'lg', label: 'L' },
          ]}
        />
        <OptionGroup
          label="Radius"
          value={design.buttonRadius}
          onChange={(buttonRadius) => onUpdate({ buttonRadius })}
          options={[
            { value: 'sm', label: 'S' },
            { value: 'md', label: 'M' },
            { value: 'lg', label: 'L' },
            { value: 'full', label: 'Full' },
          ]}
          columns={4}
        />
        <OptionGroup
          label="Alignment"
          value={design.buttonAlign}
          onChange={(buttonAlign) => onUpdate({ buttonAlign })}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Center' },
            { value: 'right', label: 'Right' },
          ]}
        />
      </section>
    </div>
  )
}

/**
 * The Animated Background Library picker. Every thumbnail renders the real
 * effect (not a static image) themed by the page's own tokens, so a creator
 * chooses from exactly what the hero will look like.
 */
function AnimationSettings({
  config,
  onUpdate,
}: {
  config: PageCustomizationConfig
  onUpdate: (patch: Partial<PageAnimationSetting>) => void
}) {
  const { preset, enabled, intensity } = config.animation

  return (
    <section className="space-y-3">
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Animated background</h3>
        <p className="text-xs leading-4 text-muted">
          Sits behind the back link and profile header on the published page.
        </p>
      </div>

      <ToggleRow label="Show animation" value={enabled} onChange={(value) => onUpdate({ enabled: value })} />

      <div role="radiogroup" aria-label="Background animation" className="grid grid-cols-2 gap-2">
        {PAGE_ANIMATION_PRESETS.map((option) => {
          const active = option.id === preset
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onUpdate({ preset: option.id })}
              style={{
                ...buildPageThemeVars(config.design),
                ...(active ? { borderColor: 'var(--page-primary)', boxShadow: '0 0 0 2px var(--page-primary)' } : {}),
              }}
              className={cn(
                'overflow-hidden rounded-xl border text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                active ? 'border-transparent' : 'border-separator hover:border-foreground/30',
              )}
            >
              <span className="relative block h-16 w-full overflow-hidden" aria-hidden="true">
                <AnimatedBackground preset={option.id} enabled intensity="standard" />
              </span>
              <span className="block px-2 py-1.5 text-xs font-medium leading-4 text-foreground">{option.label}</span>
            </button>
          )
        })}
      </div>

      {enabled && preset !== 'bars' ? (
        <OptionGroup
          label="Intensity"
          value={intensity}
          onChange={(value) => onUpdate({ intensity: value })}
          options={[
            { value: 'subtle', label: 'Subtle' },
            { value: 'standard', label: 'Standard' },
            { value: 'bold', label: 'Bold' },
          ]}
        />
      ) : null}
    </section>
  )
}
