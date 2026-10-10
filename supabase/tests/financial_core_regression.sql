-- ============================================================================
-- PayPage — Financial core integrity regression (capture idempotency,
-- duplicate-webhook dedup, withdrawal over-spend / idempotency)
--
-- HOW TO RUN (isolated DB only — never production):
--   A) Supabase SQL editor on a STAGING project (runs as postgres). Everything
--      runs inside ONE transaction and ends with ROLLBACK, so no data persists.
--      Read the RAISE NOTICE output for PASS / FAIL.
--   B) Local Supabase stack:
--        npx supabase start && npx supabase db reset
--        docker exec -i supabase_db_paypage psql -U postgres -d postgres -v ON_ERROR_STOP=0 -f - \
--          < supabase/tests/financial_core_regression.sql
--
-- Why server-authoritative money holds (this suite asserts the DB-level guards;
-- the Deno webhook amount/currency guard is verified separately by code
-- inspection in the audit report):
--   * confirm_payment_capture credits via an append-only ledger + a partial
--     UNIQUE index (one 'sale' per order/booking), so a replayed capture or a
--     re-invoked confirmation can never double-credit.
--   * duplicate webhook events are rejected by the payment_events PK.
--   * create_withdrawal_reservation serialises per creator (advisory lock) and
--     re-checks spendable balance inside the lock, so concurrent/serial
--     reservations can never overspend; it is idempotent per idempotency_key.
-- ============================================================================

begin;

create table pg_temp.t_results (n text, ok boolean, detail text) on commit drop;
grant select, insert on pg_temp.t_results to authenticated;

create function pg_temp.ok(p_name text, p_ok boolean, p_detail text default '')
returns void language plpgsql as $ok_fn$
begin
  insert into pg_temp.t_results values (p_name, coalesce(p_ok, false), coalesce(p_detail, ''));
  if p_ok then raise notice 'PASS: % %', p_name, p_detail;
  else raise notice 'FAIL: % %', p_name, p_detail; end if;
end;
$ok_fn$;

create function pg_temp.impersonate(p_user uuid)
returns void language sql as $imp_fn$
  select set_config('request.jwt.claim.sub', p_user::text, true);
$imp_fn$;

create temp table pg_temp.ft (
  creator uuid, product uuid, ordr uuid, payment uuid
) on commit drop;
grant select, insert, update on pg_temp.ft to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): a synthetic creator (auth trigger seeds the profile), one
-- published product, one catalogued order (passes the apply_pricing_snapshot
-- trigger because gross == the fixed price), and one 'created' payment.
-- ---------------------------------------------------------------------------
do $$
declare
  v_creator uuid;
  v_product uuid;
  v_order uuid;
  v_payment uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'fin-core@test.local', crypt('x', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"fin_core"}'::jsonb,
    now(), now())
  returning id into v_creator;

  update public.profiles set name = 'Fin Core Creator' where id = v_creator;

  insert into public.products (creator_id, title, price, status)
  values (v_creator, 'Fin Core Product', 500.00, 'published')
  returning id into v_product;

  -- gross_amount must equal the server-authoritative fixed price, else the
  -- apply_pricing_snapshot trigger rejects the row (tested by invariant below).
  insert into public.orders
    (product_id, seller_creator_id, buyer_name, buyer_email, gross_amount, status)
  values (v_product, v_creator, 'Fin Buyer', 'fin-buyer@test.local', 500.00, 'pending')
  returning id into v_order;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, amount, currency, status,
     idempotency_key, razorpay_order_id, razorpay_payment_id)
  values
    ('order', v_order, v_creator, 500.00, 'INR', 'created',
     'fin-core-' || gen_random_uuid()::text,
     'order_fincore_' || gen_random_uuid()::text,
     'pay_fincore_' || gen_random_uuid()::text)
  returning id into v_payment;

  insert into pg_temp.ft values (v_creator, v_product, v_order, v_payment);
end $$;

-- ---------------------------------------------------------------------------
-- T0: server-authoritative pricing — a tampered/unknown gross is rejected by
--     the DB trigger, independent of any client or edge bug.
-- ---------------------------------------------------------------------------
do $$
declare
  v_creator uuid;
  v_product uuid;
  v_rejected boolean := false;
begin
  select creator, product into v_creator, v_product from pg_temp.ft;
  if v_creator is null then return; end if;

  begin
    insert into public.orders
      (product_id, seller_creator_id, buyer_name, buyer_email, gross_amount, status)
    values (v_product, v_creator, 'Tamper', 'tamper@test.local', 1.00, 'pending');
    perform pg_temp.ok('apply_pricing_snapshot rejects a tampered gross', false);
  exception when others then
    v_rejected := (sqlstate = 'P0001');
    perform pg_temp.ok('apply_pricing_snapshot rejects a tampered gross', v_rejected, sqlstate);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T1: capture idempotency — repeated confirmation yields exactly one sale.
-- ---------------------------------------------------------------------------
do $$
declare
  v_creator uuid;
  v_order uuid;
  v_payment uuid;
  v_r jsonb;
  v_sales bigint;
  v_status text;
  v_ordr_status text;
begin
  select creator, ordr, payment into v_creator, v_order, v_payment from pg_temp.ft;
  if v_creator is null then return; end if;

  v_r := public.confirm_payment_capture(v_payment, 'pay_fincore_cap1', 'order_fincore_cap1');
  perform pg_temp.ok('first confirmation captures',
    (v_r ->> 'ok')::boolean is true and coalesce((v_r ->> 'already_captured')::boolean, false) is false, v_r::text);

  v_r := public.confirm_payment_capture(v_payment, 'pay_fincore_cap1', 'order_fincore_cap1');
  perform pg_temp.ok('second confirmation reports already_captured (no-op)',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'already_captured')::boolean is true, v_r::text);

  select count(*) into v_sales from public.ledger_entries
    where type = 'sale' and reference_type = 'order' and reference_id = v_order;
  perform pg_temp.ok('exactly ONE sale ledger credit after repeated confirmation',
    v_sales = 1, 'sales=' || v_sales::text);

  select status into v_status from public.payments where id = v_payment;
  select status into v_ordr_status from public.orders where id = v_order;
  perform pg_temp.ok('payment=captured and order=paid',
    v_status = 'captured' and v_ordr_status = 'paid', v_status || '/' || v_ordr_status);

  -- The credited amount is the SERVER-AUTHORITATIVE net (500 - 8% commission
  -- - 3% transaction fee = 445), never a client-supplied figure.
  select amount::text into v_r from public.ledger_entries
    where type = 'sale' and reference_type = 'order' and reference_id = v_order;
  perform pg_temp.ok('net credit equals 445.00 (server fee engine)',
    (v_r)::numeric = 445.00, v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T2: duplicate webhook — event-id dedup, and a replayed capture handler still
--     cannot produce a second credit even if the dedup were bypassed.
-- ---------------------------------------------------------------------------
do $$
declare
  v_payment uuid;
  v_order uuid;
  v_dup_rejected boolean := false;
  v_sales bigint;
begin
  select ordr, payment into v_order, v_payment from pg_temp.ft;
  if v_payment is null then return; end if;

  insert into public.payment_events (id, event_type) values ('fin-core-evt-1', 'payment.captured');

  begin
    insert into public.payment_events (id, event_type) values ('fin-core-evt-1', 'payment.captured');
    perform pg_temp.ok('duplicate payment_event id is rejected (23505)', false);
  exception when unique_violation then
    v_dup_rejected := true;
    perform pg_temp.ok('duplicate payment_event id is rejected (23505)', true);
  end;

  -- Even if a replayed capture reached the handler, idempotency holds.
  perform public.confirm_payment_capture(v_payment, 'pay_fincore_cap1', 'order_fincore_cap1');
  select count(*) into v_sales from public.ledger_entries
    where type = 'sale' and reference_type = 'order' and reference_id = v_order;
  perform pg_temp.ok('replayed capture still yields exactly one sale', v_sales = 1, 'sales=' || v_sales::text);
end $$;

-- ---------------------------------------------------------------------------
-- T3: withdrawals — over-spend refused, whole-rupee/minimum guards, idempotent
--     per key (exactly one debit). Cross-session concurrency is a property of
--     the advisory lock; see the manual two-session procedure at the bottom
--     (identical to manual_withdrawals_regression.sql).
-- ---------------------------------------------------------------------------
do $$
declare
  v_creator uuid;
  v_spendable numeric(12,2);
  v_r jsonb;
  v_w1 uuid;
  v_debits bigint;
begin
  select creator into v_creator from pg_temp.ft;
  if v_creator is null then return; end if;

  -- Give a known spendable balance on top of the T1 net credit (445).
  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  select v_creator, 'sale', 1000.00, 'test', null,
         coalesce(sum(amount), 0),
         coalesce(sum(amount), 0) + 1000.00
  from public.ledger_entries where creator_id = v_creator;

  select coalesce(sum(amount), 0) into v_spendable from public.ledger_entries where creator_id = v_creator;
  perform pg_temp.ok('spendable balance is the expected 1445.00', v_spendable = 1445.00, v_spendable::text);

  -- Over-balance refusal.
  perform pg_temp.impersonate(v_creator);
  v_r := public.create_withdrawal_reservation(v_creator, 1446.00, 'fin-core-over');
  perform pg_temp.ok('over-balance reservation refused',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'insufficient_balance', v_r::text);

  -- Non-whole-rupee + below-minimum guards.
  v_r := public.create_withdrawal_reservation(v_creator, 100.50, 'fin-core-frac');
  perform pg_temp.ok('non-whole-rupee reservation refused',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'whole_rupee', v_r::text);
  v_r := public.create_withdrawal_reservation(v_creator, 50, 'fin-core-min');
  perform pg_temp.ok('below-minimum reservation refused',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'below_minimum', v_r::text);

  -- A valid full reservation of the entire spendable balance.
  v_r := public.create_withdrawal_reservation(v_creator, 1445.00, 'fin-core-w1');
  perform pg_temp.ok('full-balance reservation succeeds', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_w1 := (v_r ->> 'withdrawal_id')::uuid;

  -- Second attempt with a DIFFERENT key: spendable is now 0, so it must fail.
  -- This is the serialized-overspend guard (the in-lock re-check sees the first
  -- reservation's debit). It is what a second concurrent session would hit.
  v_r := public.create_withdrawal_reservation(v_creator, 1.00, 'fin-core-w2');
  perform pg_temp.ok('second reservation after full draw is refused (no overspend)',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'insufficient_balance', v_r::text);

  -- Idempotent replay of the first key returns the SAME withdrawal, no second debit.
  v_r := public.create_withdrawal_reservation(v_creator, 1445.00, 'fin-core-w1');
  perform pg_temp.ok('same-key replay returns the existing withdrawal',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'already_exists')::boolean is true
    and (v_r ->> 'withdrawal_id')::uuid = v_w1, v_r::text);

  select count(*) into v_debits from public.ledger_entries
    where creator_id = v_creator and type = 'withdrawal';
  perform pg_temp.ok('exactly ONE withdrawal debit after replay', v_debits = 1, 'debits=' || v_debits::text);
end $$;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;

-- ============================================================================
-- MANUAL two-session concurrency procedure (TRUE race) — identical to
-- manual_withdrawals_regression.sql. In one transaction you cannot open a second
-- session, so prove the lock here:
--   1. Two SQL sessions A and B on a ISOLATED (staging/local) DB.
--   2. Both: select public.create_withdrawal_reservation('<CREATOR>', <BALANCE>, 'race-a'/'race-b');
--      Start with the creator's full balance.
--   3. Submit in A (leave the txn OPEN), then in B.
--   4. Expected: one succeeds; the other BLOCKS on pg_advisory_xact_lock, then
--      returns insufficient_balance. Exactly one withdrawal + one debit exist.
-- ============================================================================
