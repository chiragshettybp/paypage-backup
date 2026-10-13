import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Modal, toast } from '@heroui/react'
import { Check, Layers, Sparkles } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { queryKeys } from '../../../lib/queryClient'
import { cn } from '../../../lib/utils'
import { invalidateThemeApply } from '../../admin/lib/invalidation'
import { creatorApplyTheme, fetchPublishedThemes } from '../../admin/themes/lib/themesApi'
import type { ApplyThemeResult, PublishedTheme } from '../../admin/themes/lib/themesTypes'
import { resolveStorefrontConfig } from '../lib/storefront'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'

interface ThemesModalProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  currentAppliedThemeId?: string | null
  /**
   * Materializes the caller's `creator_storefront` row if it does not exist yet
   * (a brand-new creator who has never saved has no row, and
   * `creator_apply_theme` refuses with `storefront_not_found`). The builder
   * passes a callback that saves the current draft, so applying a theme works
   * before the first manual save. Must be idempotent.
   */
  ensureStorefront?: () => Promise<void>
}

/**
 * Prebuilt Themes picker in the Storefront builder. Lists every PUBLISHED
 * theme, previews each look, and applies copy-on-apply: only the theme tokens
 * + derived accent overwrite the creator's storefront — sections, content,
 * socials and account data always survive.
 */
export function ThemesModal({ isOpen, onOpenChange, currentAppliedThemeId, ensureStorefront }: ThemesModalProps) {
  const { user, profile } = useAuth()
  const client = useQueryClient()
  const [pendingTheme, setPendingTheme] = useState<PublishedTheme | null>(null)

  const themes = useQuery<PublishedTheme[]>({
    queryKey: queryKeys.publishedThemes,
    queryFn: fetchPublishedThemes,
    enabled: isOpen,
  })

  const apply = useMutation<ApplyThemeResult, Error, string>({
    mutationFn: async (themeId: string) => {
      await ensureStorefront?.()
      return creatorApplyTheme(themeId)
    },
    onSuccess: (result: ApplyThemeResult) => {
      toast.success(`“${result.theme_name}” applied. Your storefront keeps its sections and content.`)
      invalidateThemeApply(client, user?.id ?? null, profile?.username ?? null)
      setPendingTheme(null)
      onOpenChange(false)
    },
    onError: (error: Error) => {
      toast.danger(error.message)
      setPendingTheme(null)
    },
  })

  return (
    <>
      <Modal isOpen={isOpen} onOpenChange={(open) => { if (!apply.isPending) onOpenChange(open) }}>
        <Modal.Backdrop isDismissable={!apply.isPending}>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog className="max-h-[85vh]">
              <Modal.Header>
                <Modal.Icon className="bg-accent-soft text-accent-soft-foreground">
                  <Sparkles className="size-5" aria-hidden="true" />
                </Modal.Icon>
                <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                  Prebuilt themes
                </Modal.Heading>
                <Modal.CloseTrigger aria-label="Close themes" isDisabled={apply.isPending} />
              </Modal.Header>
              <Modal.Body>
                <p className="text-sm leading-5 text-muted">
                  Applying a theme restyles your PayPage — colors, fonts and accents — without touching your
                  sections or content. You can keep fine-tuning it in the Builder afterwards.
                </p>

                {themes.isLoading ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {[0, 1].map((i) => (
                      <div key={i} className="h-48 animate-pulse rounded-2xl border border-separator bg-surface-secondary" role="status" aria-label="Loading themes" />
                    ))}
                  </div>
                ) : themes.isError ? (
                  <p className="rounded-xl border border-danger-soft bg-danger-soft px-4 py-3 text-sm leading-5 text-danger">
                    We couldn’t load the theme library. Please try again.
                  </p>
                ) : themes.data && themes.data.length > 0 ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {themes.data.map((theme: PublishedTheme) => (
                      <ThemeCard
                        key={theme.id}
                        theme={theme}
                        isCurrent={theme.id === currentAppliedThemeId}
                        isPending={apply.isPending && pendingTheme?.id === theme.id}
                        onApply={() => setPendingTheme(theme)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-separator bg-surface-secondary px-6 py-10 text-center">
                    <Layers className="size-8 text-muted" aria-hidden="true" />
                    <p className="text-sm font-semibold text-foreground">No themes published yet</p>
                    <p className="text-xs leading-4 text-muted">The platform team will publish themes here soon.</p>
                  </div>
                )}
              </Modal.Body>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <ConfirmDialog
        isOpen={pendingTheme !== null}
        onOpenChange={(open) => { if (!open && !apply.isPending) setPendingTheme(null) }}
        title="Apply this theme?"
        description={`“${pendingTheme?.name ?? ''}” will restyle your PayPage. Your sections, products, sessions, testimonials and social links stay exactly as they are.`}
        confirmLabel="Apply theme"
        isPending={apply.isPending}
        onConfirm={() => {
          if (pendingTheme) apply.mutate(pendingTheme.id)
        }}
      />
    </>
  )
}

function ThemeCard({
  theme,
  isCurrent,
  isPending,
  onApply,
}: {
  theme: PublishedTheme
  isCurrent: boolean
  isPending: boolean
  onApply: () => void
}) {
  const config = resolveStorefrontConfig(theme.theme_config)
  const tokens = config.theme

  return (
    <div className={cn('flex flex-col overflow-hidden rounded-2xl border border-separator bg-surface transition-colors', isCurrent && 'ring-2 ring-focus/60')}>
      <div className="relative h-32 shrink-0" style={{ background: tokens.pageBackground }}>
        <div className="flex h-10 items-center justify-center gap-1 px-3" style={{ background: tokens.headerBackground }}>
          <span className="size-2 rounded-full" style={{ background: tokens.headerText }} aria-hidden="true" />
          <span className="h-1.5 flex-1 rounded-full" style={{ background: `color-mix(in oklab, ${tokens.headerText} 60%, transparent)` }} aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1.5 px-3 py-2.5">
          <div className="h-2 w-2/3 rounded-full" style={{ background: tokens.primaryText }} aria-hidden="true" />
          <div className="h-1.5 w-1/2 rounded-full" style={{ background: tokens.secondaryText }} aria-hidden="true" />
        </div>
        <div className="absolute right-2 top-2 flex flex-col gap-1">
          <span className="size-3 rounded-full border" style={{ background: tokens.accent, borderColor: tokens.cardBorder }} aria-hidden="true" />
          <span className="size-3 rounded-full border" style={{ background: tokens.buttonBackground, borderColor: tokens.cardBorder }} aria-hidden="true" />
        </div>
        {isCurrent ? (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold leading-4 text-focus shadow-xs">
            <Check className="size-3" aria-hidden="true" />
            Applied
          </span>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-separator px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">{theme.name}</p>
          <p className="truncate text-xs leading-4 text-muted">
            {tokens.fontFamily?.split(',')[0] ?? 'Theme'}
            {theme.used_by > 0 ? ` · ${theme.used_by} ${theme.used_by === 1 ? 'creator' : 'creators'} using` : ''}
          </p>
        </div>
        <Button
          size="sm"
          variant={isCurrent ? 'tertiary' : 'primary'}
          className="shrink-0 min-h-8 px-3 text-xs"
          isDisabled={isCurrent}
          isPending={isPending}
          onPress={onApply}
        >
          {isCurrent ? 'Using this' : 'Apply'}
        </Button>
      </div>
    </div>
  )
}