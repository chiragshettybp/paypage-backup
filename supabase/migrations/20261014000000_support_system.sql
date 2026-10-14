-- ========================================================================
-- Support System Migration
-- Complete support ticketing system for creators and admins
-- ========================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Support Categories
-- ----------------------------------------------------------------------------
create table if not exists public.support_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  icon text,
  is_active boolean not null default true,
  display_order int default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_categories_active_idx on public.support_categories (is_active, display_order);

create trigger support_categories_set_updated_at
  before update on public.support_categories
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Support Suggested Questions
-- ----------------------------------------------------------------------------
create table if not exists public.support_suggested_questions (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.support_categories (id) on delete cascade,
  question text not null,
  suggested_subject text,
  suggested_message text,
  display_order int default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_suggested_questions_category_idx on public.support_suggested_questions (category_id, is_active, display_order);

create trigger support_suggested_questions_set_updated_at
  before update on public.support_suggested_questions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Support Tickets
-- ----------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.support_categories (id) on delete set null,
  subject text not null,
  description text not null,
  status text not null default 'new' check (status in ('new','open','in_progress','waiting_for_support','waiting_for_creator','resolved','closed')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  assigned_agent_id uuid references public.profiles (id) on delete set null,
  assigned_team_id uuid,
  related_ticket_id uuid references public.support_tickets (id) on delete set null,
  related_order_id uuid references public.orders (id) on delete set null,
  related_transaction_id uuid references public.ledger_entries (id) on delete set null,
  last_message_at timestamptz,
  first_response_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  sla_due_at timestamptz,
  is_spam boolean default false,
  is_merged boolean default false,
  merged_into_id uuid references public.support_tickets (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_creator_id_idx on public.support_tickets (creator_id, created_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets (status);
create index if not exists support_tickets_priority_idx on public.support_tickets (priority desc);
create index if not exists support_tickets_assigned_agent_idx on public.support_tickets (assigned_agent_id);
create index if not exists support_tickets_last_message_idx on public.support_tickets (last_message_at desc);

create trigger support_tickets_set_updated_at
  before update on public.support_tickets
  for each row execute function public.set_updated_at();

-- Function to generate ticket number.
-- SECURITY DEFINER so numbering is global: with plain invoker rights the
-- internal max() scan would be RLS-filtered to the caller's own tickets and
-- two creators could compute the same number (unique violation). The
-- transaction-scoped advisory lock serialises concurrent inserts.
create or replace function public.generate_support_ticket_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  next_num bigint;
begin
  perform pg_advisory_xact_lock(8100140001);
  select coalesce(max(regexp_replace(ticket_number, '[^0-9]', '', 'g')::bigint), 0) + 1
    into next_num from support_tickets;
  return 'SUP-' || lpad(next_num::text, 5, '0');
end;
$$;

create or replace function public.set_support_ticket_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.ticket_number is null or new.ticket_number = '' then
    new.ticket_number := generate_support_ticket_number();
  end if;
  return new;
end;
$$;

create trigger support_tickets_set_ticket_number
  before insert on public.support_tickets
  for each row execute function public.set_support_ticket_number();

-- ----------------------------------------------------------------------------
-- 4. Support Messages
-- ----------------------------------------------------------------------------
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  sender_role text check (sender_role in ('creator','admin','system')),
  message_type text not null default 'public' check (message_type in ('public','internal_note','system_event')),
  body text not null,
  client_message_id text,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_messages_ticket_id_idx on public.support_messages (ticket_id, created_at);
create index if not exists support_messages_sender_id_idx on public.support_messages (sender_id);

create trigger support_messages_set_updated_at
  before update on public.support_messages
  for each row execute function public.set_updated_at();

-- Function to update last_message_at on new message.
-- SECURITY DEFINER: the trigger maintains derived ticket state on every
-- message insert. With invoker rights the UPDATE would be RLS-checked
-- against the sender (creators hold no UPDATE grant path for resolved /
-- closed rows), which would roll back legitimate message inserts.
create or replace function public.update_ticket_last_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.support_tickets
    set last_message_at = now(),
        status = case when status = 'resolved' then 'open' when status = 'closed' then 'open' else status end
  where id = new.ticket_id;
  return new;
end;
$$;

create trigger support_messages_update_last_message
  after insert on public.support_messages
  for each row execute function public.update_ticket_last_message();

-- ----------------------------------------------------------------------------
-- 5. Support Attachments
-- ----------------------------------------------------------------------------
create table if not exists public.support_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  message_id uuid references public.support_messages (id) on delete set null,
  uploaded_by uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null,
  original_filename text not null,
  mime_type text not null,
  file_size bigint not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists support_attachments_ticket_id_idx on public.support_attachments (ticket_id);
create index if not exists support_attachments_message_id_idx on public.support_attachments (message_id);

-- ----------------------------------------------------------------------------
-- 6. Support Ticket Events
-- ----------------------------------------------------------------------------
create table if not exists public.support_ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  details jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists support_ticket_events_ticket_id_idx on public.support_ticket_events (ticket_id, created_at);

-- ----------------------------------------------------------------------------
-- 7. Support Read States
-- ----------------------------------------------------------------------------
create table if not exists public.support_ticket_read_states (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  unique (ticket_id, user_id)
);

create index if not exists support_ticket_read_states_user_idx on public.support_ticket_read_states (user_id);

-- ----------------------------------------------------------------------------
-- 8. Support Macros
-- ----------------------------------------------------------------------------
create table if not exists public.support_macros (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  content text not null,
  category text,
  is_active boolean not null default true,
  display_order int default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger support_macros_set_updated_at
  before update on public.support_macros
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. Support FAQ Articles
-- ----------------------------------------------------------------------------
create table if not exists public.support_faq_articles (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text,
  is_published boolean not null default false,
  display_order int default 0,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_faq_articles_published_idx on public.support_faq_articles (is_published, display_order);

create trigger support_faq_articles_set_updated_at
  before update on public.support_faq_articles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. Support Settings
-- ----------------------------------------------------------------------------
create table if not exists public.support_settings (
  id int primary key default 1,
  allow_new_tickets boolean default true,
  default_priority text default 'normal' check (default_priority in ('low','normal','high','urgent')),
  attachment_max_size_mb int default 10,
  attachment_allowed_types text[] default ARRAY['image/png','image/jpeg','image/webp','application/pdf','text/plain','text/csv'],
  require_email_verification boolean default true,
  creator_can_reopen boolean default true,
  auto_close_resolved_days int default 14,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger support_settings_set_updated_at
  before update on public.support_settings
  for each row execute function public.set_updated_at();

-- Insert default settings
insert into public.support_settings (id) values (1) on conflict (id) do nothing;

-- Seed initial categories
insert into public.support_categories (name, description, icon, display_order) values
  ('Account & Login', 'Issues with login, password reset, or account access', 'User', 1),
  ('Profile & Customization', 'Profile setup, username, avatar, and customization', 'UserCircle', 2),
  ('Payments & Transactions', 'Payment issues, failed transactions, or billing', 'CreditCard', 3),
  ('Payouts & Withdrawals', 'Withdrawal issues, payout status, or bank details', 'Banknote', 4),
  ('Earnings & Revenue', 'Earnings reports, calculations, or discrepancies', 'TrendingUp', 5),
  ('Auto DM', 'Auto DM setup, access, or functionality', 'MessageCircle', 6),
  ('Clipping & Campaigns', 'Clip campaigns, submissions, and rewards', 'Video', 7),
  ('Products & Digital Downloads', 'Products, files, or delivery issues', 'Package', 8),
  ('Technical Issue / Bug', 'Bugs, errors, or technical problems', 'AlertTriangle', 9),
  ('Feature Request', 'Suggestions for new features or improvements', 'Lightbulb', 10),
  ('Other', 'General questions or other issues', 'HelpCircle', 11)
on conflict (name) do nothing;

-- ----------------------------------------------------------------------------
-- 11. RLS Policies
-- ----------------------------------------------------------------------------

alter table public.support_categories enable row level security;
alter table public.support_suggested_questions enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_attachments enable row level security;
alter table public.support_ticket_events enable row level security;
alter table public.support_ticket_read_states enable row level security;
alter table public.support_macros enable row level security;
alter table public.support_faq_articles enable row level security;
alter table public.support_settings enable row level security;

-- Helper function for admin check (uid overload of the zero-arg
-- public.is_admin() from the init migration; additionally requires the
-- admin to not be suspended).
create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from profiles where id = uid and role = 'admin' and is_suspended = false);
$$;

grant execute on function public.is_admin(uuid) to anon, authenticated;

-- RLS Policies

-- Categories & Questions: readable by authenticated users, writable by admins
create policy support_categories_read on public.support_categories for select to authenticated using (true);
create policy support_categories_admin_all on public.support_categories for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy support_suggested_questions_read on public.support_suggested_questions for select to authenticated using (true);
create policy support_suggested_questions_admin_all on public.support_suggested_questions for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy support_macros_read on public.support_macros for select to authenticated using (public.is_admin(auth.uid()));
create policy support_macros_admin_all on public.support_macros for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy support_faq_read on public.support_faq_articles for select to authenticated using (is_published or public.is_admin(auth.uid()));
create policy support_faq_admin_all on public.support_faq_articles for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy support_settings_read on public.support_settings for select to authenticated using (true);
create policy support_settings_admin_all on public.support_settings for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Tickets: creators see their own, admins see all
create policy support_tickets_creator_read on public.support_tickets for select to authenticated using (creator_id = auth.uid());
create policy support_tickets_creator_insert on public.support_tickets for insert to authenticated with check (creator_id = auth.uid());
create policy support_tickets_creator_update on public.support_tickets for update to authenticated using (creator_id = auth.uid() and status in ('new','open','in_progress','waiting_for_creator')) with check (creator_id = auth.uid());
create policy support_tickets_admin_all on public.support_tickets for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Messages: creators see their own ticket messages (public + system), admins see all; internal notes only admins
create policy support_messages_creator_read on public.support_messages for select to authenticated using (
  exists (select 1 from support_tickets t where t.id = ticket_id and t.creator_id = auth.uid()) and (message_type in ('public','system_event'))
);
create policy support_messages_creator_insert on public.support_messages for insert to authenticated with check (
  exists (select 1 from support_tickets t where t.id = ticket_id and t.creator_id = auth.uid()) and message_type = 'public' and sender_id = auth.uid()
);
create policy support_messages_admin_all on public.support_messages for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Attachments
create policy support_attachments_creator_read on public.support_attachments for select to authenticated using (
  exists (select 1 from support_tickets t where t.id = ticket_id and t.creator_id = auth.uid())
);
create policy support_attachments_creator_insert on public.support_attachments for insert to authenticated with check (
  exists (select 1 from support_tickets t where t.id = ticket_id and t.creator_id = auth.uid()) and uploaded_by = auth.uid()
);
create policy support_attachments_admin_all on public.support_attachments for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Events: creators can read events for their tickets, admins all
create policy support_ticket_events_creator_read on public.support_ticket_events for select to authenticated using (
  exists (select 1 from support_tickets t where t.id = ticket_id and t.creator_id = auth.uid())
);
create policy support_ticket_events_admin_all on public.support_ticket_events for all to authenticated using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Read states
create policy support_ticket_read_states_creator_all on public.support_ticket_read_states for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy support_ticket_read_states_admin_read on public.support_ticket_read_states for select to authenticated using (public.is_admin(auth.uid()));

-- ----------------------------------------------------------------------------
-- 12. Grants (RLS is the enforcer; without these every support query fails
-- with "permission denied", including legitimate creator reads)
-- ----------------------------------------------------------------------------
-- No anon grants: support data is never publicly readable.
grant select, insert, update, delete on public.support_categories to authenticated;
grant select, insert, update, delete on public.support_suggested_questions to authenticated;
grant select, insert, update, delete on public.support_tickets to authenticated;
grant select, insert, update, delete on public.support_messages to authenticated;
grant select, insert, update, delete on public.support_attachments to authenticated;
grant select, insert, update, delete on public.support_ticket_events to authenticated;
grant select, insert, update, delete on public.support_ticket_read_states to authenticated;
grant select, insert, update, delete on public.support_macros to authenticated;
grant select, insert, update, delete on public.support_faq_articles to authenticated;
grant select, insert, update, delete on public.support_settings to authenticated;

grant all on public.support_categories to service_role;
grant all on public.support_suggested_questions to service_role;
grant all on public.support_tickets to service_role;
grant all on public.support_messages to service_role;
grant all on public.support_attachments to service_role;
grant all on public.support_ticket_events to service_role;
grant all on public.support_ticket_read_states to service_role;
grant all on public.support_macros to service_role;
grant all on public.support_faq_articles to service_role;
grant all on public.support_settings to service_role;

-- ----------------------------------------------------------------------------
-- 13. Realtime (ticket list + conversation updates)
-- ----------------------------------------------------------------------------
alter publication supabase_realtime add table public.support_tickets;
alter publication supabase_realtime add table public.support_messages;

commit;
