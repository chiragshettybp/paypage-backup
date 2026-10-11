import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, Check, Copy, ExternalLink, MoreHorizontal, Palette, Plus, Rocket } from 'lucide-react'
import { Button, Dropdown } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { FilterBar, type FilterSelectSpec } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import type { AdminTheme } from '../lib/themesTypes'
import { themeStatusMeta } from '../lib/themesMeta'
import { useAdminThemes, useDuplicateTheme, usePublishTheme, useSetThemeStatus } from '../hooks/useAdminThemes'
import { parseThemesListUrl, serializeThemesListUrl, setThemePage, setThemeSearch, setThemeStatus } from '../lib/themesUrlState'
import { ThemePreview } from '../components/ThemePreview'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
]

export function ThemeLibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()

  const duplicate = useDuplicateTheme()
  const publish = usePublishTheme()
  const setStatus = useSetThemeStatus()

  const [confirm, setConfirm] = useState<{ theme: AdminTheme; kind: 'publish' | 'archive' } | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const state = parseThemesListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'
  const page = state.page

  const list = useAdminThemes(search, status, page)

  function apply(next: ReturnType<typeof parseThemesListUrl>) {
    setSearchParams(serializeThemesListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all'

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status === 'all' ? '' : status,
    },
  ]

  async function handleCopy(row: AdminTheme) {
    await navigator.clipboard?.writeText(`${window.location.origin}/admin/themes/${row.id}`).then(() => {
      setCopiedId(row.id)
      setTimeout(() => setCopiedId((current) => (current === row.id ? null : current)), 2000)
    })
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Theme library"
          description="Curated storefront themes on PayPage. Drafts are private to the admin; publishing exposes the theme in every creator’s Prebuilt themes picker. Archiving removes it from that picker without touching storefronts that already applied it."
        />
        <PageMetaBar
          sources={[
            { label: 'Published themes appear in the creator picker instantly', kind: 'derived' },
            { label: 'Applying a theme copies tokens onto the storefront; the theme row is not referenced afterwards', kind: 'authoritative' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setThemeSearch(state, value))}
          placeholder="Search themes…"
          label="Search themes"
        />
        <FilterBar filters={filters} onFilterChange={(_key, value) => apply(setThemeStatus(state, value))} />
        <div className="ml-auto">
          <Button variant="primary" className="min-h-11" onPress={() => navigate('/admin/themes/new')}>
            <Plus className="size-4" aria-hidden="true" />
            New theme
          </Button>
        </div>
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load themes"
          description="Something went wrong while fetching the theme library. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Palette}
          title={filtering ? 'No themes match your filters' : 'No themes yet'}
          description={
            filtering
              ? 'Try a different search or status.'
              : 'Create your first theme to give creators a head start on their storefront look.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'theme' : 'themes'}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => {
              const meta = themeStatusMeta(row.status)
              return (
                <article
                  key={row.id}
                  className="group overflow-hidden rounded-2xl border border-border bg-surface transition-[border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/themes/${row.id}`)}
                    aria-label={`Open theme “${row.name}”`}
                    className="block w-full text-left"
                  >
                    <ThemePreview config={row.theme_config} />
                  </button>
                  <div className="flex flex-col gap-2 p-3.5">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
                          {row.name}
                        </h3>
                        {row.description ? (
                          <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted">{row.description}</p>
                        ) : null}
                      </div>
                      <StatusPill tone={meta.tone} label={meta.label} />
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-separator pt-2.5">
                      <div className="min-w-0 text-xs leading-4 text-muted">
                        {row.used_by > 0 ? (
                          <>
                            <span className="font-medium text-foreground">{row.used_by}</span>{' '}
                            {row.used_by === 1 ? 'storefront' : 'storefronts'} applied
                          </>
                        ) : (
                          'Not applied yet'
                        )}
                        <span className="mx-1.5">·</span>
                        <span title={`By ${row.created_by_username ?? 'unknown'} · updated ${formatDate(row.updated_at)}`}>
                          {formatDate(row.updated_at)}
                        </span>
                      </div>
                      <Dropdown>
                        <Dropdown.Trigger
                          aria-label={`More actions for theme “${row.name}”`}
                          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          <MoreHorizontal className="size-5" aria-hidden="true" />
                        </Dropdown.Trigger>
                        <Dropdown.Popover>
                          <Dropdown.Menu
                            // D-004 remedy: items swap with row.status; remount instead.
                            key={row.status}
                            aria-label={`Actions for theme “${row.name}”`}
                            onAction={(key) => {
                              if (key === 'open') navigate(`/admin/themes/${row.id}`)
                              if (key === 'copy') void handleCopy(row)
                              if (key === 'duplicate') duplicate.run(row.id)
                              if (key === 'publish') setConfirm({ theme: row, kind: 'publish' })
                              if (key === 'archive') setConfirm({ theme: row, kind: 'archive' })
                            }}
                          >
                            <Dropdown.Item key="open" textValue="Open theme">
                              <ExternalLink className="size-4" aria-hidden="true" />
                              Open theme
                            </Dropdown.Item>
                            <Dropdown.Item key="copy" textValue="Copy theme link">
                              {copiedId === row.id ? (
                                <Check className="size-4 text-success" aria-hidden="true" />
                              ) : (
                                <Copy className="size-4" aria-hidden="true" />
                              )}
                              {copiedId === row.id ? 'Link copied' : 'Copy theme link'}
                            </Dropdown.Item>
                            <Dropdown.Item key="duplicate" textValue="Duplicate">
                              <Copy className="size-4" aria-hidden="true" />
                              Duplicate as draft
                            </Dropdown.Item>
                            {row.status !== 'published' ? (
                              <Dropdown.Item key="publish" textValue="Publish">
                                <Rocket className="size-4" aria-hidden="true" />
                                Publish
                              </Dropdown.Item>
                            ) : null}
                            {row.status !== 'archived' ? (
                              <Dropdown.Item key="archive" textValue="Archive" className="text-danger">
                                <Archive className="size-4" aria-hidden="true" />
                                Archive
                              </Dropdown.Item>
                            ) : null}
                          </Dropdown.Menu>
                        </Dropdown.Popover>
                      </Dropdown>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setThemePage(state, next))}
            itemLabel="themes"
          />
        </>
      )}

      <ConfirmDialog
        isOpen={confirm?.kind === 'publish'}
        onOpenChange={(open) => setConfirm(open ? confirm : null)}
        title={`Publish “${confirm?.theme?.name ?? ''}”?`}
        description="Publishing makes this theme available to every creator in their Prebuilt themes picker. You can unpublish (archive) it later."
        confirmLabel="Publish theme"
        isPending={publish.isPending}
        onConfirm={() => {
          if (confirm) publish.run(confirm.theme.id)
          setConfirm(null)
        }}
      />
      <ConfirmDialog
        isOpen={confirm?.kind === 'archive'}
        onOpenChange={(open) => setConfirm(open ? confirm : null)}
        title={`Archive “${confirm?.theme?.name ?? ''}”?`}
        description="Archived themes disappear from the creator picker and the list. Storefronts that already applied the theme keep their current look — applying is copy-on-apply, so nothing breaks."
        confirmLabel="Archive theme"
        tone="danger"
        confirmType={{ label: 'Type the theme name to confirm', value: confirm?.theme?.name ?? '' }}
        isPending={setStatus.isPending}
        onConfirm={() => {
          if (confirm) setStatus.run(confirm.theme.id, 'archived')
          setConfirm(null)
        }}
      />
    </div>
  )
}