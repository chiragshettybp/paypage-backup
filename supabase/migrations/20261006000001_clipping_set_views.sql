-- =============================================================================
-- PHASE 6 - MANUAL VALID-VIEW VERIFICATION
-- =============================================================================
-- RESULT
--   One write RPC, admin_clip_set_views, that records the number an admin read
--   off the platform's own insights screen: valid_views only, replaced
--   wholesale (never incremented), always with a mandatory source note, always
--   with an audit row carrying before -> after. This phase creates no money:
--   no clip_rewards row, no ledger_entries row and no budget_committed change
--   happens anywhere in this file. It only makes Phase 7's input trustworthy.
--
--   No analytics API, no screenshot, no scraping. The admin types the figure
--   and the note records where they saw it.
--
-- DEVIATIONS FROM docs/clippingphase.md 8, each deliberate
--
--   1. p_valid_views is NUMERIC, not int (the document says int).
--      The document's own error table (8.15) lists "fractional" among the
--      values that must answer `validation_error`. With an `int` parameter a
--      fractional value never reaches the function body at all: PostgreSQL
--      rounds it during parameter binding, so 1.5 silently becomes 2 and the
--      documented refusal can never fire. A numeric parameter lets the body
--      reject `p_valid_views <> trunc(p_valid_views)` itself, after the null
--      and range checks, and only then cast to the bigint column.
--
--   2. TWO bound relaxations, because 8.6 says "No schema change" and the
--      shipped schema disagrees (migrations outrank the plan document):
--        - clips_valid_views_check was `between 1 and 2000000000`, so the
--          value 0 - which 8.11 calls "a legitimate value ... often the
--          correct outcome" - could not be stored at all. It becomes
--          `between 0 and 2000000000`. The 100,000,000 ceiling stays in the
--          RPC, where the document puts it, so the column remains the loose
--          physical bound and the RPC the business bound.
--        - clip_reviews_views_after_check was `valid_views_after > 0`, which
--          would refuse the trail row for exactly that legitimate 0. It
--          becomes `>= 0`. clip_reviews_approve_shape_check keeps its own
--          `valid_views_after > 0`, so an approve still cannot record a zero
--          view count: nothing about approval is weakened here.
--
--   3. THE TRAIL ROW IS WRITTEN (8.11 step 11 says it is not).
--      The document justifies that with "the trail's 7-value vocabulary has no
--      'set views' action". It does: clip_reviews_action_check from Phase 1 is
--        ('claim','release','set_views','approve','reject','defer','lapse')
--      - seven values, 'set_views' among them - and
--      clip_reviews_set_views_shape_check exists for no other purpose than to
--      hold this row. Both trail reads (admin_clip_get_clip and
--      clip_clip_history) already project valid_views_before, valid_views_after
--      and note. So the row is written, it satisfies the constraint it was
--      built for, and the drawer's "which admin corrected this number, from
--      what to what" history needs no new read path at all.
--      Consequence to be aware of: clip_reviews is also the creator's read of
--      their own clip, so the source note is visible to that creator, exactly
--      like a reject or defer note already is. Write it as a statement of
--      where the figure came from.
--
--   4. VALIDATION FAILURES ARE RETURNED, NOT RAISED. Only not_authorized is
--      raised (42501), which adminRpcError maps to the right sentence. A
--      raise with errcode 22023 would reach adminRpcError as
--      code='22023', and that function's date-range fallback matches on the
--      SQLSTATE before it ever looks at the message - the field error 8.15
--      asks for would render as "Please choose a valid date range". Returning
--      {ok:false, error:'validation_error', field, message} is the same shape
--      the other clipping RPCs already use for clip_not_found / invalid_status
--      and it puts the message and the offending field in the caller's hands.
--
-- ORDER OF OPERATIONS (docs/clippingphase.md 8.7)
--   is_admin -> PIN -> lock the clip -> status -> views -> note -> checklist
--   gate -> update -> trail row -> audit row -> result. One transaction: the
--   lock, the update, the trail and the audit cannot be observed apart.
--
-- MONEY
--   Nothing here reads, writes or reserves a rupee. Editing views on an
--   APPROVED clip deliberately does not recompute the reward that already
--   exists: clip_rewards snapshots valid_views at approval, so a correction
--   after approval changes display only.
-- =============================================================================

-- ----------------------------------------------------------------------------
-- 1. SCHEMA: the two bounds this phase actually needs (see deviation 2)
-- ----------------------------------------------------------------------------
-- Both are drop-then-add because CREATE CONSTRAINT ... IF NOT EXISTS does not
-- exist for CHECK constraints. Dropping first is what makes the block rerunnable,
-- and the constraint re-validates every existing row on add - which is the
-- point: a value this phase could not have written must not already be there.

alter table public.clips
  drop constraint if exists clips_valid_views_check;

alter table public.clips
  add constraint clips_valid_views_check
    check (valid_views is null or valid_views between 0 and 2000000000);

comment on constraint clips_valid_views_check on public.clips is
  'valid_views is the platform''s own figure for this clip, admin-entered and replaced wholesale. 0 is a real answer (the clip has no views); the ceiling is the physical bound, and the business bound of 100,000,000 lives in admin_clip_set_views.';

alter table public.clip_reviews
  drop constraint if exists clip_reviews_views_after_check;

alter table public.clip_reviews
  add constraint clip_reviews_views_after_check
    check (valid_views_after is null or valid_views_after >= 0);

comment on constraint clip_reviews_views_after_check on public.clip_reviews is
  'A trail row may record 0 views - admin_clip_set_views can legitimately write it. clip_reviews_approve_shape_check still requires valid_views_after > 0 for an approve row, so approval itself cannot record a zero.';

-- ----------------------------------------------------------------------------
-- 2. admin_clip_set_views - the only writer of clips.valid_views
-- ----------------------------------------------------------------------------
-- SECURITY DEFINER so the table has no authenticated UPDATE path: the row is
-- locked and written here, in one transaction, by an admin holding a live PIN
-- token. The claim on the clip is deliberately ignored - a supervisor must be
-- able to correct a figure another admin is holding - and the audit row records
-- both admins through reviewer_id.

create or replace function public.admin_clip_set_views(
  p_clip_id uuid,
  p_valid_views numeric,
  p_source_note text,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_clip  public.clips%rowtype;
  v_note  text := btrim(coalesce(p_source_note, ''));
  v_before bigint;
  v_after  bigint;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_clip
  from public.clips
  where id = p_clip_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  -- A rejected clip's history is frozen at the judgement, and a lapsed one is
  -- closed. Only pending and approved are editable; approved stays editable
  -- precisely so a typo can be corrected after the fact (the reward row is
  -- snapshotted and is never recomputed here).
  if v_clip.status not in ('pending', 'approved') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  -- Null is refused rather than treated as "clear it": a wrong number is
  -- replaced by the right one, never by nothing.
  if p_valid_views is null then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'valid_views',
      'message', 'Enter the view count shown on the platform insights screen.'
    );
  end if;

  if p_valid_views < 0 or p_valid_views > 100000000 then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'valid_views',
      'message', 'Views must be a whole number between 0 and 100,000,000.'
    );
  end if;

  -- Checked after the range so a scientific-notation paste is reported as a
  -- range problem first and a stray decimal as a precision problem.
  if p_valid_views <> trunc(p_valid_views) then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'valid_views',
      'message', 'Views must be a whole number. Enter the figure exactly as the insights screen shows it.'
    );
  end if;

  if char_length(v_note) < 3 or char_length(v_note) > 500 then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'source_note',
      'message', 'Write where you saw this number - at least 3 characters, at most 500.'
    );
  end if;

  -- The whole evidence model: a passing checklist is what makes a number
  -- "verified" rather than typed. Zero on a non-passing clip is still allowed,
  -- because "I watched it and it has no views" is a real observation.
  if v_clip.checklist_outcome is distinct from 'passed' and p_valid_views > 0 then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'checklist',
      'message', 'Complete the checklist and pass it before recording verified views.'
    );
  end if;

  v_before := v_clip.valid_views;
  v_after  := p_valid_views::bigint;

  update public.clips
  set valid_views = v_after
  where id = p_clip_id;

  -- The trail row. Phase 1 reserved action='set_views' for this and both trail
  -- reads already project the before/after pair, so the drawer's correction
  -- history comes from the same place as every other decision it shows.
  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action,
    valid_views_before, valid_views_after, note
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'set_views',
    v_before, v_after, v_note
  );

  -- Same transaction as the update, so an audit row can never be missing for a
  -- change that landed. reviewer_id is the admin who holds the claim, which is
  -- not necessarily the admin typing the number: the pair is what makes
  -- "who corrected whose figure" reconstructable.
  perform public.admin_audit(
    'admin.clip.set_views',
    'clips',
    p_clip_id,
    jsonb_build_object(
      'clip_id', p_clip_id,
      'campaign_id', v_clip.campaign_id,
      'before', v_before,
      'after', v_after,
      'source_note', v_note,
      'reviewer_id', v_clip.reviewer_id,
      'checklist_outcome', v_clip.checklist_outcome
    )
  );

  -- changed:false still carries an audit row and a trail row: re-entering the
  -- same figure deliberately is an act worth recording, and the flag exists
  -- only so the UI can skip a toast that would say something happened.
  return jsonb_build_object(
    'ok', true,
    'valid_views', v_after,
    'previous_valid_views', v_before,
    'changed', v_before is distinct from v_after
  );
end;
$$;

comment on function public.admin_clip_set_views(uuid, numeric, text, text) is
  'Admin records the valid view count a platform''s own insights screen showed for a pending or approved clip. PIN-gated, last-write-wins, replaced never incremented, mandatory source note. Writes one clip_reviews set_views trail row and one admin.clip.set_views audit row with before/after, and creates no money of any kind. Positive views require checklist_outcome = ''passed''.';

-- ----------------------------------------------------------------------------
-- 3. GRANTS
-- ----------------------------------------------------------------------------
-- Admin-only in practice: is_admin() answers 42501 before any row is touched.
-- The grant itself is to authenticated, which is how every other admin_clip_*
-- write is exposed, and anon is stripped as everywhere else.

revoke all on function public.admin_clip_set_views(uuid, numeric, text, text) from public, anon;

grant execute on function public.admin_clip_set_views(uuid, numeric, text, text) to authenticated;
