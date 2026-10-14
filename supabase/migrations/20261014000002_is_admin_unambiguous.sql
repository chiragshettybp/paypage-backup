-- ========================================================================
-- Repair: public.is_admin() ambiguity ("function public.is_admin() is not
-- unique", SQLSTATE 42725)
--
-- 20261014000000 added an is_admin(uid uuid DEFAULT auth.uid()) overload.
-- A defaulted parameter makes the overload callable with ZERO arguments,
-- so every pre-existing zero-arg call site (dozens of RLS policies and
-- admin RPCs across profiles, orders, finance, catalogue, themes, autodm,
-- …) became ambiguous and started failing — taking down the admin
-- overview, sessions catalogue, withdrawals, alerts, and every other
-- is_admin()-gated surface.
--
-- PostgreSQL forbids removing a parameter default via CREATE OR REPLACE
-- (42P13), so the overload is dropped and recreated without the default.
-- The drop cascades to the 12 support policies that reference the
-- overload; they are recreated identically below. Zero-arg callers are
-- untouched and resolve to the canonical zero-arg is_admin() exactly as
-- before; support policies keep passing auth.uid() explicitly, preserving
-- the stricter not-suspended check for support admin paths. No data change.
-- ========================================================================

begin;

-- Drops the overload, its execute grant, and the 12 dependent policies.
drop function public.is_admin(uuid) cascade;

create function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from profiles where id = uid and role = 'admin' and is_suspended = false);
$$;

grant execute on function public.is_admin(uuid) to anon, authenticated;

-- Recreate the cascaded policies identically (USING / WITH CHECK call the
-- overload with an explicit argument, so they were and remain unambiguous).
create policy support_categories_admin_all on public.support_categories for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_suggested_questions_admin_all on public.support_suggested_questions for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_macros_read on public.support_macros for select to authenticated using (public.is_admin(auth.uid()));
create policy support_macros_admin_all on public.support_macros for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_faq_read on public.support_faq_articles for select to authenticated using (is_published or public.is_admin(auth.uid()));
create policy support_faq_admin_all on public.support_faq_articles for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_settings_admin_all on public.support_settings for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_tickets_admin_all on public.support_tickets for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_messages_admin_all on public.support_messages for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_attachments_admin_all on public.support_attachments for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_ticket_events_admin_all on public.support_ticket_events for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy support_ticket_read_states_admin_read on public.support_ticket_read_states for select to authenticated using (public.is_admin(auth.uid()));

-- No is_admin overload may ever be callable with zero arguments again.
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'is_admin' and p.pronargdefaults > 0
  ) then
    raise exception 'is_admin overload with default parameters still present';
  end if;
end $$;

commit;
