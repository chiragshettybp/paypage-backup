-- ----------------------------------------------------------------------------
-- Fix: admin_autodm_request raised at runtime on every call.
--
-- The history subquery nested a window function inside an aggregate argument:
--
--   aggregate function calls cannot contain window function calls
--
-- Postgres only syntax-checks plpgsql bodies at CREATE time, so
-- 20260930000002 applied cleanly and the admin detail page then failed on
-- every request with "We couldn't load this AutoDM request".
--
-- The fix evaluates row_number() in an inner query and aggregates over the
-- derived rows. Numbering is unchanged: chronological, oldest = 1.
-- ----------------------------------------------------------------------------

create or replace function public.admin_autodm_request(p_request_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_row public.autodm_requests%rowtype;
  v_creator public.profiles%rowtype;
  v_reviewer public.profiles%rowtype;
  v_attempts jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_row from public.autodm_requests where id = p_request_id;
  if not found then
    return null;
  end if;

  select * into v_creator from public.profiles where id = v_row.creator_id;
  select * into v_reviewer from public.profiles where id = v_row.reviewed_by;

  -- Every attempt this creator has made, newest first, so the detail page can
  -- show "attempt 2 of 2" in context without a second round trip. attempt_no is
  -- chronological (oldest = 1); the newest row therefore carries the highest
  -- number and the list reads "attempt 3, attempt 2, attempt 1".
  -- The window function has to be evaluated in an inner query: Postgres rejects
  -- a window call nested inside an aggregate's argument list.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id,
           'instagram_handle', a.instagram_handle,
           'note', a.note,
           'status', a.status,
           'admin_note', a.admin_note,
           'created_at', a.created_at,
           'reviewed_at', a.reviewed_at,
           'attempt_no', a.attempt_no
         ) order by a.created_at desc, a.id desc), '[]'::jsonb)
    into v_attempts
    from (
      select r.*, row_number() over (order by r.created_at, r.id) as attempt_no
        from public.autodm_requests r
       where r.creator_id = v_row.creator_id
    ) a;

  return jsonb_build_object(
    'request', jsonb_build_object(
      'id', v_row.id,
      'creator_id', v_row.creator_id,
      'instagram_handle', v_row.instagram_handle,
      'note', v_row.note,
      'status', v_row.status,
      'admin_note', v_row.admin_note,
      'reviewed_at', v_row.reviewed_at,
      'created_at', v_row.created_at,
      'updated_at', v_row.updated_at,
      'reviewer_username', v_reviewer.username,
      'attempts', jsonb_array_length(v_attempts),
      -- Row-value comparison so a same-timestamp tie still resolves to exactly
      -- one position, matching the row_number() ordering used in history.
      'attempt_no', (
        select count(*)::bigint
          from public.autodm_requests h
         where h.creator_id = v_row.creator_id
           and (h.created_at, h.id) <= (v_row.created_at, v_row.id)
      )
    ),
    'creator', jsonb_build_object(
      'id', v_creator.id,
      'username', v_creator.username,
      'name', v_creator.name,
      'email', v_creator.email,
      'avatar_url', v_creator.avatar_url,
      'created_at', v_creator.created_at,
      'is_suspended', v_creator.is_suspended
    ),
    'history', v_attempts
  );
end;
$$;

revoke all on function public.admin_autodm_request(uuid) from public, anon;
grant execute on function public.admin_autodm_request(uuid) to authenticated;

comment on function public.admin_autodm_request(uuid) is
  'Admin-only AutoDM request detail: the row, the creator profile, the reviewer username and every attempt that creator has made (newest first, chronological attempt_no). request.attempt_no is this row''s chronological position and request.attempts the creator''s total. Returns NULL when the request no longer exists.';
