import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { Card } from '../../../../components/ui/Card'
import { ClipCampaignForm } from '../components/ClipCampaignForm'
import { useCreateClipCampaign } from '../hooks/useAdminClipCampaigns'
import { clipCampaignPageHref } from '../lib/clipsUrlState'
import type { AdminClipCampaignInput } from '../../lib/types'

/**
 * Full-page campaign creation. This is the only create entry point: the list
 * page links here and there is no create drawer. Every edit / lifecycle /
 * participant / review action lives on the campaign detail page
 * (`/admin/clips/campaigns/:id`), so creation is the only write that happens
 * outside a detail page.
 */
export function ClipCampaignCreatePage() {
  const navigate = useNavigate()
  const create = useCreateClipCampaign()

  async function handleSubmit(payload: Partial<AdminClipCampaignInput>) {
    // `mutateAsync` settles with the write: on success we land on the new
    // campaign's detail page, on failure the toast already reported it and the
    // form (and its values) stays on screen.
    try {
      const result = await create.mutateAsync(payload as AdminClipCampaignInput)
      navigate(clipCampaignPageHref(result.campaign_id))
    } catch {
      // Failure path: keep the form.
    }
  }

  return (
    <div className="space-y-6">
      <Link
        to="/admin?view=clips"
        className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to clipping campaigns
      </Link>

      <div className="space-y-2">
        <PageHeader
          title="New campaign"
          description="Drafts are invisible to creators until published. Publishing, pausing and closing happen on the campaign page after creation."
        />
        <PageMetaBar sources={[{ label: 'Creates a draft via admin_clip_create_campaign', kind: 'authoritative' }]} />
      </div>

      <Card padding="lg">
        <ClipCampaignForm
          campaign={null}
          onSubmit={handleSubmit}
          onCancel={() => navigate('/admin?view=clips')}
          isPending={create.isPending}
        />
      </Card>

      <span className="sr-only" aria-live="polite">
        {create.isPending ? 'Creating…' : ''}
      </span>
    </div>
  )
}
