-- =============================================================================
-- PayPage - Reconciliation: exempt free (₹0) transactions
-- =============================================================================
-- A free purchase is a captured payment with amount = 0 and, by design, NO
-- 'sale' ledger entry (see confirm_free_purchase in 20260930000004).
--
-- The capture-coverage check treats 'captured payment with no sale credit' as a
-- high-severity financial defect, so without an exemption every single free
-- transaction would raise a permanent false finding in Admin > Reconciliation.
--
-- Only the captured-payment-without-credit query changes here: it now skips
-- ₹0 payments. Every other check is copied verbatim from
-- 20260926000000_admin_reconciliation.sql.
--
-- No other reconciliation rule is affected:
--   * order/booking <-> payment symmetry still sees the captured free payment.
--   * the platform revenue cross-check is unaffected because a ₹0 row
--     contributes 0 to both the snapshot and the ledger side of the comparison.
--   * orphan_payment ageing is unaffected: a free payment is captured inside
--     the same transaction that creates it, so it never lingers as 'created'.
-- =============================================================================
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
      and p.amount > 0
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
