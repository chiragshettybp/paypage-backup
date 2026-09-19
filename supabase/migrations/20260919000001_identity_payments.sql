-- ============================================================================
-- PayPage — Identity + Payments support (Phase 2/6 additions)
--
-- Adds: profile identity columns (phone, terms_accepted_at, payout_details),
-- username availability RPC, realtime publications, storage buckets + policies.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- profiles: identity columns
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists phone              text,
  add column if not exists terms_accepted_at  timestamptz,
  add column if not exists payout_details     jsonb not null default '{}'::jsonb;

comment on column public.profiles.phone is 'Contact phone. Collected at signup, never verified via OTP.';
comment on column public.profiles.terms_accepted_at is 'Timestamp of explicit Terms & Conditions acceptance at signup.';

-- ----------------------------------------------------------------------------
-- Signup profile creation: copy identity metadata (username, name, phone, terms)
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name, username, phone, terms_accepted_at)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    case
      when coalesce(new.raw_user_meta_data ->> 'accepted_terms', 'false') = 'true'
      then now()
      else null
    end
  );
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Username availability (for real-time checks during signup / username change).
-- Security definer so anonymous signup can check without exposing profiles.
-- ----------------------------------------------------------------------------
create or replace function public.username_available(p_username text, p_exclude_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_username text := lower(btrim(p_username));
  v_reserved text[] := array[
    'admin','support','paypage','help','dashboard','login','signup','register',
    'forgot-password','reset-password','onboarding','checkout','payment','payments',
    'terms','privacy','settings','account','auth','api','www','app','blog','docs',
    'status','search','home','creator','creators','store','cart','orders','bookings',
    'earnings','withdraw','withdrawals','profile','404','403','500'
  ];
begin
  -- format: 3-20 chars, starts with a letter, lowercase letters/digits/underscore, no double underscore
  if v_username is null or length(v_username) < 3 or length(v_username) > 20 then
    return jsonb_build_object('available', false, 'reason', 'length');
  end if;
  if v_username !~ '^[a-z][a-z0-9_]*$' then
    return jsonb_build_object('available', false, 'reason', 'format');
  end if;
  if v_username ~ '_$' or v_username ~ '__' then
    return jsonb_build_object('available', false, 'reason', 'format');
  end if;
  if v_username = any (v_reserved) then
    return jsonb_build_object('available', false, 'reason', 'reserved');
  end if;
  if exists (
    select 1 from public.profiles
    where username = v_username and (p_exclude_id is null or id <> p_exclude_id)
  ) then
    return jsonb_build_object('available', false, 'reason', 'taken');
  end if;
  return jsonb_build_object('available', true, 'reason', null);
end;
$$;

grant execute on function public.username_available(text, uuid) to anon, authenticated;
grant execute on function public.set_updated_at() to authenticated;

-- ----------------------------------------------------------------------------
-- Realtime publications (selective; RLS still applies to realtime streams)
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bookings') then
    alter publication supabase_realtime add table public.bookings;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'payments') then
    alter publication supabase_realtime add table public.payments;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'ledger_entries') then
    alter publication supabase_realtime add table public.ledger_entries;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'withdrawals') then
    alter publication supabase_realtime add table public.withdrawals;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Storage: buckets + policies
--   avatars        (public)  -> public profile photos
--   product-thumbnails (public) -> product cards
--   product-files  (private) -> digital product files, served only to buyers
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/png','image/jpeg','image/webp','image/gif']),
  ('product-thumbnails', 'product-thumbnails', true, 5242880, array['image/png','image/jpeg','image/webp','image/gif']),
  ('product-files', 'product-files', false, 104857600, null)
on conflict (id) do nothing;

-- avatars: public read
create policy "avatars_public_read"
  on storage.objects for select to public
  using (bucket_id = 'avatars');
-- avatars: owner uploads to their own folder
create policy "avatars_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- product-thumbnails: public read
create policy "thumbnails_public_read"
  on storage.objects for select to public
  using (bucket_id = 'product-thumbnails');
create policy "thumbnails_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-thumbnails' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "thumbnails_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-thumbnails' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "thumbnails_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-thumbnails' and (storage.foldername(name))[1] = auth.uid()::text);

-- product-files: private, owner manages; downloads for buyers happen through
-- signed URLs generated server-side (service role) after payment verification.
create policy "product_files_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "product_files_owner_read"
  on storage.objects for select to authenticated
  using (bucket_id = 'product-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "product_files_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "product_files_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-files' and (storage.foldername(name))[1] = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- Derived collaboration helpers
-- ----------------------------------------------------------------------------
-- Available balance for a creator id (used by withdrawal edge function).
create or replace function public.creator_balance(p_creator uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(amount), 0) from public.ledger_entries where creator_id = p_creator;
$$;

grant execute on function public.creator_balance(uuid) to authenticated, service_role;

-- Admin convenience: promote/revoke are admin-run SQL; keep a stable helper for UI.
create or replace function public.can_manage_platform()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin();
$$;

grant execute on function public.can_manage_platform() to authenticated;

commit;