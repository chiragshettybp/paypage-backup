-- ============================================================================
-- PayPage — Admin Phase 16: Performance & realtime hardening
--
-- 1. REALTIME PUBLICATION COMPLETENESS
--    The `supabase_realtime` publication (migration 00001) only covers
--    orders/bookings/payments/ledger_entries/withdrawals (+testimonials/faq).
--    AdminLayout's realtime listener watches MORE tables, so their events
--    never reached the client and the admin UI silently went stale until the
--    next poll. Add the newly-watched tables so events actually arrive.
--    Watched-table set == invalidation registry == ts source of truth:
--      src/features/admin/lib/invalidation.ts (ADMIN_REALTIME_WATCHED_TABLES)
--      src/features/admin/hooks/useAdminRealtime.ts
--    Full-row (*) payload, RLS still applies per subscriber. No replica
--    identity change needed: invalidation ignores payload content.
--
-- 2. INDEX FINAL PASS (adminarchitecture §16 / Phase 16 acceptance #10)
--    Canonical admin list queries at seed scale (100 creators / 10k orders /
--    5k payments) must stay under 2000 ms with no unbounded scans. These are
--    the remaining join/filter-order/aggregation indexes the EXPLAIN on each
--    list RPC asked for:
--      orders(product_id, status)          -> admin_products / product GTV
--      bookings(session_id, status)        -> admin_sessions / session stats
--      ledger_entries(reference_type,ref)  -> admin_transactions_base joins &
--                                             admin_withdrawals ledger lookup
--      payments(reference_type,reference_id,created_at desc) -> lateral
--                                             "latest payment" in admin_orders/
--                                             admin_bookings
--      payments(status, created_at desc)   -> admin_payments / revenue / profit
--      withdrawals(status, updated_at desc)-> approved_stale_withdrawals scan
--      profiles(role, created_at desc)     -> admin_creators / platform_stats
--      payment_events(created_at desc)     -> webhook_failures window scan
--
-- 3. DEV SMOKE-PROBE RPCs (Phase 19 UI smoke tool — admin-gated, probe rows)
--    The client realtime smoke tool needs a way to fire a real insert through
--    an admin-authorized path (no service_role key exists; SECURITY DEFINER +
--    is_admin() is the closest equivalent). These RPCs insert ONLY clearly
--    labeled, reversible probe rows into the safe watched tables:
--        reconciliation_findings (flagship — info finding, '__probe' label)
--        products / sessions     (draft/disabled probe rows owned by the admins)
--    Money tables are deliberately NOT probeable.
--
-- Security: definer execute is gated by public.is_admin() + auth.uid() and
--           the revokes/grants keep the surface authenticated-only.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Realtime publication completeness (registry == publication)
-- ----------------------------------------------------------------------------
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'products', 'sessions', 'session_slots',
    'reconciliation_findings', 'reconciliation_sweeps',
    'platform_settings'
  ]
  loop
    if not exists (
      select 1
      from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Index final pass (EXPLAIN on canonical admin list queries)
-- ----------------------------------------------------------------------------
create index if not exists orders_product_status_idx
  on public.orders (product_id, status);

create index if not exists bookings_session_status_idx
  on public.bookings (session_id, status);

create index if not exists ledger_entries_reference_idx
  on public.ledger_entries (reference_type, reference_id);

create index if not exists payments_reference_created_idx
  on public.payments (reference_type, reference_id, created_at desc);

create index if not exists payments_status_created_idx
  on public.payments (status, created_at desc);

create index if not exists withdrawals_status_updated_idx
  on public.withdrawals (status, updated_at desc);

create index if not exists profiles_role_created_idx
  on public.profiles (role, created_at desc);

create index if not exists payment_events_created_idx
  on public.payment_events (created_at desc);

-- ----------------------------------------------------------------------------
-- 3. Dev smoke-probe RPCs (admin-gated, probe rows only)
-- ----------------------------------------------------------------------------
create or replace function public.admin__smoke_probe(
  p_table text,
  p_label text default 'phase16-smoke'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null or public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_label is null or p_label = '' then
    p_label := 'phase16-smoke';
  end if;

  if p_table = 'reconciliation_findings' then
    -- Self-healing: purge stale probe findings from prior runs.
    delete from public.reconciliation_findings
     where kind = 'revenue_crosscheck'
       and details ? '__probe'
       and created_at < now() - interval '1 day';
    insert into public.reconciliation_findings
      (kind, severity, entity_type, entity_id, details)
    values (
      'revenue_crosscheck', 'low', 'platform', gen_random_uuid(),
      jsonb_build_object('__probe', p_label, 'label', p_label, 'at', now())
    )
    returning id into v_id;
  elsif p_table = 'products' then
    delete from public.products
     where title like 'P16SMOKE:%'
       and created_at < now() - interval '1 day';
    insert into public.products
      (creator_id, title, description, price, status)
    values (
      v_uid, 'P16SMOKE:' || p_label, 'Phase 16 realtime smoke probe', 0, 'draft'
    )
    returning id into v_id;
  elsif p_table = 'sessions' then
    delete from public.sessions
     where title like 'P16SMOKE:%'
       and created_at < now() - interval '1 day';
    insert into public.sessions
      (creator_id, title, description, duration_minutes, price, status)
    values (
      v_uid, 'P16SMOKE:' || p_label, 'Phase 16 realtime smoke probe', 30, 0, 'inactive'
    )
    returning id into v_id;
  else
    raise exception 'unsupported_probe_table' using errcode = '22023';
  end if;

  return jsonb_build_object('ok', true, 'table', p_table, 'id', v_id);
end;
$$;

create or replace function public.admin__smoke_probe_remove(
  p_table text,
  p_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_table = 'reconciliation_findings' then
    delete from public.reconciliation_findings
     where id = p_id and details ? '__probe';
  elsif p_table = 'products' then
    delete from public.products
     where id = p_id and title like 'P16SMOKE:%';
  elsif p_table = 'sessions' then
    delete from public.sessions
     where id = p_id and title like 'P16SMOKE:%';
  else
    raise exception 'unsupported_probe_table' using errcode = '22023';
  end if;

  return jsonb_build_object('ok', true, 'removed', p_table, 'id', p_id);
end;
$$;

revoke all on function public.admin__smoke_probe(text, text) from public, anon;
revoke all on function public.admin__smoke_probe_remove(text, uuid) from public, anon;
grant execute on function public.admin__smoke_probe(text, text) to authenticated;
grant execute on function public.admin__smoke_probe_remove(text, uuid) to authenticated;

commit;