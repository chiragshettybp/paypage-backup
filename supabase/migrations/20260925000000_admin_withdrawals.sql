-- ============================================================================
-- PayPage — Admin Phase 11: Withdrawals module completion
--
-- Turns the live queue into the full adjudication workspace (architecture
-- §18.8) without touching the proven lifecycle engines:
--
--   review_withdrawal    (approve / reject + withdrawal_reversal)  — UNCHANGED
--   complete_withdrawal  (Manual reference mandatory, idempotent)  — UNCHANGED
--
-- This migration:
--   1. Extends `admin_withdrawals` with `p_search` (creator name/username/
--      email, Manual reference, withdrawal id), `p_from`/`p_to` (created_at
--      bounds) and `p_creator` (exact creator uuid). Dropped + recreated with
--      defaulted params so zero-arg / first-three-arg calls keep working.
--   2. Adds `admin_withdrawal(p_id)` — one withdrawal's full context: the row
--      (incl. bank snapshot), creator summary with current available balance
--      and in-flight holds, the append-only ledger entries for this withdrawal
--      (reservation debit + reversal if any) with their exact balance
--      before/after, a derived ledger summary (debit / reversal / net) and the
--      admin audit trail for the entity. Returns NULL when the withdrawal no
--      longer exists (the detail page renders its EmptyState from that).
--   3. Adds PIN-gated thin wrappers — `admin_review_withdrawal`,
--      `admin_complete_withdrawal` — that validate the token, call the
--      existing engines and write the `admin_audit_log` row in the SAME
--      transaction as the money change (never after it). No-op (unchanged)
--      replays are reported and NOT re-audited.
--   4. Enforces the Phase 11 validation rule for the admin surface: complete
--      requires a Manual reference of 8–64 chars (the underlying engine allows
--      4+; the wrapper is the only completion path for the UI, so the rule
--      lives here). Already-completed rows replay through unchanged.
--
-- Decisions:
--  * Wrapper (not caller-side) audit per phase §14 "Security": the audit row
--    is written in the same transaction as the ledger/state change, so they
--    can never diverge.
--  * `admin_withdrawal` returns NULL, not an exception, on a missing row — the
--    detail spec asks for EmptyState ("deleted/absent") rather than an error.
--    The write wrappers still surface `withdrawal_not_found` for mutations.
--  * Screaming-money always travels via `round(x, 2)`; balanaces are read and
--    never recomputed client-side.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. READ RPC: admin_withdrawals — searchable / filterable / paged queue
--    Signature extension: the first three params keep their names/defaults so
--    existing positional + named first-arg calls behave exactly as before.
-- ----------------------------------------------------------------------------
drop function if exists public.admin_withdrawals(text, integer, integer);

create or replace function public.admin_withdrawals(
  p_status text default null,
  p_limit integer default 20,
  p_offset integer default 0,
  p_search text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator uuid default null
)
returns table (
  id uuid,
  creator_id uuid,
  creator_username text,
  creator_name text,
  creator_email text,
  amount numeric,
  status text,
  reference_id text,
  failure_reason text,
  account_holder_name text,
  account_number text,
  ifsc_code text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  completed_at timestamptz,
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
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  return query
  select
    w.id,
    w.creator_id,
    p.username,
    p.name,
    p.email,
    w.amount,
    w.status,
    w.reference_id,
    w.failure_reason,
    w.account_holder_name,
    w.account_number,
    w.ifsc_code,
    w.reviewed_by,
    w.reviewed_at,
    w.created_at,
    w.updated_at,
    w.completed_at,
    count(*) over () as total_count
  from public.withdrawals w
  left join public.profiles p on p.id = w.creator_id
  where (p_status is null or p_status = 'all' or w.status = p_status)
    and (p_creator is null or w.creator_id = p_creator)
    and (p_from is null or w.created_at >= p_from)
    and (p_to is null or w.created_at <= p_to)
    and (
      v_search = ''
      or w.id::text ilike '%' || v_search || '%'
      or w.reference_id ilike '%' || v_search || '%'
      or p.username ilike '%' || v_search || '%'
      or p.name ilike '%' || v_search || '%'
      or p.email ilike '%' || v_search || '%'
    )
  order by w.created_at desc, w.id desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_withdrawals(text, integer, integer, text, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.admin_withdrawals(text, integer, integer, text, timestamptz, timestamptz, uuid) to authenticated;

comment on function public.admin_withdrawals(text, integer, integer, text, timestamptz, timestamptz, uuid) is
  'Admin-only joined withdrawal queue rows (creator identity + bank snapshot + review audit). p_status in (all|pending|approved|rejected|completed); p_search matches the withdrawal id, Manual reference or creator username/name/email; p_from/p_to bound created_at; p_creator matches an exact creator uuid. p_limit/p_offset default as before — the signature extension keeps old calls working. Newest first, total_count envelope.';

-- ----------------------------------------------------------------------------
-- 2. READ RPC: admin_withdrawal — full context for /admin/withdrawals/:id
--    Returns NULL when the withdrawal no longer exists.
-- ----------------------------------------------------------------------------
create or replace function public.admin_withdrawal(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_w public.withdrawals%rowtype;
  v_name text;
  v_username text;
  v_email text;
  v_balance numeric(12,2);
  v_pending numeric(12,2);
  v_ledger jsonb;
  v_summary jsonb;
  v_audit jsonb;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_w from public.withdrawals where id = p_id;
  if not found then
    return null;
  end if;

  select p.name, p.username, p.email
    into v_name, v_username, v_email
    from public.profiles p where p.id = v_w.creator_id;

  -- Creator's current available balance (ledger-derived) and in-flight
  -- (pending + approved) withdrawal holds — display-only, never re-derived client-side.
  select round(coalesce(sum(l.amount), 0), 2) into v_balance
    from public.ledger_entries l where l.creator_id = v_w.creator_id;

  select round(coalesce(sum(w.amount), 0), 2) into v_pending
    from public.withdrawals w
    where w.creator_id = v_w.creator_id
      and w.status in ('pending', 'approved');

  -- Append-only ledger for THIS withdrawal: the reservation debit at request
  -- time and the withdrawal_reversal credit if it was rejected.
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'type', l.type,
    'amount', round(l.amount, 2),
    'balance_before', round(l.balance_before, 2),
    'balance_after', round(l.balance_after, 2),
    'created_at', l.created_at
  ) order by l.created_at asc), '[]'::jsonb) into v_ledger
  from public.ledger_entries l
  where l.reference_type = 'withdrawal' and l.reference_id = p_id;

  -- Derived ledger impact: reservation debit (negative), reversal credit
  -- (positive, when rejected) and the net of the two.
  select jsonb_build_object(
    'debit', round(coalesce(sum(l.amount) filter (where l.type = 'withdrawal'), 0), 2),
    'reversal', round(coalesce(sum(l.amount) filter (where l.type = 'withdrawal_reversal'), 0), 2),
    'net', round(coalesce(sum(l.amount), 0), 2)
  ) into v_summary
  from public.ledger_entries l
  where l.reference_type = 'withdrawal' and l.reference_id = p_id;

  -- Admin audit trail for THIS withdrawal (written by the Phase 11 wrappers,
  -- same transaction as each money change).
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'action', a.action,
    'actor_id', a.actor_id,
    'actor_username', ap.username,
    'actor_name', ap.name,
    'details', a.details,
    'created_at', a.created_at
  ) order by a.created_at asc), '[]'::jsonb) into v_audit
  from public.admin_audit_log a
  left join public.profiles ap on ap.id = a.actor_id
  where a.entity_type = 'withdrawal' and a.entity_id = p_id;

  return jsonb_build_object(
    'withdrawal', jsonb_build_object(
      'id', v_w.id,
      'creator_id', v_w.creator_id,
      'amount', round(v_w.amount, 2),
      'status', v_w.status,
      'reference_id', v_w.reference_id,
      'failure_reason', v_w.failure_reason,
      'account_holder_name', v_w.account_holder_name,
      'account_number', v_w.account_number,
      'ifsc_code', v_w.ifsc_code,
      'reviewed_by', v_w.reviewed_by,
      'reviewed_at', v_w.reviewed_at,
      'created_at', v_w.created_at,
      'updated_at', v_w.updated_at,
      'completed_at', v_w.completed_at
    ),
    'creator', jsonb_build_object(
      'id', v_w.creator_id,
      'name', v_name,
      'username', v_username,
      'email', v_email,
      'balance', v_balance,
      'pending_debits', v_pending
    ),
    'ledger_entries', v_ledger,
    'ledger_summary', v_summary,
    'audit', v_audit
  );
end;
$$;

revoke all on function public.admin_withdrawal(uuid) from public, anon;
grant execute on function public.admin_withdrawal(uuid) to authenticated;

comment on function public.admin_withdrawal(uuid) is
  'Admin-only withdrawal detail: the immutable row (incl. bank snapshot), creator summary (available balance + in-flight holds), the append-only ledger rows for this withdrawal with their exact balance before/after, a derived ledger summary (debit / reversal / net) and the admin audit trail for the entity. Returns NULL when the withdrawal no longer exists.';

-- ----------------------------------------------------------------------------
-- 3. FIN WRITE: admin_review_withdrawal — approve / reject with PIN + audit
--    Thin wrapper over the proven review_withdrawal engine: validates the
--    admin PIN token, delegates (idempotent), then writes the audit row in the
--    same transaction. Reject auto-appends withdrawal_reversal (engine).
-- ----------------------------------------------------------------------------
create or replace function public.admin_review_withdrawal(
  p_withdrawal_id uuid,
  p_action text,
  p_reason text default null,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w public.withdrawals%rowtype;
  v_result jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_w from public.withdrawals where id = p_withdrawal_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'withdrawal_not_found');
  end if;

  v_result := public.review_withdrawal(p_withdrawal_id, p_action, p_reason);

  -- Audit every REAL state change; unchanged replays are no-ops and not re-audited.
  if coalesce((v_result ->> 'ok')::boolean, false) is true
     and coalesce((v_result ->> 'unchanged')::boolean, false) is not true then
    perform public.admin_audit(
      case p_action when 'approve' then 'admin.withdrawal.approve' else 'admin.withdrawal.reject' end,
      'withdrawal',
      p_withdrawal_id,
      jsonb_build_object(
        'action', p_action,
        'amount', round(v_w.amount, 2),
        'reason', nullif(btrim(coalesce(p_reason, '')), ''),
        'before', jsonb_build_object('status', v_w.status),
        'after', jsonb_build_object('status', v_result ->> 'status')
      )
    );
  end if;

  return v_result;
end;
$$;

revoke all on function public.admin_review_withdrawal(uuid, text, text, text) from public, anon;
grant execute on function public.admin_review_withdrawal(uuid, text, text, text) to authenticated;

comment on function public.admin_review_withdrawal(uuid, text, text, text) is
  'Admin FIN write — approve/reject a pending withdrawal. Requires a valid PIN token, delegates to the proven review_withdrawal engine (reject appends withdrawal_reversal) and writes the admin_audit_log row in the same transaction. Unchanged replays are reported and not re-audited. Never rewrites the engine.';

-- ----------------------------------------------------------------------------
-- 4. FIN WRITE: admin_complete_withdrawal — mark approved as completed
--    Thin wrapper over complete_withdrawal. Manual reference must be 8–64
--    chars for a pending completion (Phase 11 validation); already-completed
--    rows replay unchanged through the engine.
-- ----------------------------------------------------------------------------
create or replace function public.admin_complete_withdrawal(
  p_withdrawal_id uuid,
  p_reference_id text,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w public.withdrawals%rowtype;
  v_reference text := btrim(coalesce(p_reference_id, ''));
  v_result jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_w from public.withdrawals where id = p_withdrawal_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'withdrawal_not_found');
  end if;

  -- Only NEW completions are subject to the 8–64 char rule; an already
  -- completed row replays unchanged through the engine regardless.
  if v_w.status is distinct from 'completed' and
     (char_length(v_reference) < 8 or char_length(v_reference) > 64) then
    return jsonb_build_object('ok', false, 'error', 'invalid_reference');
  end if;

  v_result := public.complete_withdrawal(p_withdrawal_id, v_reference);

  if coalesce((v_result ->> 'ok')::boolean, false) is true
     and coalesce((v_result ->> 'unchanged')::boolean, false) is not true then
    perform public.admin_audit(
      'admin.withdrawal.complete',
      'withdrawal',
      p_withdrawal_id,
      jsonb_build_object(
        'amount', round(v_w.amount, 2),
        'reference_id', v_reference,
        'before', jsonb_build_object('status', v_w.status),
        'after', jsonb_build_object('status', v_result ->> 'status')
      )
    );
  end if;

  return v_result;
end;
$$;

revoke all on function public.admin_complete_withdrawal(uuid, text, text) from public, anon;
grant execute on function public.admin_complete_withdrawal(uuid, text, text) to authenticated;

comment on function public.admin_complete_withdrawal(uuid, text, text) is
  'Admin FIN write — mark an approved withdrawal completed with a Manual reference (8–64 chars for new completions). Requires a valid PIN token, delegates to the proven complete_withdrawal engine (conflicting replays reported, never overwritten) and writes the admin_audit_log row in the same transaction. Unchanged replays are not re-audited. Never rewrites the engine.';

commit;