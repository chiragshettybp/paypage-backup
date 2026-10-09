-- =============================================================================
-- CLIPPING DETAIL PAGES - clip_my_campaigns projects the campaign brief
-- =============================================================================
-- RESULT
--   clip_my_campaigns() gains two campaign columns it already joins:
--   instructions and drive_url.
--
--   The creator campaign detail page renders the brief (instructions) and the
--   resources link (drive_url) for a campaign the creator has joined. The
--   participation row is the primary data source for that page because a
--   paused campaign is dropped from clip_browse_campaigns(), so a joined
--   creator must be able to read the brief from their own participation
--   payload without relying on the campaign still being browsable.
--
--   Additive only: no caller reads these keys positionally, the browse RPC
--   already projects both columns, and the guard / grants / stability of the
--   function are unchanged.

begin;

create or replace function public.clip_my_campaigns()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_creator uuid := auth.uid();
begin
  if v_creator is null
     or not exists (
       select 1 from public.profiles
       where id = v_creator
         and role = 'creator'
         and is_suspended = false
     ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'ok', true,
    'campaigns', coalesce((
      -- Newest join first. The tie-break is participation_id, not id: the
      -- subquery exposes the participation row's id under its own name, so
      -- ordering by c.id would be a parse error and the whole RPC would fail
      -- for every creator who has ever joined anything.
      select jsonb_agg(to_jsonb(c) order by c.joined_at desc, c.participation_id desc)
      from (
        select
          p.id as participation_id,
          p.campaign_id,
          p.clip_code,
          p.status as participation_status,
          p.joined_at,
          p.stopped_at,
          p.stop_reason,
          p.code_rotated_at,
          cc.title,
          cc.banner_url,
          cc.description,
          cc.instructions,
          cc.drive_url,
          cc.platforms,
          cc.budget_total,
          cc.budget_committed,
          (cc.budget_total - cc.budget_committed) as budget_remaining,
          cc.payout_per_1k_views,
          cc.min_reward_threshold,
          cc.max_reward_per_submission,
          cc.participant_limit,
          cc.max_clips_per_creator,
          cc.starts_at,
          cc.ends_at,
          cc.status as campaign_status,
          cc.published_at,
          cc.closed_at,
          coalesce(cl.clip_count, 0) as clip_count,
          coalesce(cl.pending_clips, 0) as pending_clips,
          coalesce(cl.under_review_clips, 0) as under_review_clips,
          coalesce(cl.deferred_clips, 0) as deferred_clips,
          coalesce(cl.approved_clips, 0) as approved_clips,
          coalesce(cl.rejected_clips, 0) as rejected_clips,
          coalesce(cl.lapsed_clips, 0) as lapsed_clips
        from public.clip_campaign_participants p
        join public.clip_campaigns cc on cc.id = p.campaign_id
        left join lateral (
          select
            count(*)::bigint as clip_count,
            count(*) filter (where cl.status = 'pending')::bigint     as pending_clips,
            count(*) filter (where cl.status = 'under_review')::bigint as under_review_clips,
            count(*) filter (where cl.status = 'deferred')::bigint    as deferred_clips,
            count(*) filter (where cl.status = 'approved')::bigint    as approved_clips,
            count(*) filter (where cl.status = 'rejected')::bigint    as rejected_clips,
            count(*) filter (where cl.status = 'lapsed')::bigint      as lapsed_clips
          from public.clips cl
          where cl.participation_id = p.id
        ) cl on true
        where p.creator_id = v_creator
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.clip_my_campaigns() from public, anon;
grant execute on function public.clip_my_campaigns() to authenticated;

comment on function public.clip_my_campaigns() is
  'Creator my campaigns: every participation row with its campaign snapshot (including the brief: instructions + drive_url) and clip stats by status. Stable: reads only.';

commit;
