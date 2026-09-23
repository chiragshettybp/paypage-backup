-- ============================================================================
-- PayPage — Admin Phase 12 (Reconciliation module & operational health)
--
-- Contract: docs/adminphase.md §15  ·  Design: docs/adminarchitecture.md §18.7
--
-- WHAT THIS ADDS
--   * reconciliation_findings — one OPEN row per (kind, entity, entity_id).
--     Resolved rows stay behind as immutable history; a re-occurrence creates a
--     fresh open row (partial unique index enforces the "one open" rule).
--   * reconciliation_sweeps — a small log of every sweep run (last-run meta).
--   * admin_run_reconciliation(p_since) — OP-class. Runs ALL EIGHT checks from
--     arch §18.7 in one transaction-safe sweep, upserts open findings (deduped
--     by kind + entity) and returns a summary + the rows touched this run.
--   * admin_reconciliation_findings(status, kind, page, limit) — the read path:
--     row + human entity label + total_count envelope + a summary jsonb on the
--     first page (open-by-kind/-severity, last-run meta and the operational
--     health pane numbers used by the Reconciliation screen).
--   * admin_resolve_finding(id, resolution, pin_token) — FIN write. Resolving
--     ALWAYS requires a ≥10-char reason + a valid admin PIN token. Auto-restore
--     is intrinsic to ELIGIBLE kinds only and every state change flows through
--     the existing guarded engines:
--         capture_coverage  -> admin_refund_payment   (payment refund)
--         orphan_payments   -> admin_fail_payment     (stuck payment failed)
--         fee_snapshot      -> recompute snapshots + admin_add_adjustment for
--                              the exact ledger delta (0 delta -> no entry)
--     Everything else resolves as a MANUAL NOTE (no state change) — the operator
--     fixes the root cause through the relevant module first.
--   * admin_platform_stats.open_reconciliation_findings is wired to the LIVE
--     count of open findings (was a hardcoded Phase 3 placeholder of 0).
--
-- Security: sweep is OP (no PIN), resolution is FIN (reason + PIN + audit, same
-- transaction). All three RPCs are SECURITY DEFINER + is_admin() gated, granted
-- to authenticated only. Table writes happen ONLY through the RPCs.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. reconciliation_sweeps — every sweep run, for "last run" meta
-- ----------------------------------------------------------------------------
create table if not exists public.reconciliation_sweeps (
  id             uuid primary key default gen_random_uuid(),
  ran_at         timestamptz not null default now(),
  triggered_by   uuid references public.profiles (id),
  duration_ms    integer not null default 0,
  findings_found integer not null default 0
);

drop policy if exists "reconciliation_sweeps_admin_select" on public.reconciliation_sweeps;
drop policy if exists "reconciliation_sweeps_admin_insert" on public.reconciliation_sweeps;
alter table public.reconciliation_sweeps enable row level security;
create policy "reconciliation_sweeps_admin_select"
  on public.reconciliation_sweeps for select to authenticated using (public.is_admin());
create policy "reconciliation_sweeps_admin_insert"
  on public.reconciliation_sweeps for insert to authenticated with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 2. reconciliation_findings — one open finding per kind+entity
-- ----------------------------------------------------------------------------
create table if not exists public.reconciliation_findings (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in (
                'ledger_invariant',    -- §18.7 #1  per-creator balance linkage
                'capture_coverage',    -- §18.7 #2  captured payment lacks a sale credit
                'order_symmetry',      -- §18.7 #3  order/booking <-> payment symmetry
                'withdrawal_debits',   -- §18.7 #4  missing debits / reversals / aged approvals
                'fee_snapshot',        -- §18.7 #5  gross - commission - fee <> creator_net
                'dangling_identifier', -- §18.7 #6  references that point at nothing
                'revenue_crosscheck',  -- §18.7 #7  orders-derived vs gateway/ledger take
                'orphan_payments'      -- §18.7 #8  stuck created/pending/authorized
              )),
  severity    text not null check (severity in ('critical', 'high', 'medium', 'low')),
  entity_type text not null check (entity_type in (
                'creator', 'product', 'session', 'order', 'booking',
                'payment', 'withdrawal', 'platform'
              )),
  entity_id   uuid not null,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id),
  resolution  text
);

comment on table public.reconciliation_findings is
  'Admin reconciliation findings. Exactly ONE open row exists per (kind, entity_type, entity_id); resolved rows are immutable history and a re-occurrence inserts a fresh open row.';

-- The dedupe rule: one open finding per kind + entity.
create unique index if not exists reconciliation_findings_open_key_idx
  on public.reconciliation_findings (kind, entity_type, entity_id)
  where resolved_at is null;

create index if not exists reconciliation_findings_created_at_idx
  on public.reconciliation_findings (created_at desc);
create index if not exists reconciliation_findings_kind_idx
  on public.reconciliation_findings (kind);
create index if not exists reconciliation_findings_severity_idx
  on public.reconciliation_findings (severity);
create index if not exists reconciliation_findings_resolved_at_idx
  on public.reconciliation_findings (resolved_at);

drop policy if exists "reconciliation_findings_admin_select" on public.reconciliation_findings;
alter table public.reconciliation_findings enable row level security;
-- Admin-only read. Writes (insert/update/resolve) happen ONLY through the
-- SECURITY DEFINER RPCs below, so no client write policies exist.
create policy "reconciliation_findings_admin_select"
  on public.reconciliation_findings for select to authenticated using (public.is_admin());

grant select on public.reconciliation_findings to authenticated;
grant select on public.reconciliation_sweeps to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Internal upsert helper (owner-only; partial-index-aware)
--    Returns the id of the open finding for (kind, entity) — either the
--    existing open row (refreshed severity/details, original first-seen time)
--    or the freshly inserted one.
-- ----------------------------------------------------------------------------
create or replace function public.admin__reconcile_upsert(
  p_kind text,
  p_severity text,
  p_entity_type text,
  p_entity_id uuid,
  p_details jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.reconciliation_findings (kind, severity, entity_type, entity_id, details)
  values (p_kind, p_severity, p_entity_type, p_entity_id, p_details)
  on conflict (kind, entity_type, entity_id) where resolved_at is null
  do update set severity = excluded.severity, details = excluded.details
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.admin__reconcile_upsert(text, text, text, uuid, jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. admin_run_reconciliation(p_since default null) — OP sweep
--    Executes the FULL 8-check catalogue (arch §18.7) with a single sweep,
--    over all rows intersecting the [p_since, now] window (max 90 days).
-- ============================================================================
create or replace function public.admin_run_reconciliation(
  p_since timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from       timestamptz := coalesce(p_since, now() - interval '90 days');
  v_start      timestamptz := clock_timestamp();
  v_sweep_id   uuid;
  v_found      bigint := 0;
  v_open_after bigint;
  v_resolved_after bigint;
  v_touched    uuid[] := '{}'::uuid[];
  v_row        record;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_since is not null and p_since < now() - interval '90 days' then
    raise exception 'p_since out of range: maximum 90 days' using errcode = '22023';
  end if;

  -- ── §18.7 #1  Ledger invariant ---------------------------------------- --
  for v_row in
    select le.creator_id
    from public.ledger_entries le
    where le.created_at >= v_from
      and le.balance_after <> round(le.balance_before + le.amount, 2)
    group by le.creator_id
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'ledger_invariant', 'critical', 'creator', v_row.creator_id,
      jsonb_build_object('creator_id', v_row.creator_id, 'from_since', v_from,
        'note', 'balance_after <> balance_before + amount within window'));
  end loop;

  -- ── §18.7 #2  Capture coverage (missing sale credit) ------------------- --
  for v_row in
    select p.id, p.reference_type, p.reference_id, p.seller_creator_id, p.verified_at
    from public.payments p
    where p.status = 'captured'
      and coalesce(p.updated_at, p.created_at) >= v_from
      and not exists (
        select 1 from public.ledger_entries le
        where le.type = 'sale'
          and le.reference_type = p.reference_type
          and le.reference_id = p.reference_id
      )
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'capture_coverage', 'high', 'payment', v_row.id,
      jsonb_build_object('payment_id', v_row.id, 'reference_type', v_row.reference_type,
        'reference_id', v_row.reference_id, 'seller_creator_id', v_row.seller_creator_id,
        'captured_at', v_row.verified_at,
        'note', 'captured payment has no matching sale ledger credit'));
  end loop;

  -- ── §18.7 #3  Order / booking <-> payment symmetry --------------------- --
  for v_row in
    select o.id
    from public.orders o
    where (o.created_at >= v_from or o.updated_at >= v_from)
      and (
        (o.status = 'paid' and not exists (
           select 1 from public.payments p
           where p.reference_type = 'order' and p.reference_id = o.id and p.status = 'captured'))
        or (o.status = 'refunded' and not exists (
           select 1 from public.payments p
           where p.reference_type = 'order' and p.reference_id = o.id and p.status = 'refunded'))
        or (o.status = 'failed' and exists (
           select 1 from public.ledger_entries le
           where le.type = 'sale' and le.reference_type = 'order' and le.reference_id = o.id))
      )
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'order_symmetry', 'high', 'order', v_row.id,
      jsonb_build_object('order_id', v_row.id, 'note', 'order/ledger/payment symmetry broken'));
  end loop;

  for v_row in
    select b.id
    from public.bookings b
    where (b.created_at >= v_from or b.updated_at >= v_from)
      and (
        (b.status = 'confirmed' and not exists (
           select 1 from public.payments p
           where p.reference_type = 'booking' and p.reference_id = b.id and p.status = 'captured'))
        or (b.status = 'cancelled' and not exists (
           select 1 from public.payments p
           where p.reference_type = 'booking' and p.reference_id = b.id and p.status = 'refunded'))
        or (b.status = 'failed' and exists (
           select 1 from public.ledger_entries le
           where le.type = 'sale' and le.reference_type = 'booking' and le.reference_id = b.id))
      )
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'order_symmetry', 'high', 'booking', v_row.id,
      jsonb_build_object('booking_id', v_row.id, 'note', 'booking/ledger/payment symmetry broken'));
  end loop;

  -- ── §18.7 #4  Withdrawal debits, reversals, references, aged approvals -- --
  for v_row in
    select w.id, w.creator_id, w.status, w.amount, w.created_at, w.updated_at,
           (w.status = 'approved' and w.updated_at < now() - interval '7 days') as is_aged
    from public.withdrawals w
    where (w.created_at >= v_from or w.updated_at >= v_from)
      and (
        (w.status in ('pending', 'approved') and not exists (
           select 1 from public.ledger_entries le
           where le.type = 'withdrawal' and le.reference_id = w.id))
        or (w.status = 'rejected' and not exists (
           select 1 from public.ledger_entries le
           where le.type = 'withdrawal_reversal' and le.reference_id = w.id))
        or (w.status = 'completed' and (w.reference_id is null or btrim(w.reference_id) = ''))
        or (w.status = 'approved' and w.updated_at < now() - interval '7 days')
      )
  loop
    if v_row.is_aged then
      v_touched := v_touched || public.admin__reconcile_upsert(
        'withdrawal_debits', 'medium', 'withdrawal', v_row.id,
        jsonb_build_object('withdrawal_id', v_row.id, 'creator_id', v_row.creator_id,
          'status', v_row.status, 'amount', v_row.amount,
          'aged_days', floor(extract(epoch from (now() - v_row.updated_at)) / 86400.0)::int,
          'aged', true, 'note', 'approved withdrawal never completed (age threshold exceeded)'));
    else
      v_touched := v_touched || public.admin__reconcile_upsert(
        'withdrawal_debits', 'high', 'withdrawal', v_row.id,
        jsonb_build_object('withdrawal_id', v_row.id, 'creator_id', v_row.creator_id,
          'status', v_row.status, 'amount', v_row.amount,
          'note', 'withdrawal ledger debit / reversal / reference mismatch'));
    end if;
  end loop;

  -- ── §18.7 #5  Fee snapshot sanity ------------------------------------- --
  -- A booking/order snapshot is broken when the FIVE fields are missing on a
  -- confirmed/completed record, or when the stored amounts contradict the
  -- gross-net identity. CANCELLED bookings (refund flow) legitimately carry
  -- NO snapshot — a NULL fee block there is expected and must NOT re-fire
  -- forever; only a present-but-broken arithmetic is flagged for them.
  for v_row in
    select b.id
    from public.bookings b
    where b.status in ('confirmed', 'completed', 'cancelled')
      and (b.created_at >= v_from or b.updated_at >= v_from)
      and (
        (b.status in ('confirmed', 'completed')
          and (b.commission_rate is null or b.commission_amount is null
            or b.transaction_fee_rate is null or b.transaction_fee_amount is null
            or b.creator_net_amount is null))
        or (b.commission_amount is not null and b.transaction_fee_amount is not null
          and b.creator_net_amount is not null
          and round(b.gross_amount - b.commission_amount - b.transaction_fee_amount, 2)
             <> round(b.creator_net_amount, 2))
      )
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'fee_snapshot', 'medium', 'booking', v_row.id,
      jsonb_build_object('booking_id', v_row.id, 'note', 'fee snapshot arithmetic broken or missing'));
  end loop;

  for v_row in
    select o.id
    from public.orders o
    where o.status in ('paid', 'refunded')
      and (o.created_at >= v_from or o.updated_at >= v_from)
      and (
        o.commission_rate is null or o.commission_amount is null
        or o.transaction_fee_rate is null or o.transaction_fee_amount is null
        or o.creator_net_amount is null
        or round(o.gross_amount - o.commission_amount - o.transaction_fee_amount, 2)
           <> round(o.creator_net_amount, 2)
      )
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'fee_snapshot', 'medium', 'order', v_row.id,
      jsonb_build_object('order_id', v_row.id, 'note', 'fee snapshot arithmetic broken or missing'));
  end loop;

  -- ── §18.7 #6  Dangling identifiers ------------------------------------ --
  for v_row in
    select 'payment' as ref_kind, p.id
    from public.payments p
    where (p.created_at >= v_from or p.updated_at >= v_from)
      and not exists (
        select 1 from public.orders o where p.reference_type = 'order' and o.id = p.reference_id)
      and not exists (
        select 1 from public.bookings b where p.reference_type = 'booking' and b.id = p.reference_id)
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'dangling_identifier', 'medium', 'payment', v_row.id,
      jsonb_build_object('payment_id', v_row.id, 'note', 'payment references a missing order/booking'));
  end loop;

  for v_row in
    select 'ledger' as ref_kind, le.id
    from public.ledger_entries le
    where le.reference_type in ('order', 'booking')
      and not exists (
        select 1 from public.orders o where le.reference_type = 'order' and o.id = le.reference_id)
      and not exists (
        select 1 from public.bookings b where le.reference_type = 'booking' and b.id = le.reference_id)
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'dangling_identifier', 'medium', 'ledger', v_row.id,
      jsonb_build_object('ledger_entry_id', v_row.id, 'note', 'ledger entry references a missing order/booking'));
  end loop;

  for v_row in
    select o.id
    from public.orders o
    where o.status in ('paid', 'refunded') and o.product_id is null
      and (o.created_at >= v_from or o.updated_at >= v_from)
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'dangling_identifier', 'low', 'order', v_row.id,
      jsonb_build_object('order_id', v_row.id, 'note', 'paid order lost its product (deleted title)'));
  end loop;

  for v_row in
    select b.id
    from public.bookings b
    where b.status in ('confirmed', 'completed') and b.session_id is null
      and (b.created_at >= v_from or b.updated_at >= v_from)
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'dangling_identifier', 'low', 'booking', v_row.id,
      jsonb_build_object('booking_id', v_row.id, 'note', 'confirmed booking lost its session (deleted title)'));
  end loop;

  -- ── §18.7 #7  Platform revenue cross-check ----------------------------- --
  -- Compares, over rows that ALREADY pass fee-snapshot arithmetic (so the
  -- two checks never double-fire on the same defect):
  --   snapshot gross  vs  gateway capture amount, and
  --   snapshot creator net  vs  the ledger credits for those exact references.
  with fee_ok as (
    select o.id as ref_id, 'order' as ref_type, o.gross_amount,
           o.creator_net_amount as net, p.amount as payment_amount
    from public.orders o
    join public.payments p
      on p.reference_type = 'order' and p.reference_id = o.id and p.status = 'captured'
    where o.status = 'paid'
      and (o.created_at >= v_from or o.updated_at >= v_from)
      and o.commission_amount is not null and o.transaction_fee_amount is not null
      and round(o.gross_amount - o.commission_amount - o.transaction_fee_amount, 2)
          = round(o.creator_net_amount, 2)
    union all
    select b.id, 'booking', b.gross_amount, b.creator_net_amount, p.amount
    from public.bookings b
    join public.payments p
      on p.reference_type = 'booking' and p.reference_id = b.id and p.status = 'captured'
    where b.status in ('confirmed', 'completed')
      and (b.created_at >= v_from or b.updated_at >= v_from)
      and b.commission_amount is not null and b.transaction_fee_amount is not null
      and round(b.gross_amount - b.commission_amount - b.transaction_fee_amount, 2)
          = round(b.creator_net_amount, 2)
  ),
  agg as (
    select
      round(coalesce(sum(t.gross_amount), 0), 2)   as snapshot_gross,
      round(coalesce(sum(t.payment_amount), 0), 2) as gateway_gross,
      round(coalesce(sum(t.net), 0), 2)            as snapshot_net,
      round(coalesce((select sum(le.amount) from public.ledger_entries le
               where le.type = 'sale'
                 and (le.reference_type, le.reference_id) in
                      (select ref_type, ref_id from fee_ok)), 0), 2) as ledger_net
    from fee_ok t
  )
  select snapshot_gross, gateway_gross, snapshot_net, ledger_net from agg
  into v_row;

  if v_row.snapshot_gross <> v_row.gateway_gross
     or v_row.snapshot_net <> v_row.ledger_net then
    v_touched := v_touched || public.admin__reconcile_upsert(
      'revenue_crosscheck', 'medium', 'platform',
      '00000000-0000-0000-0000-000000000001',
      jsonb_build_object(
        'snapshot_gross', v_row.snapshot_gross,
        'gateway_gross', v_row.gateway_gross,
        'snapshot_net', v_row.snapshot_net,
        'ledger_net', v_row.ledger_net,
        'note', 'orders/bookings-derived take diverges from gateway/ledger-derived take'));
  end if;

  -- ── §18.7 #8  Orphan / aged payments -------------------------------- │ --
  for v_row in
    select p.id, p.status, p.amount, p.created_at, p.updated_at, p.reference_type, p.reference_id
    from public.payments p
    where p.created_at >= v_from
      and (
        (p.status in ('created', 'pending') and p.created_at < now() - interval '2 days')
        or (p.status = 'authorized' and p.updated_at < now() - interval '2 days')
      )
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'orphan_payments', 'medium', 'payment', v_row.id,
      jsonb_build_object('payment_id', v_row.id, 'status', v_row.status, 'amount', v_row.amount,
        'created_at', v_row.created_at, 'reference_type', v_row.reference_type,
        'reference_id', v_row.reference_id,
        'note', 'payment stuck in created/pending/authorized beyond the age threshold'));
  end loop;

  -- ── Post: log the sweep + snapshot summary ──────────────────────────── --
  v_found := cardinality(v_touched);

  insert into public.reconciliation_sweeps (triggered_by, duration_ms, findings_found)
  values (auth.uid(), (extract(epoch from (clock_timestamp() - v_start)) * 1000)::int, v_found)
  returning id into v_sweep_id;

  select count(*) filter (where resolved_at is null),
         count(*) filter (where resolved_at is not null)
    into v_open_after, v_resolved_after
    from public.reconciliation_findings;

  declare
    v_last jsonb;
  begin
    select jsonb_build_object('sweep_id', s.id, 'ran_at', s.ran_at,
                              'duration_ms', s.duration_ms, 'findings_found', s.findings_found)
      into v_last
      from public.reconciliation_sweeps s where s.id = v_sweep_id;

    return jsonb_build_object(
      'ok', true,
      'sweep', v_last,
      'from_since', v_from,
      'found', v_found,
      'open_total', v_open_after,
      'resolved_total', v_resolved_after,
      'summary', jsonb_build_object(
        'open_total', v_open_after,
        'resolved_total', v_resolved_after,
        'open_by_kind', coalesce((select jsonb_object_agg(kind, n) from (
            select kind, count(*) n from public.reconciliation_findings
            where resolved_at is null group by kind) t), '{}'::jsonb),
        'open_by_severity', coalesce((select jsonb_object_agg(severity, n) from (
            select severity, count(*) n from public.reconciliation_findings
            where resolved_at is null group by severity) t), '{}'::jsonb)
      ),
      'findings', coalesce((
        select jsonb_agg(row_to_json(r)::jsonb order by r.created_at desc)
        from (
          select id, kind, severity, entity_type, entity_id, details, created_at,
                 resolved_at, resolved_by, resolution
          from public.reconciliation_findings where id = any (v_touched)
        ) r), '[]'::jsonb)
    );
  end;
end;
$$;

revoke all on function public.admin_run_reconciliation(timestamptz) from public, anon;
grant execute on function public.admin_run_reconciliation(timestamptz) to authenticated;

comment on function public.admin_run_reconciliation(timestamptz) is
  'OP sweep: runs ALL reconciliation checks over [p_since, now] (max 90 days), upserts open findings (one per kind+entity) and returns a summary + the rows touched. Pure read/compute aside from the sweep log + finding upserts; no money moves.';

-- ----------------------------------------------------------------------------
-- 5. admin_reconciliation_findings(status, kind, page, limit) — the read path
--    Returns findings + a total_count envelope; on page 0 the `summary` jsonb
--    carries open-by-kind/-severity, last-run meta and the operational health
--    pane numbers.
-- ============================================================================
create or replace function public.admin_reconciliation_findings(
  p_status text default 'open',
  p_kind text default 'all',
  p_page integer default 0,
  p_limit integer default 20
)
returns table (
  id          uuid,
  kind        text,
  severity    text,
  entity_type text,
  entity_id   uuid,
  entity_label text,
  details     jsonb,
  created_at  timestamptz,
  resolved_at timestamptz,
  resolved_by uuid,
  resolution  text,
  total_count bigint,
  summary     jsonb
)
language plpgsql
security definer
set search_path = public
as $$
-- RETURN TABLE columns (kind, severity, resolved_at, …) become PL/pgSQL OUT
-- params, which would make every unqualified column reference here ambiguous
-- under the default variable_conflict = error. Resolve to columns: all local
-- values use the v_ / p_ prefixes, so a bare `kind` / `resolved_at` in the SQL
-- below can only mean the table column.
#variable_conflict use_column
declare
  v_limit   integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset  integer := greatest(0, coalesce(p_page, 0)) * v_limit;
  v_status  text := coalesce(p_status, 'open');
  v_kind    text := coalesce(p_kind, 'all');
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_status not in ('all', 'open', 'resolved') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;
  if v_kind not in ('all', 'ledger_invariant', 'capture_coverage', 'order_symmetry',
                    'withdrawal_debits', 'fee_snapshot', 'dangling_identifier',
                    'revenue_crosscheck', 'orphan_payments') then
    raise exception 'Invalid kind filter.' using errcode = '22023';
  end if;

  return query
  with filtered as (
    select f.id, f.kind, f.severity, f.entity_type, f.entity_id, f.details,
           f.created_at, f.resolved_at, f.resolved_by, f.resolution,
           case when v_status = 'all' then true
                when v_status = 'open' then f.resolved_at is null
                else f.resolved_at is not null end as keep
    from public.reconciliation_findings f
    where (v_kind = 'all' or f.kind = v_kind)
  ),
  counted as (
    select count(*) filter (where keep)::bigint as total,
           (select count(*) filter (where resolved_at is null)::bigint
            from public.reconciliation_findings) as open_total,
           (select count(*) filter (where resolved_at is not null)::bigint
            from public.reconciliation_findings) as resolved_total
    from filtered
  ),
  pageable as (
    select f.*
    from filtered f
    where f.keep
    order by f.created_at desc
    limit v_limit offset v_offset
  )
  select
    f.id, f.kind, f.severity, f.entity_type, f.entity_id,
    case f.entity_type
      when 'creator' then
        (select '@' || pr.username || ' · ' || pr.name from public.profiles pr where pr.id = f.entity_id)
      when 'order' then
        (select coalesce(s.title, '(deleted product)') from public.orders o
         left join public.products s on s.id = o.product_id where o.id = f.entity_id)
      when 'booking' then
        (select coalesce(s.title, '(deleted session)') from public.bookings b
         left join public.sessions s on s.id = b.session_id where b.id = f.entity_id)
      when 'payment' then
        (select 'Payment ' || left(p.id::text, 8) || ' · ' || coalesce(
           case when p.reference_type = 'order' then
             (select coalesce(s.title, 'order') from public.orders o
              left join public.products s on s.id = o.product_id where o.id = p.reference_id)
           else
             (select coalesce(s.title, 'booking') from public.bookings b
              left join public.sessions s on s.id = b.session_id where b.id = p.reference_id)
           end, 'reference')
         from public.payments p where p.id = f.entity_id)
      when 'withdrawal' then
        (select 'Withdrawal ' || left(w.id::text, 8) || ' · ' || w.status from public.withdrawals w where w.id = f.entity_id)
      when 'product' then
        (select p.title from public.products p where p.id = f.entity_id)
      when 'session' then
        (select s.title from public.sessions s where s.id = f.entity_id)
      else 'Platform-wide'
    end::text as entity_label,
    f.details, f.created_at, f.resolved_at, f.resolved_by, f.resolution,
    (select total from counted),
    (case when v_offset = 0 then jsonb_build_object(
      'open_total', (select open_total from counted),
      'resolved_total', (select resolved_total from counted),
      'open_by_kind', coalesce((select jsonb_object_agg(kind, n) from (
          select kind, count(*) n from public.reconciliation_findings
          where resolved_at is null group by kind) t), '{}'::jsonb),
      'open_by_severity', coalesce((select jsonb_object_agg(severity, n) from (
          select severity, count(*) n from public.reconciliation_findings
          where resolved_at is null group by severity) t), '{}'::jsonb),
      'last_run', (select jsonb_build_object('sweep_id', s.id, 'ran_at', s.ran_at,
                    'duration_ms', s.duration_ms, 'findings_found', s.findings_found)
                   from public.reconciliation_sweeps s order by s.ran_at desc limit 1),
      'health', jsonb_build_object(
        'aged_payments', (select count(*) from public.payments
           where (status in ('created', 'pending') and created_at < now() - interval '2 days')
              or (status = 'authorized' and updated_at < now() - interval '2 days')),
        'orphan_slot_unavailable', (select count(*) from public.bookings b
           join public.payments p on p.reference_type = 'booking' and p.reference_id = b.id
           where b.status = 'failed' and p.status = 'captured'),
        'approved_stale_withdrawals', (select count(*) from public.withdrawals
           where status = 'approved' and updated_at < now() - interval '7 days'),
        'webhook_failures', (select count(*) from public.payment_events
           where created_at >= now() - interval '7 days'
             and (lower(event_type) like '%failed%' or lower(event_type) like '%failure%'
                  or lower(event_type) like '%declined%'))
      )
    ) else null end)
    from pageable f;
end;
$$;

revoke all on function public.admin_reconciliation_findings(text, text, integer, integer) from public, anon;
grant execute on function public.admin_reconciliation_findings(text, text, integer, integer) to authenticated;

comment on function public.admin_reconciliation_findings(text, text, integer, integer) is
  'Admin read: paged reconciliation findings (status all|open|resolved, kind filter), a total_count envelope, and on page 0 a summary jsonb with open-by-kind/-severity, last-run sweep meta and the operational health pane counts.';

-- ----------------------------------------------------------------------------
-- 6. Fee-snapshot repair (internal, called by resolve for eligible entities)
--    Recomputes the snapshot from the CURRENT platform settings and, if the
--    recomputed creator_net differs from what the ledger already holds, appends
--    the exact adjustment via admin_add_adjustment (FIN, PIN + reason + audit).
-- ============================================================================
create or replace function public.admin__reconcile_repair_fee_snapshot(
  p_entity_type text,
  p_entity_id uuid,
  p_reason text,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_split      jsonb;
  v_old_net    numeric(12,2);
  v_new_net    numeric(12,2);
  v_ledger_net numeric(12,2);
  v_delta      numeric(12,2);
  v_adjustment jsonb;
  v_old_split  jsonb;
  v_seller     uuid;
begin
  select platform_fee_split(
    case when p_entity_type = 'order' then o.gross_amount
         else b.gross_amount end
  ) into v_split
  from (values (1)) x
  left join public.orders o on p_entity_type = 'order' and o.id = p_entity_id
  left join public.bookings b on p_entity_type = 'booking' and b.id = p_entity_id
  limit 1;

  if p_entity_type = 'order' then
    select creator_net_amount, seller_creator_id,
           jsonb_build_object('commission_rate', commission_rate,
             'commission_amount', commission_amount,
             'transaction_fee_rate', transaction_fee_rate,
             'transaction_fee_amount', transaction_fee_amount,
             'creator_net_amount', creator_net_amount)
      into v_old_net, v_seller, v_old_split
    from public.orders where id = p_entity_id;
  else
    select creator_net_amount, seller_creator_id,
           jsonb_build_object('commission_rate', commission_rate,
             'commission_amount', commission_amount,
             'transaction_fee_rate', transaction_fee_rate,
             'transaction_fee_amount', transaction_fee_amount,
             'creator_net_amount', creator_net_amount)
      into v_old_net, v_seller, v_old_split
    from public.bookings where id = p_entity_id;
  end if;

  if not found or v_seller is null then
    return jsonb_build_object('ok', false, 'error', 'entity_not_found');
  end if;

  v_new_net := round(coalesce((v_split->>'creator_net')::numeric, 0), 2);

  select coalesce(sum(amount), 0) into v_ledger_net
    from public.ledger_entries le
    where le.type = 'sale' and le.reference_type = p_entity_type and le.reference_id = p_entity_id;

  -- Already correct? Nothing to do.
  if coalesce((v_old_split->>'creator_net_amount')::numeric, 0) = v_new_net
     and coalesce((v_old_split->>'commission_amount')::numeric, 0)
         = coalesce((v_split->>'commission_amount')::numeric, 0)
     and coalesce((v_old_split->>'transaction_fee_amount')::numeric, 0)
         = coalesce((v_split->>'transaction_fee_amount')::numeric, 0)
     and v_ledger_net = v_new_net then
    return jsonb_build_object('ok', true, 'unchanged', true, 'entity_type', p_entity_type,
      'entity_id', p_entity_id, 'creator_net_amount', v_new_net);
  end if;

  if p_entity_type = 'order' then
    update public.orders set
      commission_rate = (v_split->>'commission_rate')::numeric(5,2),
      commission_amount = (v_split->>'commission_amount')::numeric(12,2),
      transaction_fee_rate = (v_split->>'transaction_fee_rate')::numeric(5,2),
      transaction_fee_amount = (v_split->>'transaction_fee_amount')::numeric(12,2),
      creator_net_amount = v_new_net,
      fee_config_version = (v_split->>'config_version')::int
    where id = p_entity_id;
  else
    update public.bookings set
      commission_rate = (v_split->>'commission_rate')::numeric(5,2),
      commission_amount = (v_split->>'commission_amount')::numeric(12,2),
      transaction_fee_rate = (v_split->>'transaction_fee_rate')::numeric(5,2),
      transaction_fee_amount = (v_split->>'transaction_fee_amount')::numeric(12,2),
      creator_net_amount = v_new_net,
      fee_config_version = (v_split->>'config_version')::int
    where id = p_entity_id;
  end if;

  -- Bring the ledger exactly in line with the snapshot we now store.
  v_delta := round(v_new_net - v_ledger_net, 2);
  if v_delta = 0 then
    return jsonb_build_object('ok', true, 'entity_type', p_entity_type,
      'entity_id', p_entity_id, 'repaired', true,
      'previous', v_old_split, 'creator_net_amount', v_new_net, 'ledger_delta', 0);
  end if;

  v_adjustment := public.admin_add_adjustment(
    v_seller, v_delta, p_reason || ' — fee-snapshot repair (reconciliation)', p_pin_token);

  if (v_adjustment->>'ok')::boolean is not true then
    return jsonb_build_object('ok', false, 'error', coalesce(v_adjustment->>'error', 'adjustment_failed'));
  end if;

  return jsonb_build_object('ok', true, 'entity_type', p_entity_type,
    'entity_id', p_entity_id, 'repaired', true,
    'previous', v_old_split, 'creator_net_amount', v_new_net, 'ledger_delta', v_delta,
    'adjustment', v_adjustment);
end;
$$;

revoke all on function public.admin__reconcile_repair_fee_snapshot(text, uuid, text, text) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. admin_resolve_finding(id, resolution, pin_token) — FIN write
--    Reason (>= 10 chars) + valid PIN token required. Eligible kinds apply an
--    intrinsic auto-restore through the existing guarded engines; every other
--    kind resolves as a manual note. All resolutions stamp resolved_at/by +
--    reason and emit ONE admin audit row.
-- ============================================================================
create or replace function public.admin_resolve_finding(
  p_finding_id uuid,
  p_resolution text,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_finding public.reconciliation_findings%rowtype;
  v_reason  text := nullif(btrim(coalesce(p_resolution, '')), '');
  v_action  text := 'manual';
  v_result  jsonb := null;
  v_after   jsonb;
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

  select * into v_finding
    from public.reconciliation_findings
    where id = p_finding_id
    for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'finding_not_found');
  end if;

  if v_finding.resolved_at is not null then
    return jsonb_build_object('ok', false, 'error', 'finding_already_resolved');
  end if;

  -- ── Auto-restore (eligible kinds only; never changes state otherwise) ── --
  case v_finding.kind
    when 'capture_coverage' then
      v_action := 'payment_refund';
      v_result := public.admin_refund_payment(v_finding.entity_id, v_reason, p_pin_token);
    when 'orphan_payments' then
      v_action := 'payment_fail';
      v_result := public.admin_fail_payment(v_finding.entity_id, v_reason, p_pin_token);
    when 'fee_snapshot' then
      v_action := 'fee_snapshot_repair';
      v_result := public.admin__reconcile_repair_fee_snapshot(
        v_finding.entity_type, v_finding.entity_id, v_reason, p_pin_token);
    else
      null; -- everything else: manual note, no state change.
  end case;

  if v_action <> 'manual' and ((v_result->>'ok')::boolean is not true) then
    return jsonb_build_object('ok', false,
      'error', coalesce(v_result->>'error', 'auto_restore_failed'),
      'finding_id', p_finding_id, 'kind', v_finding.kind);
  end if;

  -- ── Stamp + audit in the SAME transaction as any money movement ────────── --
  update public.reconciliation_findings
    set resolved_at = now(), resolved_by = auth.uid(), resolution = v_reason
    where id = p_finding_id
  returning jsonb_build_object('id', id, 'kind', kind, 'severity', severity,
    'entity_type', entity_type, 'entity_id', entity_id, 'details', details,
    'created_at', created_at, 'resolved_at', resolved_at, 'resolved_by', resolved_by,
    'resolution', resolution) into v_after;

  perform public.admin_audit(
    'admin.reconciliation.resolve', 'reconciliation_finding', p_finding_id,
    jsonb_build_object(
      'reason', v_reason,
      'kind', v_finding.kind,
      'entity_type', v_finding.entity_type,
      'entity_id', v_finding.entity_id,
      'auto_action', v_action,
      'action_result', v_result
    )
  );

  return jsonb_build_object(
    'ok', true,
    'finding', v_after,
    'auto_action', v_action,
    'action_result', v_result
  );
end;
$$;

revoke all on function public.admin_resolve_finding(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_finding(uuid, text, text) to authenticated;

comment on function public.admin_resolve_finding(uuid, text, text) is
  'FIN write: resolves an open finding. Requires a reason (>=10 chars) and a valid admin PIN token. Eligible kinds (capture_coverage -> refund, orphan_payments -> fail, fee_snapshot -> recompute) apply their intrinsic auto-restore through the existing guarded engines; all other kinds resolve as a manual note. Resolution + any state change + the audit row commit atomically.';

-- ----------------------------------------------------------------------------
-- 8. Overview integration: wire the Phase 3 placeholder to the REAL count
-- ============================================================================
create or replace function public.admin_platform_stats(
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_creators_total bigint;
  v_creators_active bigint;
  v_creators_suspended bigint;
  v_products_draft bigint;
  v_products_published bigint;
  v_products_archived bigint;
  v_sessions_active bigint;
  v_sessions_inactive bigint;
  v_sessions_archived bigint;
  v_orders_paid_count bigint;
  v_orders_gross numeric(12,2);
  v_bookings_confirmed_count bigint;
  v_bookings_gross numeric(12,2);
  v_platform_take numeric(12,2);
  v_balances_total numeric(12,2);
  v_pending_count bigint;
  v_pending_amount numeric(12,2);
  v_aged_payments bigint;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_from is null or p_to is null then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  if p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  if (p_to - p_from) > interval '365 days' then
    raise exception 'Date range cannot exceed 365 days.' using errcode = '22023';
  end if;

  select count(*),
         count(*) filter (where is_suspended = false),
         count(*) filter (where is_suspended = true)
    into v_creators_total, v_creators_active, v_creators_suspended
    from public.profiles
    where role = 'creator'
      and created_at >= p_from and created_at <= p_to;

  select count(*) filter (where status = 'draft'),
         count(*) filter (where status = 'published'),
         count(*) filter (where status = 'archived')
    into v_products_draft, v_products_published, v_products_archived
    from public.products
    where created_at >= p_from and created_at <= p_to;

  select count(*) filter (where status = 'active'),
         count(*) filter (where status = 'inactive'),
         count(*) filter (where status = 'archived')
    into v_sessions_active, v_sessions_inactive, v_sessions_archived
    from public.sessions
    where created_at >= p_from and created_at <= p_to;

  select count(*), coalesce(sum(gross_amount), 0)
    into v_orders_paid_count, v_orders_gross
    from public.orders
    where status = 'paid'
      and created_at >= p_from and created_at <= p_to;

  select count(*), coalesce(sum(gross_amount), 0)
    into v_bookings_confirmed_count, v_bookings_gross
    from public.bookings
    where status = 'confirmed'
      and created_at >= p_from and created_at <= p_to;

  select coalesce(sum(x.take), 0) into v_platform_take
    from (
      select o.commission_amount + o.transaction_fee_amount as take
        from public.orders o
        join public.payments p
          on p.reference_type = 'order' and p.reference_id = o.id
       where p.status = 'captured'
         and p.created_at >= p_from and p.created_at <= p_to
         and o.commission_amount is not null
         and o.transaction_fee_amount is not null
      union all
      select b.commission_amount + b.transaction_fee_amount
        from public.bookings b
        join public.payments p
          on p.reference_type = 'booking' and p.reference_id = b.id
       where p.status = 'captured'
         and p.created_at >= p_from and p.created_at <= p_to
         and b.commission_amount is not null
         and b.transaction_fee_amount is not null
    ) x;

  select coalesce(sum(amount), 0) into v_balances_total
    from public.ledger_entries
    where created_at >= p_from and created_at <= p_to;

  select count(*), coalesce(sum(amount), 0)
    into v_pending_count, v_pending_amount
    from public.withdrawals
    where status = 'pending'
      and created_at >= p_from and created_at <= p_to;

  select count(*) into v_aged_payments
    from public.payments p
    left join public.orders o on p.reference_type = 'order' and o.id = p.reference_id
    left join public.bookings b on p.reference_type = 'booking' and b.id = p.reference_id
    where p.status = 'captured'
      and coalesce(p.verified_at, p.updated_at, p.created_at) >= p_from
      and coalesce(p.verified_at, p.updated_at, p.created_at) <= p_to
      and coalesce(p.verified_at, p.updated_at, p.created_at) < now() - interval '24 hours'
      and coalesce(o.status, b.status) is distinct from 'paid'
      and coalesce(o.status, b.status) is distinct from 'confirmed';

  return jsonb_build_object(
    'generated_at', now(),
    'range', jsonb_build_object('from', p_from, 'to', p_to),
    'creators', jsonb_build_object('total', v_creators_total, 'active', v_creators_active, 'suspended', v_creators_suspended),
    'products', jsonb_build_object('draft', v_products_draft, 'published', v_products_published, 'archived', v_products_archived),
    'sessions', jsonb_build_object('active', v_sessions_active, 'inactive', v_sessions_inactive, 'archived', v_sessions_archived),
    'orders', jsonb_build_object('paid_count', v_orders_paid_count, 'gross_amount', round(v_orders_gross, 2)),
    'bookings', jsonb_build_object('confirmed_count', v_bookings_confirmed_count, 'gross_amount', round(v_bookings_gross, 2)),
    'gross_volume', round((v_orders_gross + v_bookings_gross), 2),
    'platform_take', round(v_platform_take, 2),
    'balances_total', round(v_balances_total, 2),
    'pending_withdrawals', jsonb_build_object('count', v_pending_count, 'amount', round(v_pending_amount, 2)),
    'open_reconciliation_findings', (select count(*) from public.reconciliation_findings where resolved_at is null),
    'aged_payments', v_aged_payments
  );
end;
$$;

revoke all on function public.admin_platform_stats(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_platform_stats(timestamptz, timestamptz) to authenticated;

comment on function public.admin_platform_stats(timestamptz, timestamptz) is
  'Admin-only time-bounded platform aggregates for the Overview. open_reconciliation_findings is the LIVE count of open Phase 12 findings (replaces the Phase 3 placeholder).';

commit;