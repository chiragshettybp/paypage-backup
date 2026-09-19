-- ============================================================================
-- PayPage — Initial Schema
-- Tables: profiles, products, sessions, session_slots, orders, bookings,
--         payments, ledger_entries, withdrawals, platform_settings
--
-- Roles: creator | admin  (stored on profiles.role)
-- Integrity: financial state is derived from ledger_entries (never free edits).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Extension
-- ----------------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  email              text not null,
  name               text not null default '',
  username           text unique,
  avatar_url         text,
  bio                text default '',
  social_links       jsonb not null default '{}'::jsonb,
  role               text not null default 'creator'
                       check (role in ('creator', 'admin')),
  is_suspended       boolean not null default false,
  storefront_visible boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.profiles is
  'Creator/Admin accounts. role in (creator, admin). There is no customer role.';

create index if not exists profiles_username_idx on public.profiles (username);
create index if not exists profiles_role_idx on public.profiles (role);

-- Keep updated_at fresh.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create a creator profile when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. products  (Digital Products)
-- ----------------------------------------------------------------------------
create table public.products (
  id            uuid primary key default gen_random_uuid(),
  creator_id    uuid not null references public.profiles (id) on delete cascade,
  title         text not null,
  description   text default '',
  price         numeric(12, 2) not null check (price >= 0),
  thumbnail_url text,
  file_path     text,
  status        text not null default 'draft'
                  check (status in ('draft', 'published', 'archived')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists products_creator_id_idx on public.products (creator_id);
create index if not exists products_status_idx on public.products (status);

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. sessions  (1:1 Sessions)
-- ----------------------------------------------------------------------------
create table public.sessions (
  id               uuid primary key default gen_random_uuid(),
  creator_id       uuid not null references public.profiles (id) on delete cascade,
  title            text not null,
  description      text default '',
  duration_minutes integer not null check (duration_minutes > 0),
  price            numeric(12, 2) not null check (price >= 0),
  status           text not null default 'inactive'
                     check (status in ('active', 'inactive', 'archived')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists sessions_creator_id_idx on public.sessions (creator_id);
create index if not exists sessions_status_idx on public.sessions (status);

create trigger sessions_set_updated_at
  before update on public.sessions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. session_slots
-- ----------------------------------------------------------------------------
create table public.session_slots (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  start_time timestamptz not null,
  end_time   timestamptz not null,
  status     text not null default 'available'
               check (status in ('available', 'reserved', 'booked', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint session_slots_time_order check (end_time > start_time)
);

create index if not exists session_slots_session_id_idx on public.session_slots (session_id);
create index if not exists session_slots_status_idx on public.session_slots (status);

-- ----------------------------------------------------------------------------
-- 5. orders  (Digital Product purchases)
-- ----------------------------------------------------------------------------
create table public.orders (
  id                   uuid primary key default gen_random_uuid(),
  product_id           uuid references public.products (id) on delete set null,
  seller_creator_id    uuid not null references public.profiles (id),
  buyer_creator_id     uuid references public.profiles (id),
  buyer_name           text not null,
  buyer_email          text not null,

  gross_amount         numeric(12, 2) not null check (gross_amount >= 0),
  commission_rate      numeric(5, 2),
  commission_amount    numeric(12, 2),
  transaction_fee_rate numeric(5, 2),
  transaction_fee_amount numeric(12, 2),
  creator_net_amount   numeric(12, 2),
  fee_config_version   integer not null default 1,

  status               text not null default 'pending'
                         check (status in ('pending', 'paid', 'failed', 'refunded')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

comment on table public.orders is
  'Fee rates/amounts are snapshotted at purchase time so later setting changes never rewrite history.';

create index if not exists orders_seller_creator_id_idx on public.orders (seller_creator_id);
create index if not exists orders_buyer_creator_id_idx on public.orders (buyer_creator_id);
create index if not exists orders_status_idx on public.orders (status);

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. bookings  (1:1 Session purchases)
-- ----------------------------------------------------------------------------
create table public.bookings (
  id                   uuid primary key default gen_random_uuid(),
  session_id           uuid references public.sessions (id) on delete set null,
  slot_id              uuid references public.session_slots (id) on delete set null,
  seller_creator_id    uuid not null references public.profiles (id),
  buyer_creator_id     uuid references public.profiles (id),
  buyer_name           text not null,
  buyer_email          text not null,

  gross_amount         numeric(12, 2) not null check (gross_amount >= 0),
  commission_rate      numeric(5, 2),
  commission_amount    numeric(12, 2),
  transaction_fee_rate numeric(5, 2),
  transaction_fee_amount numeric(12, 2),
  creator_net_amount   numeric(12, 2),
  fee_config_version   integer not null default 1,

  status               text not null default 'pending'
                         check (status in ('pending', 'confirmed', 'completed', 'cancelled', 'failed')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

comment on table public.bookings is
  'Fee rates/amounts are snapshotted at purchase time. Slot status is the concurrency guard.';

create index if not exists bookings_seller_creator_id_idx on public.bookings (seller_creator_id);
create index if not exists bookings_buyer_creator_id_idx on public.bookings (buyer_creator_id);
create index if not exists bookings_slot_id_idx on public.bookings (slot_id);
create index if not exists bookings_status_idx on public.bookings (status);

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. payments  (Razorpay payments)
-- ----------------------------------------------------------------------------
create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  reference_type   text not null check (reference_type in ('order', 'booking')),
  reference_id     uuid not null,
  seller_creator_id uuid not null references public.profiles (id),
  razorpay_order_id   text,
  razorpay_payment_id text,
  amount           numeric(12, 2) not null check (amount >= 0),
  currency         text not null default 'INR',
  status           text not null default 'created'
                     check (status in ('created', 'pending', 'authorized', 'captured', 'failed', 'refunded')),
  verified_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists payments_reference_idx on public.payments (reference_type, reference_id);
create index if not exists payments_seller_creator_id_idx on public.payments (seller_creator_id);
create index if not exists payments_razorpay_order_id_idx on public.payments (razorpay_order_id);

create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. ledger_entries  (financial source of truth for creator balances)
-- ----------------------------------------------------------------------------
create table public.ledger_entries (
  id             uuid primary key default gen_random_uuid(),
  creator_id     uuid not null references public.profiles (id) on delete cascade,
  type           text not null
                   check (type in ('sale', 'withdrawal', 'withdrawal_reversal', 'adjustment')),
  amount         numeric(12, 2) not null,
  reference_type text,
  reference_id   uuid,
  balance_before numeric(12, 2) not null default 0,
  balance_after  numeric(12, 2) not null default 0,
  created_at     timestamptz not null default now()
);

comment on table public.ledger_entries is
  'Immutable, append-only financial log. Never edit rows; add a reversal entry instead.';

create index if not exists ledger_entries_creator_id_idx on public.ledger_entries (creator_id);
create index if not exists ledger_entries_creator_created_idx on public.ledger_entries (creator_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 9. withdrawals
-- ----------------------------------------------------------------------------
create table public.withdrawals (
  id                uuid primary key default gen_random_uuid(),
  creator_id        uuid not null references public.profiles (id) on delete cascade,
  amount            numeric(12, 2) not null check (amount > 0),
  status            text not null default 'pending'
                      check (status in ('pending', 'processing', 'completed', 'failed')),
  razorpay_payout_id text,
  failure_reason    text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  completed_at      timestamptz
);

create index if not exists withdrawals_creator_id_idx on public.withdrawals (creator_id);
create index if not exists withdrawals_status_idx on public.withdrawals (status);

create trigger withdrawals_set_updated_at
  before update on public.withdrawals
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. platform_settings  (dynamic fees — the single source of truth)
-- ----------------------------------------------------------------------------
create table public.platform_settings (
  id                  integer primary key default 1 check (id = 1),
  commission_rate     numeric(5, 2) not null default 8,
  transaction_fee_rate numeric(5, 2) not null default 3,
  currency            text not null default 'INR',
  updated_by          uuid references public.profiles (id),
  updated_at          timestamptz not null default now()
);

comment on table public.platform_settings is
  'Single-row config. commission_rate / transaction_fee_rate are the ONLY source of fee values.';

create trigger platform_settings_set_updated_at
  before update on public.platform_settings
  for each row execute function public.set_updated_at();

-- Seed the canonical fee configuration.
insert into public.platform_settings (id, commission_rate, transaction_fee_rate, currency)
values (1, 8, 3, 'INR')
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- Public storefront view (safe columns only)
-- ----------------------------------------------------------------------------
create or replace view public.profile_storefront
with (security_invoker = false) as
select
  id, username, name, avatar_url, bio, social_links, storefront_visible
from public.profiles
where role = 'creator' and is_suspended = false;

-- ----------------------------------------------------------------------------
-- Role helpers
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.products        enable row level security;
alter table public.sessions        enable row level security;
alter table public.session_slots   enable row level security;
alter table public.orders          enable row level security;
alter table public.bookings        enable row level security;
alter table public.payments        enable row level security;
alter table public.ledger_entries  enable row level security;
alter table public.withdrawals     enable row level security;
alter table public.platform_settings enable row level security;

-- --- profiles ---------------------------------------------------------------
create policy "profiles_own_read"
  on public.profiles for select to authenticated
  using (auth.uid() = id or public.is_admin());

create policy "profiles_own_update"
  on public.profiles for update to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (
    (public.is_admin() and role is not null)
    or
    (auth.uid() = id and role = (select p.role from public.profiles p where p.id = auth.uid()))
  );

create policy "profiles_admin_insert"
  on public.profiles for insert to authenticated
  with check (public.is_admin());

create policy "profiles_admin_delete"
  on public.profiles for delete to authenticated
  using (public.is_admin());

-- --- products ---------------------------------------------------------------
create policy "products_public_read"
  on public.products for select to anon, authenticated
  using (
    status = 'published'
    and exists (
      select 1 from public.profiles p
      where p.id = creator_id
        and p.role = 'creator'
        and p.is_suspended = false
        and p.storefront_visible = true
    )
  );

create policy "products_creator_read_own"
  on public.products for select to authenticated
  using (creator_id = auth.uid());

create policy "products_creator_insert_own"
  on public.products for insert to authenticated
  with check (creator_id = auth.uid());

create policy "products_creator_update_own"
  on public.products for update to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy "products_creator_delete_own"
  on public.products for delete to authenticated
  using (creator_id = auth.uid());

create policy "products_admin_all"
  on public.products for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- sessions ---------------------------------------------------------------
create policy "sessions_public_read"
  on public.sessions for select to anon, authenticated
  using (
    status = 'active'
    and exists (
      select 1 from public.profiles p
      where p.id = creator_id
        and p.role = 'creator'
        and p.is_suspended = false
        and p.storefront_visible = true
    )
  );

create policy "sessions_creator_read_own"
  on public.sessions for select to authenticated
  using (creator_id = auth.uid());

create policy "sessions_creator_insert_own"
  on public.sessions for insert to authenticated
  with check (creator_id = auth.uid());

create policy "sessions_creator_update_own"
  on public.sessions for update to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy "sessions_creator_delete_own"
  on public.sessions for delete to authenticated
  using (creator_id = auth.uid());

create policy "sessions_admin_all"
  on public.sessions for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- session_slots ----------------------------------------------------------
create policy "session_slots_public_read"
  on public.session_slots for select to anon, authenticated
  using (
    status = 'available'
    and exists (
      select 1 from public.sessions s
      join public.profiles p on p.id = s.creator_id
      where s.id = session_id
        and s.status = 'active'
        and p.is_suspended = false
        and p.storefront_visible = true
    )
  );

create policy "session_slots_creator_read_own"
  on public.session_slots for select to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.creator_id = auth.uid()
    )
  );

create policy "session_slots_creator_insert_own"
  on public.session_slots for insert to authenticated
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.creator_id = auth.uid()
    )
  );

create policy "session_slots_creator_update_own"
  on public.session_slots for update to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.creator_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.creator_id = auth.uid()
    )
  );

create policy "session_slots_creator_delete_own"
  on public.session_slots for delete to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.creator_id = auth.uid()
    )
  );

create policy "session_slots_admin_all"
  on public.session_slots for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- orders -----------------------------------------------------------------
create policy "orders_read_creator"
  on public.orders for select to authenticated
  using (seller_creator_id = auth.uid() or buyer_creator_id = auth.uid());

create policy "orders_insert_admin_only"
  on public.orders for insert to authenticated
  with check (public.is_admin());

create policy "orders_admin_all"
  on public.orders for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- bookings ---------------------------------------------------------------
create policy "bookings_read_creator"
  on public.bookings for select to authenticated
  using (seller_creator_id = auth.uid() or buyer_creator_id = auth.uid());

create policy "bookings_insert_admin_only"
  on public.bookings for insert to authenticated
  with check (public.is_admin());

create policy "bookings_admin_all"
  on public.bookings for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- payments ---------------------------------------------------------------
create policy "payments_read_creator"
  on public.payments for select to authenticated
  using (seller_creator_id = auth.uid());

create policy "payments_admin_all"
  on public.payments for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- ledger_entries ---------------------------------------------------------
create policy "ledger_entries_read_own"
  on public.ledger_entries for select to authenticated
  using (creator_id = auth.uid());

create policy "ledger_entries_admin_all"
  on public.ledger_entries for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- withdrawals ------------------------------------------------------------
create policy "withdrawals_read_own"
  on public.withdrawals for select to authenticated
  using (creator_id = auth.uid());

create policy "withdrawals_creator_create"
  on public.withdrawals for insert to authenticated
  with check (
    creator_id = auth.uid()
    and status = 'pending'
    and public.is_admin() is false
  );

create policy "withdrawals_admin_all"
  on public.withdrawals for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- --- platform_settings ------------------------------------------------------
create policy "platform_settings_read"
  on public.platform_settings for select to anon, authenticated
  using (true);

create policy "platform_settings_admin_write"
  on public.platform_settings for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- Grants
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select on public.profile_storefront to anon, authenticated;

grant select on public.products, public.sessions, public.session_slots to anon, authenticated;
grant insert, update, delete on public.products, public.sessions, public.session_slots to authenticated;

grant select, update on public.profiles to authenticated;

grant select, insert on public.orders, public.bookings to authenticated;
grant select on public.payments to authenticated;
grant select on public.ledger_entries to authenticated;
grant select, insert on public.withdrawals to authenticated;

grant select on public.platform_settings to anon, authenticated;
grant insert, update, delete on public.platform_settings to authenticated;

grant all on public.profiles, public.products, public.sessions, public.session_slots,
  public.orders, public.bookings, public.payments, public.ledger_entries,
  public.withdrawals, public.platform_settings to service_role;

commit;