-- ============================================================================
-- PayPage — Admin Phase 10: Financial operations (Transactions, Balances,
-- Adjustments)
--
-- The financial desk (architecture §18.6 / adminphase §13): platform-wide
-- immutable-ledger visibility plus the ONE audited, PIN-gated manual balance
-- adjustment write. Every balance on this surface is derived from
-- ledger_entries (the append-only financial truth) — nothing is stored
-- denormalized.
--
-- Reads (READ-class):
--   admin_transactions(...)       — searchable/filterable ledger feed
--                                   (type / date / creator / reference /
--                                   creator identity search) with the
--                                   authoritative balance_after per entry,
--                                   creator identity, item-title fallback and
--                                   the manual withdrawal UTR
--   admin_transactions_totals(...)— derived platform totals for the same
--                                   filter set (net / credits / debits / count)
--   admin_balances(...)           — per-creator balance sheet: ledger-derived
--                                   current balance (== creator_balance_summary
--                                   .available), in-flight withdrawal debits
--                                   (pending + approved holds), last activity
--                                   and a per-creator ledger invariant flag
--   admin_balances_totals()       — platform roll-up (balances held, withdrawals
--                                   reserved, creators with activity, creators
--                                   carrying an invariant violation)
--
-- Write (FIN-class: is_admin + PIN + audit):
--   admin_add_adjustment          — signed manual ledger `adjustment` entry
--                                   (amount > 0 credit / amount < 0 debit) for
--                                   a chosen creator. Serializes per creator
--                                   with the engine's advisory lock so the
--                                   balance chain never interleaves; requires a
--                                   reason >= 10 chars (recorded on the audit
--                                   row alongside balance before/after).
--
-- Decisions recorded here:
--  * admin__transactions_base is the single source of truth for the ledger
--    filter predicate: the list RPC wraps it with count(*) over () + ordering,
--    the totals RPC sums the identical filtered set (no drift possible between
--    "feed" and "totals").
--  * Balance truth is sum(ledger.amount) exactly as the engine computes it
--    (creator_balance_summary available); current_balance is that sum rounded
--    to 2dp. No new balance table — the ledger remains append-only and derived
--    reads are never cached.
--  * Serialization mirrors every engine write:
--    pg_advisory_xact_lock(hashtextextended(creator_id::text, 0)) then
--    balance_before = sum(ledger), balance_after = round(before + amount, 2),
--    append a row. Concurrent adjustments queue per creator, so balances can
--    never interleave.
--  * pending_debits is the in-flight withdrawal reservation (status pending or
--    approved — already debited on the ledger but not yet paid out); it is
--    display-only and never added to current_balance (the reservation is
--    already netted out of the ledger sum).
--  * The adjustment's reference is NULL (manual correction, nothing external
--    to point at); refund-driven adjustments keep pointing at their
--    order/booking as before — this RPC only ever appends type='adjustment'
--    rows with a null reference.
--  * Amount is signed per the spec (positive credit / negative debit), zero
--    rejected, already 2dp (round() applied), and bounded to a sane range
--    (<= 999,999,999.99) so a fat-finger cannot wipe a balance.
--  * No buyer PII: the ledger feed exposes creator identity (admin-facing,
--    same as admin_payments / admin_withdrawals precedent) but never buyer
--    name/email.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Shared filtered-ledger helper (admin__ prefix = internal, not a public
--    RPC surface; single filter predicate for list + totals)
-- ----------------------------------------------------------------------------
create or replace function public.admin__transactions_base(
  p_type text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator uuid default null,
  p_search text default null
)
returns table (
  id uuid,
  type text,
  amount numeric(12,2),
  reference_type text,
  reference_id uuid,
  balance_before numeric(12,2),
  balance_after numeric(12,2),
  created_at timestamptz,
  creator_id uuid,
  creator_username text,
  creator_name text,
  item_title text,
  manual_reference text
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_type is not null and p_type not in ('all', 'sale', 'withdrawal', 'withdrawal_reversal', 'adjustment') then
    raise exception 'Invalid type filter.' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  return query
  select
    l.id,
    l.type,
    l.amount,
    l.reference_type,
    l.reference_id,
    l.balance_before,
    l.balance_after,
    l.created_at,
    l.creator_id,
    cp.username as creator_username,
    cp.name as creator_name,
    coalesce(pr.title, se.title) as item_title,
    w.reference_id as manual_reference
  from public.ledger_entries l
  join public.profiles cp on cp.id = l.creator_id
  left join public.orders o
    on l.reference_type = 'order' and o.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.bookings b
    on l.reference_type = 'booking' and b.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.products pr on pr.id = o.product_id
  left join public.sessions se on se.id = b.session_id
  left join public.withdrawals w
    on l.reference_type = 'withdrawal' and w.id = l.reference_id
  where (p_creator is null or l.creator_id = p_creator)
    and (p_type = 'all' or p_type is null or l.type = p_type)
    and (p_from is null or l.created_at >= p_from)
    and (p_to is null or l.created_at <= p_to)
    and (
      v_search = ''
      or l.id::text ilike '%' || v_search || '%'
      or l.reference_id::text ilike '%' || v_search || '%'
      or cp.username ilike '%' || v_search || '%'
      or cp.name ilike '%' || v_search || '%'
      or cp.email ilike '%' || v_search || '%'
      or w.reference_id ilike '%' || v_search || '%'
    );
end;
$$;

revoke all on function public.admin__transactions_base(text, timestamptz, timestamptz, uuid, text) from public, anon;
grant execute on function public.admin__transactions_base(text, timestamptz, timestamptz, uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. READ RPC: ledger feed (type / date / creator / search / page)
-- ----------------------------------------------------------------------------
create or replace function public.admin_transactions(
  p_type text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator uuid default null,
  p_search text default null,
  p_page integer default 0,
  p_limit integer default 20
)
returns table (
  id uuid,
  type text,
  amount numeric(12,2),
  reference_type text,
  reference_id uuid,
  balance_before numeric(12,2),
  balance_after numeric(12,2),
  created_at timestamptz,
  creator_id uuid,
  creator_username text,
  creator_name text,
  item_title text,
  manual_reference text,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_page integer := greatest(coalesce(p_page, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select
    scope.id,
    scope.type,
    scope.amount,
    scope.reference_type,
    scope.reference_id,
    scope.balance_before,
    scope.balance_after,
    scope.created_at,
    scope.creator_id,
    scope.creator_username,
    scope.creator_name,
    scope.item_title,
    scope.manual_reference,
    count(*) over () as total_count
  from public.admin__transactions_base(p_type, p_from, p_to, p_creator, p_search) scope
  order by scope.created_at desc, scope.id desc
  limit v_limit offset v_limit * v_page;
end;
$$;

revoke all on function public.admin_transactions(text, timestamptz, timestamptz, uuid, text, integer, integer) from public, anon;
grant execute on function public.admin_transactions(text, timestamptz, timestamptz, uuid, text, integer, integer) to authenticated;

comment on function public.admin_transactions(text, timestamptz, timestamptz, uuid, text, integer, integer) is
  'Admin-only immutable ledger feed (architecture §18.6). p_type in (all|sale|withdrawal|withdrawal_reversal|adjustment); p_from/p_to bound created_at; p_creator matches a creator uuid exactly; p_search matches entry id, reference id, creator username/name/email or the manual withdrawal UTR (withdrawals.reference_id). Returns the authoritative balance_after per entry plus creator identity, item-title fallback for order/booking references (null for non-item entries) and manual_reference for withdrawal rows. Newest first, total_count envelope.';

-- ----------------------------------------------------------------------------
-- 3. READ RPC: derived platform totals for the SAME filter set
-- ----------------------------------------------------------------------------
create or replace function public.admin_transactions_totals(
  p_type text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator uuid default null,
  p_search text default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_net numeric(12,2);
  v_credits numeric(12,2);
  v_debits numeric(12,2);
  v_count bigint;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select
    round(coalesce(sum(x.amount), 0), 2),
    round(coalesce(sum(x.amount) filter (where x.amount > 0), 0), 2),
    round(coalesce(sum(x.amount) filter (where x.amount < 0), 0), 2),
    count(x.id)
  into v_net, v_credits, v_debits, v_count
  from public.admin__transactions_base(p_type, p_from, p_to, p_creator, p_search) x;

  return jsonb_build_object(
    'net', coalesce(v_net, 0),
    'credits', coalesce(v_credits, 0),
    'debits', coalesce(v_debits, 0),
    'count', coalesce(v_count, 0)
  );
end;
$$;

revoke all on function public.admin_transactions_totals(text, timestamptz, timestamptz, uuid, text) from public, anon;
grant execute on function public.admin_transactions_totals(text, timestamptz, timestamptz, uuid, text) to authenticated;

comment on function public.admin_transactions_totals(text, timestamptz, timestamptz, uuid, text) is
  'Admin-only derived platform totals over the exact admin_transactions filter set (same admin__transactions_base predicate — no drift): net = sum of all signed amounts, credits = sum of positives, debits = sum of negatives, count = matched entries. Derived label on the Transactions page.';

-- ----------------------------------------------------------------------------
-- 4. READ RPC: per-creator balance sheet (search / sort / page)
-- ----------------------------------------------------------------------------
create or replace function public.admin_balances(
  p_search text default null,
  p_sort text default 'balance',
  p_page integer default 0,
  p_limit integer default 20
)
returns table (
  creator_id uuid,
  creator_username text,
  creator_name text,
  creator_email text,
  current_balance numeric(12,2),
  pending_debits numeric(12,2),
  last_activity timestamptz,
  invariant_ok boolean,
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
  v_page integer := greatest(coalesce(p_page, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_sort is null or p_sort not in ('balance', 'pending', 'name') then
    raise exception 'Invalid sort.' using errcode = '22023';
  end if;

  return query
  select
    p.id,
    p.username,
    p.name,
    p.email,
    coalesce(lg.bal, 0)::numeric(12,2) as current_balance,
    coalesce(wg.pending, 0)::numeric(12,2) as pending_debits,
    lg.last_at as last_activity,
    coalesce(lg.inv, true) as invariant_ok,
    count(*) over () as total_count
  from public.profiles p
  left join (
    select
      l.creator_id,
      round(sum(l.amount), 2) as bal,
      max(l.created_at) as last_at,
      bool_and(l.balance_after = round(l.balance_before + l.amount, 2)) as inv
    from public.ledger_entries l
    group by l.creator_id
  ) lg on lg.creator_id = p.id
  left join (
    select w.creator_id, round(sum(w.amount), 2) as pending
    from public.withdrawals w
    where w.status in ('pending', 'approved')
    group by w.creator_id
  ) wg on wg.creator_id = p.id
  where (lg.creator_id is not null or wg.creator_id is not null)
    and (
      v_search = ''
      or p.username ilike '%' || v_search || '%'
      or p.name ilike '%' || v_search || '%'
      or p.email ilike '%' || v_search || '%'
      or p.id::text ilike '%' || v_search || '%'
    )
  order by
    case when p_sort = 'balance' then coalesce(lg.bal, 0) end desc nulls last,
    case when p_sort = 'pending' then coalesce(wg.pending, 0) end desc nulls last,
    case when p_sort = 'name' then lower(coalesce(p.name, '')) end asc nulls last,
    lower(coalesce(p.username, '')) asc,
    p.id asc
  limit v_limit offset v_limit * v_page;
end;
$$;

revoke all on function public.admin_balances(text, text, integer, integer) from public, anon;
grant execute on function public.admin_balances(text, text, integer, integer) to authenticated;

comment on function public.admin_balances(text, text, integer, integer) is
  'Admin-only creator balance sheet (architecture §18.6). Lists every creator with ledger activity or an in-flight (pending/approved) withdrawal hold. current_balance = sum(ledger.amount) rounded to 2dp (exactly creator_balance_summary available — the ledger is already NET of reservations); pending_debits = sum of in-flight withdrawal amounts (display-only holds, never added to current_balance); last_activity = newest ledger entry; invariant_ok = every entry satisfies balance_after = round(balance_before + amount, 2). p_sort in (balance|pending|name); p_search matches username/name/email/id. total_count envelope.';

-- ----------------------------------------------------------------------------
-- 5. READ RPC: platform balance roll-up (drives the derived total + banner)
-- ----------------------------------------------------------------------------
create or replace function public.admin_balances_totals()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_total numeric(12,2);
  v_pending numeric(12,2);
  v_creators bigint;
  v_violations bigint;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select round(coalesce(sum(l.amount), 0), 2) into v_total
    from public.ledger_entries l;

  select round(coalesce(sum(w.amount), 0), 2) into v_pending
    from public.withdrawals w
    where w.status in ('pending', 'approved');

  select count(distinct l.creator_id) into v_creators
    from public.ledger_entries l;

  select count(*) into v_violations
  from (
    select l.creator_id
    from public.ledger_entries l
    group by l.creator_id
    having bool_or(l.balance_after <> round(l.balance_before + l.amount, 2))
  ) bad;

  return jsonb_build_object(
    'total_balance', coalesce(v_total, 0),
    'total_pending_debits', coalesce(v_pending, 0),
    'creators_with_activity', coalesce(v_creators, 0),
    'invariant_violations', coalesce(v_violations, 0)
  );
end;
$$;

revoke all on function public.admin_balances_totals() from public, anon;
grant execute on function public.admin_balances_totals() to authenticated;

comment on function public.admin_balances_totals() is
  'Admin-only platform balance roll-up (derived): total_balance = sum of every ledger entry (= sum of creator current_balance), total_pending_debits = in-flight withdrawal holds (pending + approved), creators_with_activity = distinct creators with ledger rows, invariant_violations = creators carrying at least one entry where balance_after <> round(balance_before + amount, 2). Drives the Balances page total label and invariant banner.';

-- ----------------------------------------------------------------------------
-- 6. FIN WRITE: signed manual adjustment (is_admin + PIN + audit)
-- ----------------------------------------------------------------------------
create or replace function public.admin_add_adjustment(
  p_creator_id uuid,
  p_amount numeric,
  p_reason text default null,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_amount numeric(12,2) := round(coalesce(p_amount, 0), 2);
  v_balance_before numeric(12,2);
  v_balance_after numeric(12,2);
  v_ledger_id uuid;
  v_username text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if v_reason is null then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;

  if char_length(v_reason) < 10 then
    return jsonb_build_object('ok', false, 'error', 'reason_too_short');
  end if;

  if v_amount = 0 then
    return jsonb_build_object('ok', false, 'error', 'amount_zero');
  end if;

  if abs(v_amount) > 999999999.99 then
    return jsonb_build_object('ok', false, 'error', 'amount_out_of_range');
  end if;

  select p.username into v_username
  from public.profiles p
  where p.id = p_creator_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'creator_not_found');
  end if;

  -- Serialize per creator exactly like every engine ledger write so
  -- concurrent adjustments cannot interleave the balance chain.
  perform pg_advisory_xact_lock(hashtextextended(p_creator_id::text, 0));

  select round(coalesce(sum(l.amount), 0), 2) into v_balance_before
  from public.ledger_entries l
  where l.creator_id = p_creator_id;

  v_balance_before := coalesce(v_balance_before, 0);
  v_balance_after := round(v_balance_before + v_amount, 2);

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values
    (p_creator_id, 'adjustment', v_amount, null, null, v_balance_before, v_balance_after)
  returning id into v_ledger_id;

  perform public.admin_audit(
    'admin.adjustment.add', 'creator', p_creator_id,
    jsonb_build_object(
      'amount', v_amount,
      'reason', v_reason,
      'before', jsonb_build_object(
        'balance', v_balance_before,
        'username', v_username
      ),
      'after', jsonb_build_object(
        'balance', v_balance_after,
        'username', v_username,
        'ledger_entry_id', v_ledger_id
      )
    )
  );

  return jsonb_build_object(
    'ok', true,
    'creator_id', p_creator_id,
    'amount', v_amount,
    'balance_before', v_balance_before,
    'balance_after', v_balance_after,
    'ledger_entry_id', v_ledger_id
  );
end;
$$;

revoke all on function public.admin_add_adjustment(uuid, numeric, text, text) from public, anon;
grant execute on function public.admin_add_adjustment(uuid, numeric, text, text) to authenticated;

comment on function public.admin_add_adjustment(uuid, numeric, text, text) is
  'Admin FIN write — the single manual balance-correction path. Appends a signed `adjustment` row to the immutable ledger (amount > 0 = credit, amount < 0 = debit, zero rejected, rounded to 2dp, bounded <= 999999999.99, reason >= 10 chars required). Serializes per creator with pg_advisory_xact_lock so balance_before/after never interleave, computes balance_before = sum(ledger) and balance_after = round(before + amount, 2) exactly like the payment engine, then audits the reason and both balances via admin_audit. Requires a valid PIN token.';

commit;
