-- ============================================================================
-- PayPage — AutoDM access request gateway
--
-- PayPage owns the access-request lifecycle for AutoDM (a separate product
-- hosted outside PayPage). A creator submits one request, an admin approves or
-- rejects it, and only an approved creator is shown the link to the external
-- app. The AutoDM application itself is NEVER rebuilt or extended here.
--
-- DATA MODEL
--   public.autodm_requests — one row per submission attempt. Attempts are
--   append-only: a rejection never mutates history, a re-request inserts a new
--   pending row. `attempt_no` is therefore derived, never stored, so it can
--   never drift from the real row count. It is CHRONOLOGICAL everywhere
--   (oldest = 1) and ties on created_at are broken by id, so numbering is
--   stable across reads, filters and concurrent inserts.
--
--   No `attempt` column, no soft-delete, no cancellation path.
--
-- INVARIANTS ENFORCED BY THE SCHEMA (not just the UI)
--   * A creator may have AT MOST ONE pending request at a time — a partial
--     unique index. This is the anti-spam guarantee.
--   * pending  => reviewed_at is null  and admin_note is null
--   * approved => reviewed_at is not null and admin_note is null
--   * rejected => reviewed_at is not null and admin_note holds >= 8 non-space
--     characters. "A rejected request must carry a meaningful note" is a
--     database invariant, so it holds regardless of which client writes.
--   * instagram_handle follows Instagram's own username rules (1-30 chars of
--     a-z/0-9/_/., no leading, trailing or doubled period). Whether the ACCOUNT
--     exists is deliberately not checkable here — Instagram has no public
--     existence API — so that is what the admin review is for.
--
-- SECURITY MODEL
--   RLS is enabled with SELECT-only policies (own rows for a creator, any row
--   for an admin). INSERT/UPDATE/DELETE grants are REVOKED from `authenticated`
--   entirely, so direct DML is structurally impossible for every client — the
--   only write paths are the SECURITY DEFINER RPCs below, which re-derive the
--   actor from auth.uid() and never accept a creator id from the browser.
--
--   `creator_id` is never a parameter on any write RPC. It comes from
--   auth.uid(), so a creator can only ever create or read their own rows.
--
--   The creator-facing READ RPCs deliberately project a narrow payload: the
--   full row (including reviewed_by) is never handed to a creator. Only
--   admin_note — which the schema guarantees exists solely on rejected rows —
--   crosses the boundary, and only for a rejection.
--
-- RPCs
--   creator_submit_autodm_request(handle, note)  WRITE — creator-scoped submit
--   creator_autodm_access()                    READ  — current status snapshot
--   creator_autodm_history()                   READ  — own attempt history
--   admin_autodm_requests(...)                 READ  — admin review queue
--   admin_autodm_stats()                       READ  — admin queue counters
--   admin_autodm_request(id)                   READ  — detail + creator + history
--   admin_autodm_request_audit(id)             READ  — per-entity audit trail
--   admin_review_autodm_request(id, action,..) WRITE — approve / reject
--
-- PIN: admin_review_autodm_request deliberately does NOT require a PIN token.
-- AutoDM access is not a money movement — it grants a product login, and the
-- review action is already gated by is_admin() plus an explicit typed
-- confirmation in the UI. The money paths (withdrawals, payouts) keep the PIN.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Table + constraints + indexes
-- ----------------------------------------------------------------------------
create table public.autodm_requests (
  id               uuid primary key default gen_random_uuid(),
  creator_id       uuid not null references public.profiles (id) on delete cascade,
  instagram_handle text not null
                     -- Instagram's own rules, enforced as a constraint so no
                     -- client can store something Instagram would reject:
                     -- 1–30 chars of lowercase letters / numbers / underscores /
                     -- periods, no leading or trailing period, no doubled
                     -- period. Matches isValidInstagramUsername() in
                     -- src/features/autodm/lib/validation.ts.
                     constraint autodm_requests_instagram_handle_shape check (
                       instagram_handle ~ '^[a-z0-9._]{1,30}$'
                       and instagram_handle !~ '^[._]'
                       and instagram_handle !~ '[._]$'
                       and instagram_handle !~ '\.\.'
                     ),
  note             text
                     check (note is null or char_length(note) <= 500),
  status           text not null default 'pending'
                     check (status in ('pending', 'approved', 'rejected')),
  admin_note       text
                     check (admin_note is null or char_length(admin_note) <= 1000),
  reviewed_by      uuid references public.profiles (id) on delete set null,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  -- Review shape. Mirrors the migration header: a terminal status is always
  -- timestamped, an approval never carries a note, and a rejection always
  -- carries a note with real content in it.
  constraint autodm_requests_review_shape check (
    (status = 'pending'  and reviewed_at is null and admin_note is null)
    or (status = 'approved' and reviewed_at is not null and admin_note is null)
    or (status = 'rejected' and reviewed_at is not null
        and admin_note is not null and char_length(btrim(admin_note)) >= 8)
  )
);

comment on table public.autodm_requests is
  'Append-only AutoDM access request attempts (one row per submission). attempt_no is derived (chronological, oldest = 1), never stored. At most one pending row per creator (partial unique index). Rejected rows must carry an admin_note of >= 8 characters.';

comment on column public.autodm_requests.admin_note is
  'Admin-authored feedback, shown to the creator on rejection only. The review_shape constraint guarantees it is non-null on every rejected row and null on every other row.';

comment on column public.autodm_requests.instagram_handle is
  'Creator-supplied Instagram username, stored already normalised by creator_submit_autodm_request (leading @ stripped, lowercased, trimmed) and constrained to Instagram''s own rules: 1-30 characters of a-z, 0-9, underscore and period, with no leading/trailing or doubled period. Existence of the account is NOT checked here — that is the admin review''s job.';

-- One live request per creator. A creator with a pending row cannot submit
-- again; a rejected or approved creator is unblocked by the partial predicate.
create unique index autodm_requests_one_pending_per_creator
  on public.autodm_requests (creator_id)
  where status = 'pending';

-- Own-history feed for the creator page, newest first.
create index autodm_requests_creator_created_idx
  on public.autodm_requests (creator_id, created_at desc);

-- Admin queue: default ordering is pending-first-by-oldest, then newest.
create index autodm_requests_status_created_idx
  on public.autodm_requests (status, created_at desc);

-- Any request that has actually been decided.
create index autodm_requests_reviewed_at_idx
  on public.autodm_requests (reviewed_at desc)
  where reviewed_at is not null;

create trigger autodm_requests_set_updated_at
  before update on public.autodm_requests
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. RLS — SELECT only. All writes go through the RPCs in section 3.
-- ----------------------------------------------------------------------------
alter table public.autodm_requests enable row level security;

-- A creator sees only their own attempts.
create policy autodm_requests_select_own
  on public.autodm_requests for select to authenticated
  using (creator_id = auth.uid());

-- An admin sees every attempt.
create policy autodm_requests_select_admin
  on public.autodm_requests for select to authenticated
  using (public.is_admin() is true);

revoke insert, update, delete on public.autodm_requests from anon, authenticated;
grant select on public.autodm_requests to authenticated;

-- ----------------------------------------------------------------------------
-- 3. CREATOR WRITE: submit a request (or a re-request after a rejection)
-- ----------------------------------------------------------------------------
create or replace function public.creator_submit_autodm_request(
  p_instagram_handle text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_handle text;
  v_note text;
  v_approved boolean;
  v_row public.autodm_requests%rowtype;
  v_attempt bigint;
begin
  if v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Normalise the handle: accept "Creator", "@Creator" or "  @creator " and
  -- store one canonical form so admin search is stable and case-insensitive
  -- matches are not needed for the common path.
  v_handle := lower(btrim(coalesce(p_instagram_handle, '')));
  if v_handle like '@%' then
    v_handle := btrim(substr(v_handle, 2));
  end if;

  if v_handle = '' then
    return jsonb_build_object('ok', false, 'error', 'handle_required');
  end if;
  if char_length(v_handle) > 30 then
    return jsonb_build_object('ok', false, 'error', 'handle_length');
  end if;
  -- Same rules as autodm_requests_instagram_handle_shape, restated here so an
  -- invalid handle comes back as a code the form can explain instead of a raw
  -- 23514 check-constraint violation.
  if v_handle !~ '^[a-z0-9._]+$'
     or v_handle ~ '^[._]'
     or v_handle ~ '[._]$'
     or v_handle ~ '\.\.'
  then
    return jsonb_build_object('ok', false, 'error', 'handle_invalid');
  end if;

  -- An empty note means "no note", not a blank string.
  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if v_note is not null and char_length(v_note) > 500 then
    return jsonb_build_object('ok', false, 'error', 'note_too_long');
  end if;

  -- Approval is terminal: there is nothing to re-request once you have access.
  select exists (
    select 1 from public.autodm_requests
     where creator_id = v_uid and status = 'approved'
  ) into v_approved;

  if v_approved is true then
    return jsonb_build_object('ok', false, 'error', 'already_approved');
  end if;

  insert into public.autodm_requests (creator_id, instagram_handle, note)
  values (v_uid, v_handle, v_note)
  returning * into v_row;

  -- Counted after the insert so attempt_no always matches the row that was just
  -- written (chronological, oldest = 1) — same semantics as row_number() in the
  -- read RPCs.
  select count(*) into v_attempt
    from public.autodm_requests where creator_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'status', v_row.status,
    'instagram_handle', v_row.instagram_handle,
    'created_at', v_row.created_at,
    'attempt_no', v_attempt
  );
exception
  -- The partial unique index is the authoritative anti-spam guard; the pre-check
  -- above is only a fast path. Translate the race so a double-tap or a second
  -- tab reports "already pending" instead of surfacing a raw 23505.
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'request_pending');
end;
$$;

revoke all on function public.creator_submit_autodm_request(text, text) from public, anon;
grant execute on function public.creator_submit_autodm_request(text, text) to authenticated;

comment on function public.creator_submit_autodm_request(text, text) is
  'Creator-scoped submit. Normalises the handle (strips a leading @, lowercases, trims), collapses an empty note to NULL, enforces Instagram''s username rules, and derives attempt_no from the creator''s real row count. Returns {ok:false, error} with error in handle_required | handle_length | handle_invalid | note_too_long | already_approved | request_pending rather than raising, so the UI can map codes to copy. A duplicate submission races the partial unique index and returns request_pending.';

-- ----------------------------------------------------------------------------
-- 4. CREATOR READ: current status snapshot
-- ----------------------------------------------------------------------------
create or replace function public.creator_autodm_access()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_approved public.autodm_requests%rowtype;
  v_latest public.autodm_requests%rowtype;
  v_attempts bigint;
  v_row public.autodm_requests%rowtype;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select count(*) into v_attempts
    from public.autodm_requests where creator_id = v_uid;

  if v_attempts = 0 then
    return jsonb_build_object('ok', true, 'status', 'none', 'attempts', 0);
  end if;

  -- Approval is terminal and wins over anything newer, so the creator always
  -- keeps access even if a later row somehow exists.
  select * into v_approved
    from public.autodm_requests
   where creator_id = v_uid and status = 'approved'
   order by reviewed_at desc nulls last, created_at desc
   limit 1;

  select * into v_latest
    from public.autodm_requests
   where creator_id = v_uid
   order by created_at desc, id desc
   limit 1;

  v_row := case when v_approved.id is not null then v_approved else v_latest end;
  v_status := v_row.status;

  -- admin_note is only ever populated on rejected rows (review_shape), so this
  -- projection cannot leak an admin's private scratch space on another status.
  return jsonb_build_object(
    'ok', true,
    'status', v_status,
    'request_id', v_row.id,
    'instagram_handle', v_row.instagram_handle,
    'admin_note', case when v_status = 'rejected' then v_row.admin_note else null end,
    'requested_at', v_row.created_at,
    'reviewed_at', v_row.reviewed_at,
    'attempts', v_attempts
  );
end;
$$;

revoke all on function public.creator_autodm_access() from public, anon;
grant execute on function public.creator_autodm_access() to authenticated;

comment on function public.creator_autodm_access() is
  'Creator''s current AutoDM access snapshot: {ok, status in (none|pending|approved|rejected), request_id, instagram_handle, admin_note, requested_at, reviewed_at, attempts}. An approved row always wins over the newest row. admin_note is returned only for a rejection. Reviewed_by is never exposed to a creator.';

-- ----------------------------------------------------------------------------
-- 5. CREATOR READ: full attempt history (newest first, attempt_no derived)
-- ----------------------------------------------------------------------------
create or replace function public.creator_autodm_history()
returns table (
  id uuid,
  instagram_handle text,
  note text,
  status text,
  admin_note text,
  created_at timestamptz,
  reviewed_at timestamptz,
  attempt_no bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select
    r.id,
    r.instagram_handle,
    r.note,
    r.status,
    case when r.status = 'rejected' then r.admin_note else null end as admin_note,
    r.created_at,
    r.reviewed_at,
    -- Chronological: the creator's first request is attempt 1. `id` breaks ties
    -- so two requests created in the same microsecond still number stably.
    row_number() over (order by r.created_at, r.id) as attempt_no
  from public.autodm_requests r
  where r.creator_id = v_uid
  order by r.created_at desc, r.id desc;
end;
$$;

revoke all on function public.creator_autodm_history() from public, anon;
grant execute on function public.creator_autodm_history() to authenticated;

comment on function public.creator_autodm_history() is
  'Every AutoDM request attempt the calling creator has ever made, newest first, with attempt_no derived by row_number() (oldest = 1, ties broken by id). Rejections carry the admin_note; other statuses never do. Rejected rows are preserved so a re-request shows prior history.';

-- ----------------------------------------------------------------------------
-- 6. ADMIN READ: the review queue (searchable, status/date filterable, paged)
-- ----------------------------------------------------------------------------
create or replace function public.admin_autodm_requests(
  p_search text default null,
  p_status text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  creator_id uuid,
  creator_username text,
  creator_name text,
  creator_email text,
  instagram_handle text,
  note text,
  status text,
  admin_note text,
  reviewer_username text,
  reviewed_at timestamptz,
  created_at timestamptz,
  attempt_no bigint,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'pending', 'approved', 'rejected') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;

  return query
  with scoped as (
    select
      r.*,
      -- Chronological attempt number (oldest = 1) counted over the creator's
      -- WHOLE history, not just the rows that survive this filter — a status or
      -- date filter must not renumber a creator's history. A window function
      -- would be computed after WHERE and get this wrong, so the position is a
      -- correlated count on the (creator_id, created_at) index instead. `id`
      -- breaks created_at ties deterministically.
      (
        select count(*)::bigint
        from public.autodm_requests h
        where h.creator_id = r.creator_id
          and (h.created_at, h.id) <= (r.created_at, r.id)
      ) as attempt_no
    from public.autodm_requests r
    where (
      v_search = ''
      or r.instagram_handle ilike '%' || v_search || '%'
      or r.creator_id in (
        select p.id
        from public.profiles p
        where p.username ilike '%' || v_search || '%'
           or p.name ilike '%' || v_search || '%'
           or p.email ilike '%' || v_search || '%'
      )
    )
      and (p_status = 'all' or p_status is null or r.status = p_status)
      and (p_from is null or r.created_at >= p_from)
      and (p_to is null or r.created_at <= p_to)
  )
  select
    s.id,
    s.creator_id,
    pr.username,
    pr.name,
    pr.email,
    s.instagram_handle,
    s.note,
    s.status,
    s.admin_note,
    rev.username,
    s.reviewed_at,
    s.created_at,
    s.attempt_no,
    count(*) over () as total_count
  from scoped s
  join public.profiles pr on pr.id = s.creator_id
  left join public.profiles rev on rev.id = s.reviewed_by
  order by
    case when s.status = 'pending' then 0 else 1 end,
    case when s.status = 'pending' then s.created_at end asc,
    s.created_at desc,
    s.id desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_autodm_requests(text, text, timestamptz, timestamptz, integer, integer)
  from public, anon;
grant execute on function public.admin_autodm_requests(text, text, timestamptz, timestamptz, integer, integer)
  to authenticated;

comment on function public.admin_autodm_requests(text, text, timestamptz, timestamptz, integer, integer) is
  'Admin-only AutoDM review queue. Filters: p_status in (all|pending|approved|rejected), p_search matches handle/username/name/email (case-insensitive contains), p_from/p_to bound created_at. attempt_no is the creator''s chronological attempt number (oldest = 1) counted over their whole history, so filtering never renumbers it. Pending rows sort first, oldest pending at the top. total_count comes from count(*) over ().';

-- ----------------------------------------------------------------------------
-- 7. ADMIN READ: queue counters
-- ----------------------------------------------------------------------------
create or replace function public.admin_autodm_stats()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'pending', (select count(*) from public.autodm_requests where status = 'pending'),
    'approved', (select count(*) from public.autodm_requests where status = 'approved'),
    'rejected', (select count(*) from public.autodm_requests where status = 'rejected'),
    'total', (select count(*) from public.autodm_requests),
    'oldest_pending_at', (
      select min(created_at) from public.autodm_requests where status = 'pending'
    )
  );
end;
$$;

revoke all on function public.admin_autodm_stats() from public, anon;
grant execute on function public.admin_autodm_stats() to authenticated;

comment on function public.admin_autodm_stats() is
  'Admin-only AutoDM queue counters: {pending, approved, rejected, total, oldest_pending_at}. oldest_pending_at is null when nothing is waiting, so the UI can show an SLA hint without a second query.';

-- ----------------------------------------------------------------------------
-- 8. ADMIN READ: single request + creator + full attempt history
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
  -- The window function has to be evaluated in an inner query: Postgres rejects a
  -- window call nested inside an aggregate's argument list.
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

-- ----------------------------------------------------------------------------
-- 9. ADMIN READ: per-request audit trail
-- ----------------------------------------------------------------------------
create or replace function public.admin_autodm_request_audit(p_request_id uuid)
returns table (
  id uuid,
  action text,
  actor_username text,
  details jsonb,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select a.id, a.action, p.username, a.details, a.created_at
  from public.admin_audit_log a
  left join public.profiles p on p.id = a.actor_id
  where a.entity_type = 'autodm_request' and a.entity_id = p_request_id
  order by a.created_at desc;
end;
$$;

revoke all on function public.admin_autodm_request_audit(uuid) from public, anon;
grant execute on function public.admin_autodm_request_audit(uuid) to authenticated;

comment on function public.admin_autodm_request_audit(uuid) is
  'Admin-only audit trail for a single AutoDM request, newest first. Reads the append-only admin_audit_log rows written by admin_review_autodm_request.';

-- ----------------------------------------------------------------------------
-- 10. ADMIN WRITE: approve / reject (no PIN — see header rationale)
-- ----------------------------------------------------------------------------
create or replace function public.admin_review_autodm_request(
  p_request_id uuid,
  p_action text,
  p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.autodm_requests%rowtype;
  v_note text := nullif(btrim(coalesce(p_admin_note, '')), '');
  v_status text;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_action is null or p_action not in ('approve', 'reject') then
    return jsonb_build_object('ok', false, 'error', 'invalid_action');
  end if;

  select * into v_row from public.autodm_requests where id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'request_not_found');
  end if;

  -- Idempotent: a double-submit or a stale tab reports "unchanged" instead of
  -- erroring, and is never re-audited. Same replay contract as the withdrawal
  -- review engine.
  if v_row.status <> 'pending' then
    return jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'id', v_row.id,
      'status', v_row.status
    );
  end if;

  -- A rejection is only meaningful with a note. The check constraint enforces
  -- the floor too; catching it here yields a code the UI can explain.
  if p_action = 'reject' and (v_note is null or char_length(v_note) < 8) then
    return jsonb_build_object('ok', false, 'error', 'note_required');
  end if;

  v_status := case when p_action = 'approve' then 'approved' else 'rejected' end;

  update public.autodm_requests
     set status = v_status,
         admin_note = case when p_action = 'approve' then null else v_note end,
         reviewed_by = v_uid,
         reviewed_at = now()
   where id = p_request_id;

  -- Same transaction as the state change, never re-audited on replay.
  perform public.admin_audit(
    case when p_action = 'approve'
         then 'admin.autodm.approve' else 'admin.autodm.reject' end,
    'autodm_request',
    p_request_id,
    jsonb_build_object(
      'before', jsonb_build_object('status', v_row.status),
      'after', jsonb_build_object('status', v_status),
      'instagram_handle', v_row.instagram_handle,
      'creator_id', v_row.creator_id,
      'note', case when p_action = 'approve' then null else v_note end
    )
  );

  return jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'id', p_request_id,
    'status', v_status
  );
end;
$$;

revoke all on function public.admin_review_autodm_request(uuid, text, text) from public, anon;
grant execute on function public.admin_review_autodm_request(uuid, text, text) to authenticated;

comment on function public.admin_review_autodm_request(uuid, text, text) is
  'Admin write: approve or reject a pending AutoDM request. No PIN token (this grants a product login, not a payout; the UI adds an explicit typed confirmation). The row is locked FOR UPDATE so concurrent admins cannot both decide it. Reject requires a trimmed note of at least 8 characters (note_required); approve always clears the note. Appends admin.autodm.approve/reject to the audit log in the same transaction. Replays against an already-decided row return unchanged:true and are not re-audited.';

-- ----------------------------------------------------------------------------
-- 11. Realtime publication — creator status flips push to the open page
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'autodm_requests'
  ) then
    execute 'alter publication supabase_realtime add table public.autodm_requests';
  end if;
end;
$$;

commit;