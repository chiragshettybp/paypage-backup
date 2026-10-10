-- =============================================================================
-- PayPage - Clipping Phase 10: campaign report + clipping reconciliation
-- =============================================================================
-- RESULT
--   1. `admin_clip_campaign_report(p_campaign_id uuid)` - the one-request
--      campaign financial report behind the admin campaign Report tab. stable,
--      is_admin()-guarded, returns {ok, campaign, funnel, platforms,
--      participants}. Money is read from `clip_rewards` (never from
--      `clips.valid_views`); an empty campaign returns zeros and empty arrays,
--      never nulls. READ-ONLY: every statement is a select, no audit row, no
--      lock, no write of any kind.
--   2. Five clipping reconciliation checks appended to the live
--      `admin_run_reconciliation` sweep as §18.7 #9-#13. They are the union of
--      the two sources that disagree on the vocabulary:
--        clippingfeature.md §13.3 (the WHAT authority):
--          clip_missing_ledger (critical), clip_orphan_ledger (critical),
--          clip_reward_amount_mismatch (critical), clip_budget_mismatch (high)
--        clippingphase.md Phase 10 §4 (the build-order authority):
--          reward_without_ledger, over_budget, creator_ledger_mismatch,
--          locked_after_close
--      The first document's four cover three of the second's four failure
--      modes (missing ledger, over/mismatched budget, ledger/reward mismatch);
--      the orphan-ledger and locked-after-close checks have no counterpart in
--      the other document, so all five ship. Kind names follow
--      clippingfeature.md §13.3 exactly (snake_case, matching the existing
--      kind vocabulary); `clipping.locked_after_close` becomes
--      `clip_locked_after_close` for the same reason. See the Phase 12 report.
--   3. `reconciliation_findings.kind` and `.entity_type` checks extended with
--      the five clip kinds and the two clip entity types. Additive only: the
--      eight existing kinds, the eight existing entity types, every existing
--      row, and every existing check body are untouched.
--   4. `admin_reconciliation_findings` re-created with the five kinds in its
--      v_kind allow-list plus `clip_campaign` / `clip_reward` entity labels.
--      Findings, like everything else in reconciliation, report; the resolve
--      path needs no change because the five kinds resolve as manual notes.
--
-- DEVIATIONS / DELIBERATE CHOICES
--   1. Five findings, not four. See (2) above - the two documents name
--      different sets, and dropping either side would violate one of them.
--   2. The clip money-integrity checks are FULL-TABLE scans, not [p_since, now]
--      windows. An integrity violation older than the window is still a live
--      defect in the money record; the upsert dedupe (one open row per
--      kind+entity) makes re-scanning cheap, and clip_rewards is bounded by
--      campaign budgets.
--   3. `clip_budget_mismatch` fires on `budget_committed <> sum(rewards)` OR
--      `sum(rewards) > budget_total` - drift in either direction is a defect,
--      and the second disjunct covers the phase plan's `over_budget` exactly.
--   4. `clip_reward_amount_mismatch` is per reward (ledger amount vs the one
--      reward row), not per creator. A per-reward mismatch implies a per-creator
--      mismatch, so the phase plan's creator-side canary is covered with a
--      pinpointed entity instead of an aggregate.
--   5. Zero rewards (below-threshold approvals post ₹0.00 per
--      20261006000002_clipping_approve.sql) are INCLUDED in every sum: a ₹0.00
--      approval is a decided reward, and excluding it would break identity #1.
--
-- MONEY IDENTITIES (asserted in the regression suite, re-asserted in Phase 12)
--   1. sum(clip_rewards.reward_amount) = campaign.reward_totals (trigger).
--   2. campaign.budget_committed = campaign.reward_totals (derived).
--   3. sum(ledger_entries.amount where type='clip_reward')
--      = sum(clip_rewards.reward_amount) per campaign and per creator.
-- =============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. reconciliation_findings: extend the kind + entity_type vocabularies
-- ----------------------------------------------------------------------------
alter table public.reconciliation_findings
  drop constraint if exists reconciliation_findings_kind_check;
alter table public.reconciliation_findings
  add constraint reconciliation_findings_kind_check
  check (kind in (
    'ledger_invariant',
    'capture_coverage',
    'order_symmetry',
    'withdrawal_debits',
    'fee_snapshot',
    'dangling_identifier',
    'revenue_crosscheck',
    'orphan_payments',
    'clip_missing_ledger',
    'clip_orphan_ledger',
    'clip_reward_amount_mismatch',
    'clip_budget_mismatch',
    'clip_locked_after_close'
  ));

alter table public.reconciliation_findings
  drop constraint if exists reconciliation_findings_entity_type_check;
alter table public.reconciliation_findings
  add constraint reconciliation_findings_entity_type_check
  check (entity_type in (
    'creator', 'product', 'session', 'order', 'booking',
    'payment', 'withdrawal', 'platform',
    'clip_campaign', 'clip_reward'
  ));

-- ----------------------------------------------------------------------------
-- 2. admin_run_reconciliation — the live sweep (verbatim from
--    20260930000005_reconciliation_free_exempt.sql) plus the five clipping
--    checks as §18.7 #9-#13, before the Post block. Every pre-existing check
--    body is copied byte-for-byte; only the new checks and the header comment
--    differ.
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

  -- ── Clipping #9  Reward without a ledger row --------------------------- --
  -- A clip_rewards row whose ledger_entry_id is null or points at a missing
  -- or non-clip_reward ledger row. Impossible inside Phase 7's single
  -- transaction, so a live finding here is a canary for a future refactor.
  -- Full-table scan (not windowed): a money-record defect is never aged out.
  for v_row in
    select r.id, r.campaign_id, r.creator_id, r.reward_amount
    from public.clip_rewards r
    left join public.ledger_entries le on le.id = r.ledger_entry_id
    where le.id is null or le.type <> 'clip_reward'
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'clip_missing_ledger', 'critical', 'clip_reward', v_row.id,
      jsonb_build_object('reward_id', v_row.id, 'campaign_id', v_row.campaign_id,
        'creator_id', v_row.creator_id, 'reward_amount', v_row.reward_amount,
        'note', 'clip reward has no matching clip_reward ledger entry'));
  end loop;

  -- ── Clipping #10  Ledger row without a reward -------------------------- --
  -- The mirror defect: a clip_reward ledger entry whose reference_id names no
  -- clip_rewards row (fabricated credit or lost reward row).
  for v_row in
    select le.id, le.creator_id, le.amount, le.reference_id
    from public.ledger_entries le
    where le.type = 'clip_reward'
      and not exists (select 1 from public.clip_rewards r where r.id = le.reference_id)
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'clip_orphan_ledger', 'critical', 'clip_reward', v_row.id,
      jsonb_build_object('ledger_entry_id', v_row.id, 'creator_id', v_row.creator_id,
        'amount', v_row.amount, 'reference_id', v_row.reference_id,
        'note', 'clip_reward ledger entry names no clip reward'));
  end loop;

  -- ── Clipping #11  Reward/ledger amount mismatch ------------------------ --
  -- Per reward (strictly stronger than a per-creator aggregate: a per-reward
  -- mismatch always implies one, while a compensating error would hide in an
  -- aggregate).
  for v_row in
    select r.id, r.campaign_id, r.creator_id, r.reward_amount,
           le.id as ledger_entry_id, le.amount as ledger_amount
    from public.clip_rewards r
    join public.ledger_entries le on le.id = r.ledger_entry_id
    where le.type = 'clip_reward'
      and round(le.amount, 2) <> round(r.reward_amount, 2)
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'clip_reward_amount_mismatch', 'critical', 'clip_reward', v_row.id,
      jsonb_build_object('reward_id', v_row.id, 'campaign_id', v_row.campaign_id,
        'creator_id', v_row.creator_id, 'reward_amount', v_row.reward_amount,
        'ledger_entry_id', v_row.ledger_entry_id, 'ledger_amount', v_row.ledger_amount,
        'note', 'clip reward amount differs from its ledger entry'));
  end loop;

  -- ── Clipping #12  Campaign budget counter mismatch / over-budget ------ --
  -- `budget_committed <> sum(rewards)` means the trigger-derived counter
  -- drifted; `sum(rewards) > budget_total` means the budget lock was bypassed.
  for v_row in
    select c.id, c.title, c.budget_total, c.budget_committed,
           coalesce(sum(r.reward_amount), 0) as actually_paid
    from public.clip_campaigns c
    left join public.clip_rewards r on r.campaign_id = c.id
    group by c.id, c.title, c.budget_total, c.budget_committed
    having c.budget_committed <> coalesce(sum(r.reward_amount), 0)
        or coalesce(sum(r.reward_amount), 0) > c.budget_total
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'clip_budget_mismatch', 'high', 'clip_campaign', v_row.id,
      jsonb_build_object('campaign_id', v_row.id, 'title', v_row.title,
        'budget_total', v_row.budget_total, 'budget_committed', v_row.budget_committed,
        'actually_paid', v_row.actually_paid,
        'note', 'campaign budget counter disagrees with credited rewards'));
  end loop;

  -- ── Clipping #13  Locked money after close ---------------------------- --
  -- A campaign closed more than an hour ago that still holds LOCKED rewards.
  -- The one-hour grace exists solely so a close that is still committing does
  -- not alarm; a set-based close is instant, so an hour is generous. The one
  -- failure a human can actually cause (forgetting the unlock path ran), and
  -- the remedy is an audited adjustment or a bug fix - never a clipping-side
  -- shortcut.
  for v_row in
    select c.id, c.title, c.closed_at,
           count(r.id) as locked_count,
           coalesce(sum(r.reward_amount), 0) as locked_amount
    from public.clip_campaigns c
    join public.clip_rewards r on r.campaign_id = c.id and r.status = 'locked'
    where c.status = 'closed'
      and c.closed_at < now() - interval '1 hour'
    group by c.id, c.title, c.closed_at
  loop
    v_touched := v_touched || public.admin__reconcile_upsert(
      'clip_locked_after_close', 'high', 'clip_campaign', v_row.id,
      jsonb_build_object('campaign_id', v_row.id, 'title', v_row.title,
        'closed_at', v_row.closed_at, 'locked_count', v_row.locked_count,
        'locked_amount', v_row.locked_amount,
        'note', 'closed campaign still holds locked clip rewards'));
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
  'OP sweep: runs ALL reconciliation checks over [p_since, now] (max 90 days), upserts open findings (one per kind+entity) and returns a summary + the rows touched. Clipping checks (§18.7 #9-#13) are full-table money-integrity scans, not windowed. Pure read/compute aside from the sweep log + finding upserts; no money moves.';

-- ----------------------------------------------------------------------------
-- 3. admin_reconciliation_findings — the read path, verbatim from
--    20260926000000_admin_reconciliation.sql §5, except the v_kind allow-list
--    (the five clip kinds added) and two entity_label branches. Every other
--    line is copied byte-for-byte.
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
                    'revenue_crosscheck', 'orphan_payments',
                    'clip_missing_ledger', 'clip_orphan_ledger', 'clip_reward_amount_mismatch',
                    'clip_budget_mismatch', 'clip_locked_after_close') then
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
      when 'clip_campaign' then
        (select c.title from public.clip_campaigns c where c.id = f.entity_id)
      when 'clip_reward' then
        coalesce(
          (select 'Reward ₹' || r.reward_amount::text || ' · ' || r.campaign_title
           from public.clip_rewards r where r.id = f.entity_id),
          (select 'Ledger ₹' || le.amount::text || ' · orphan clip_reward entry'
           from public.ledger_entries le where le.id = f.entity_id and le.type = 'clip_reward'))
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
  'Admin read: paged reconciliation findings (status all|open|resolved, kind filter incl. the five clip kinds), a total_count envelope, and on page 0 a summary jsonb with open-by-kind/-severity, last-run sweep meta and the operational health pane counts.';

-- ----------------------------------------------------------------------------
-- 4. admin_clip_campaign_report(p_campaign_id) — the one-request campaign
--    financial report. stable, is_admin()-guarded, READ-ONLY (selects only;
--    no audit row, no lock). Money is read from clip_rewards, never from
--    clips.valid_views, so a display-only views correction (Phase 6) cannot
--    move reported money. An empty campaign returns zeros and empty arrays.
-- ============================================================================
create or replace function public.admin_clip_campaign_report(
  p_campaign_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_camp public.clip_campaigns%rowtype;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_camp from public.clip_campaigns where id = p_campaign_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'campaign', jsonb_build_object(
      'id', v_camp.id,
      'title', v_camp.title,
      'status', v_camp.status,
      'platforms', v_camp.platforms,
      'budget_total', v_camp.budget_total,
      'budget_committed', v_camp.budget_committed,
      'budget_remaining', round(v_camp.budget_total - v_camp.budget_committed, 2),
      'reward_totals', v_camp.reward_totals,
      'views_total', v_camp.views_total,
      'rewarded_clips_count', v_camp.rewarded_clips_count,
      'pending_liability', coalesce((
        select sum(r.reward_amount)
        from public.clip_rewards r
        where r.campaign_id = v_camp.id and r.status = 'locked'), 0),
      'avg_reward_per_clip', case
        when v_camp.rewarded_clips_count > 0
        then round(v_camp.reward_totals / v_camp.rewarded_clips_count, 2)
        else 0 end,
      'spend_per_1k', case
        when v_camp.views_total > 0
        then round(v_camp.reward_totals / (v_camp.views_total / 1000.0), 4)
        else 0 end,
      'offered_rate', v_camp.payout_per_1k_views
    ),
    'funnel', (
      select jsonb_build_object(
        'submitted', count(*),
        'approved', count(*) filter (where status = 'approved'),
        'rejected', count(*) filter (where status = 'rejected'))
      from public.clips c
      where c.campaign_id = v_camp.id
    ),
    'platforms', coalesce((
      select jsonb_agg(t order by t.platform)
      from (
        select c.platform,
               count(*) as clips,
               coalesce(sum(c.valid_views), 0) as views
        from public.clips c
        where c.campaign_id = v_camp.id
        group by c.platform
      ) t), '[]'::jsonb),
    'participants', coalesce((
      select jsonb_agg(t order by t.creator_name)
      from (
        select p.creator_id,
               coalesce(pr.name, pr.username, p.creator_id::text) as creator_name,
               p.status,
               (select count(*) from public.clips c
                where c.participation_id = p.id) as clips,
               coalesce(sum(r.valid_views), 0) as views,
               coalesce(sum(r.reward_amount), 0) as earned,
               coalesce(sum(r.reward_amount) filter (where r.status = 'locked'), 0) as locked,
               coalesce(sum(r.reward_amount) filter (where r.status = 'unlocked'), 0) as unlocked
        from public.clip_campaign_participants p
        left join public.profiles pr on pr.id = p.creator_id
        left join public.clip_rewards r on r.participation_id = p.id
        where p.campaign_id = v_camp.id
        group by p.id, p.creator_id, pr.name, pr.username, p.status
      ) t), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_clip_campaign_report(uuid) from public, anon;
grant execute on function public.admin_clip_campaign_report(uuid) to authenticated;

comment on function public.admin_clip_campaign_report(uuid) is
  'Admin-only campaign financial report in one request: stored budget/counter figures, pending liability (locked rewards, committed but not withdrawable), funnel counts, per-platform clips+views, and per-participant money read from clip_rewards. stable, read-only; no audit row, no lock.';

commit;
