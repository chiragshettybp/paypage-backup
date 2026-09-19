import { Switch } from '@heroui/react'
import { FormField } from '../../../components/ui/FormField'
import { TextareaField } from '../../../components/ui/TextareaField'
import { STOREFRONT_LIMITS } from '../../../lib/constants'
import type { StorefrontConfig } from '../../../lib/types'
import { AccentColorPicker } from './AccentColorPicker'
import { HeroImageUploader } from './HeroImageUploader'

interface StorefrontFormProps {
  values: StorefrontConfig
  onChange: (patch: Partial<StorefrontConfig>) => void
  backgroundFile: File | null
  onBackgroundChange: (next: { file: File | null; url: string | null }) => void
  accentError?: string | null
  backgroundError?: string | null
  isDisabled?: boolean
}

export function StorefrontForm({
  values,
  onChange,
  backgroundFile,
  onBackgroundChange,
  accentError,
  backgroundError,
  isDisabled,
}: StorefrontFormProps) {
  return (
    <div className="space-y-6">
      <section className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-foreground">Hero</h2>
          <p className="text-sm text-muted">The first thing visitors see at the top of your page.</p>
        </div>
        <FormField
          id="storefront-hero-title"
          label="Hero title"
          value={values.heroTitle}
          onChange={(value) => onChange({ heroTitle: value })}
          placeholder="e.g. Design kits & 1:1 reviews"
          maxLength={STOREFRONT_LIMITS.heroTitle}
          isDisabled={isDisabled}
        />
        <TextareaField
          id="storefront-tagline"
          label="Tagline"
          value={values.tagline}
          onChange={(value) => onChange({ tagline: value })}
          placeholder="A short line about what you do and who it’s for."
          maxLength={STOREFRONT_LIMITS.tagline}
          rows={3}
          isDisabled={isDisabled}
        />
        <HeroImageUploader
          currentUrl={values.backgroundUrl}
          file={backgroundFile}
          onChange={onBackgroundChange}
          error={backgroundError}
          isDisabled={isDisabled}
        />
      </section>

      <section className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-foreground">Style</h2>
          <p className="text-sm text-muted">Give your page its own feel.</p>
        </div>
        <AccentColorPicker
          value={values.accentColor}
          onChange={(hex) => onChange({ accentColor: hex })}
          error={accentError}
          isDisabled={isDisabled}
        />
        <FormField
          id="storefront-banner"
          label="Announcement banner"
          value={values.bannerText}
          onChange={(value) => onChange({ bannerText: value })}
          placeholder="e.g. New drop is live"
          maxLength={STOREFRONT_LIMITS.bannerText}
          description="Shown as a strip at the very top. Leave empty to hide it."
          isDisabled={isDisabled}
        />
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-foreground">Sections</h2>
          <p className="text-sm text-muted">Choose what to show on your public page.</p>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">Digital products</p>
            <p className="text-xs text-muted">Show your published products.</p>
          </div>
          <Switch
            isSelected={values.showProducts}
            isDisabled={isDisabled}
            aria-label="Show digital products"
            onChange={(selected: boolean) => onChange({ showProducts: selected })}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">1:1 sessions</p>
            <p className="text-xs text-muted">Show your active bookable sessions.</p>
          </div>
          <Switch
            isSelected={values.showSessions}
            isDisabled={isDisabled}
            aria-label="Show 1:1 sessions"
            onChange={(selected: boolean) => onChange({ showSessions: selected })}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </div>
      </section>
    </div>
  )
}
