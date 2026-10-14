-- ========================================================================
-- Support hardening (audit P0 fixes) — additive, no policy renames.
--
-- Fixes verified against live code (see migration comments):
--  1. Sender-role forgery: creators could insert a message with
--     sender_role='admin' (support_messages_creator_insert only checked
--     sender_id + message_type). The policy is recreated under the SAME
--     name with an added sender_role='creator' requirement. The 24 named
--     policies from 20261014000000/02 are preserved verbatim otherwise.
--  2. Creator ticket escalation: support_tickets_creator_update allowed a
--     creator to change status/priority/assigned_agent_id/ticket_number/
--     creator_id etc (WITH CHECK only pinned creator_id). New BEFORE
--     UPDATE guard restricts non-admin writes to
--     subject/description/category_id; admins bypass via is_admin().
--     Nested trigger maintenance (update_ticket_last_message stamping
--     last_message_at after a legitimate message insert) bypasses via
--     pg_trigger_depth() > 1, which callers cannot forge.
--  3. update_ticket_last_message() fired on EVERY message type (internal
--     notes bumped creator-visible activity and reopened resolved/closed
--     tickets) and reopened unconditionally. Rewritten: public messages
--     only; resolved/closed reopen to open only when the sender is an
--     admin or support_settings.creator_can_reopen is true; the first
--     admin public reply stamps first_response_at. Behaviour relied on by
--     supabase/tests/support_regression.sql (creator public reply reopens
--     a resolved ticket with the default settings row) is preserved.
--  4. resolved_at/closed_at were never maintained (admin status changes
--     left them NULL). New BEFORE trigger stamps/clears them on status
--     transitions.
--  5. support_ticket_events was write-only-via-admin and never populated
--     (no trigger, no API writes): the admin "ticket history" was always
--     empty. New AFTER trigger logs ticket.created / status / priority /
--     assignment / category changes (SECURITY DEFINER so creator inserts
--     can log; there is intentionally no creator insert policy).
--  6. Duplicate submits could double-insert messages (no idempotency).
--     Partial unique index on (ticket_id, client_message_id).
--  7. Attachments had no bucket, no storage policies, no server-side
--     validation. Adds private bucket `support-attachments` (path
--     convention <uploader_id>/<ticket_id>/<file>, owner-folder or admin
--     policies mirroring product-files) plus a BEFORE INSERT validator
--     that enforces support_settings size/type limits and refuses rows
--     for soft-deleted tickets.
--  8. sla_due_at was never set. BEFORE INSERT default from priority
--     (urgent 4h / high 24h / normal 72h / low 7d, calendar hours —
--     business-hours support is a documented P2 follow-up).
--  9. Seeds: suggested questions for the key categories (the table was
--     empty, so the create flow could never show suggestions) and two
--     strictly-accurate published FAQs about using support itself.
-- ========================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Close sender-role forgery (same policy name, stricter check)
-- ----------------------------------------------------------------------------
drop policy if exists support_messages_creator_insert on public.support_messages;

create policy support_messages_creator_insert on public.support_messages for insert to authenticated with check (
  exists (select 1 from support_tickets t where t.id = ticket_id and t.creator_id = auth.uid())
  and message_type = 'public'
  and sender_id = auth.uid()
  and sender_role = 'creator'
);

-- ----------------------------------------------------------------------------
-- 2. Creator ticket field guard (non-admins: subject/description/category only)
-- ----------------------------------------------------------------------------
create or replace function public.support_tickets_guard_creator_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Nested writes (depth > 1) come from the ticket-maintenance triggers
  -- themselves (e.g. update_ticket_last_message stamping last_message_at
  -- after a legitimate message insert). Depth is server-side and cannot be
  -- forged by a caller, unlike a session flag. Direct writes run at depth 1.
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  if public.is_admin(auth.uid()) then
    return new;
  end if;
  if new.ticket_number is distinct from old.ticket_number
    or new.creator_id is distinct from old.creator_id
    or new.status is distinct from old.status
    or new.priority is distinct from old.priority
    or new.assigned_agent_id is distinct from old.assigned_agent_id
    or new.assigned_team_id is distinct from old.assigned_team_id
    or new.related_ticket_id is distinct from old.related_ticket_id
    or new.related_order_id is distinct from old.related_order_id
    or new.related_transaction_id is distinct from old.related_transaction_id
    or new.last_message_at is distinct from old.last_message_at
    or new.first_response_at is distinct from old.first_response_at
    or new.resolved_at is distinct from old.resolved_at
    or new.closed_at is distinct from old.closed_at
    or new.sla_due_at is distinct from old.sla_due_at
    or new.is_spam is distinct from old.is_spam
    or new.is_merged is distinct from old.is_merged
    or new.merged_into_id is distinct from old.merged_into_id
    or new.deleted_at is distinct from old.deleted_at
    or new.created_at is distinct from old.created_at then
    raise exception 'support: creators may only edit subject, description and category' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists support_tickets_guard_creator_fields on public.support_tickets;

create trigger support_tickets_guard_creator_fields
  before update on public.support_tickets
  for each row execute function public.support_tickets_guard_creator_fields();

-- ----------------------------------------------------------------------------
-- 3. last-message trigger: public messages only, policy-aware reopen,
--    first admin response stamp
-- ----------------------------------------------------------------------------
create or replace function public.update_ticket_last_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_can_reopen boolean := true;
  v_is_admin boolean := false;
begin
  -- Internal notes and system events are admin-side bookkeeping: they must
  -- never move creator-visible activity or reopen a settled ticket.
  if new.message_type is distinct from 'public' then
    return new;
  end if;

  select coalesce(creator_can_reopen, true) into v_can_reopen
  from public.support_settings where id = 1;

  v_is_admin := public.is_admin(new.sender_id);

  update public.support_tickets
     set last_message_at = now(),
         first_response_at = coalesce(
           first_response_at,
           case when v_is_admin then now() else null end
         ),
         status = case
           when status in ('resolved', 'closed') and (v_is_admin or v_can_reopen) then 'open'
           else status
         end
   where id = new.ticket_id;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Status timestamps (resolved_at / closed_at maintained on transitions)
-- ----------------------------------------------------------------------------
create or replace function public.support_ticket_status_timestamps()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'resolved' then
      new.resolved_at := coalesce(new.resolved_at, now());
    elsif old.status = 'resolved' then
      new.resolved_at := null;
    end if;
    if new.status = 'closed' then
      new.closed_at := coalesce(new.closed_at, now());
    elsif old.status = 'closed' then
      new.closed_at := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists support_ticket_status_timestamps on public.support_tickets;

create trigger support_ticket_status_timestamps
  before update on public.support_tickets
  for each row execute function public.support_ticket_status_timestamps();

-- ----------------------------------------------------------------------------
-- 5. Audit trail: log lifecycle changes into support_ticket_events
-- ----------------------------------------------------------------------------
create or replace function public.support_ticket_log_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if TG_OP = 'INSERT' then
    insert into public.support_ticket_events (ticket_id, actor_id, action, details)
    values (new.id, v_actor, 'ticket.created',
      jsonb_build_object('ticket_number', new.ticket_number, 'category_id', new.category_id, 'priority', new.priority));
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.support_ticket_events (ticket_id, actor_id, action, details)
    values (new.id, v_actor, 'ticket.status_changed',
      jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if new.priority is distinct from old.priority then
    insert into public.support_ticket_events (ticket_id, actor_id, action, details)
    values (new.id, v_actor, 'ticket.priority_changed',
      jsonb_build_object('from', old.priority, 'to', new.priority));
  end if;
  if new.assigned_agent_id is distinct from old.assigned_agent_id then
    insert into public.support_ticket_events (ticket_id, actor_id, action, details)
    values (new.id, v_actor, 'ticket.assigned',
      jsonb_build_object('from', old.assigned_agent_id, 'to', new.assigned_agent_id));
  end if;
  if new.category_id is distinct from old.category_id then
    insert into public.support_ticket_events (ticket_id, actor_id, action, details)
    values (new.id, v_actor, 'ticket.category_changed',
      jsonb_build_object('from', old.category_id, 'to', new.category_id));
  end if;
  if new.deleted_at is distinct from old.deleted_at then
    insert into public.support_ticket_events (ticket_id, actor_id, action, details)
    values (new.id, v_actor,
      case when new.deleted_at is null then 'ticket.restored' else 'ticket.deleted' end,
      jsonb_build_object('is_spam', new.is_spam));
  end if;
  return new;
end;
$$;

drop trigger if exists support_ticket_log_event on public.support_tickets;

create trigger support_ticket_log_event
  after insert or update on public.support_tickets
  for each row execute function public.support_ticket_log_event();

-- ----------------------------------------------------------------------------
-- 6. Message idempotency (client_message_id scoped per ticket)
-- ----------------------------------------------------------------------------
create unique index if not exists support_messages_ticket_client_uidx
  on public.support_messages (ticket_id, client_message_id)
  where client_message_id is not null;

-- ----------------------------------------------------------------------------
-- 7a. Private attachments bucket + owner-or-admin storage policies
-- Path convention enforced client-side: <uploader_id>/<ticket_id>/<file>.
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-attachments', 'support-attachments', false, 10485760, null)
on conflict (id) do nothing;

drop policy if exists "support_attachments_owner_insert" on storage.objects;
create policy "support_attachments_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'support-attachments'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin(auth.uid())));

drop policy if exists "support_attachments_owner_read" on storage.objects;
create policy "support_attachments_owner_read"
  on storage.objects for select to authenticated
  using (bucket_id = 'support-attachments'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin(auth.uid())));

drop policy if exists "support_attachments_owner_update" on storage.objects;
create policy "support_attachments_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'support-attachments'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin(auth.uid())));

drop policy if exists "support_attachments_owner_delete" on storage.objects;
create policy "support_attachments_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'support-attachments'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin(auth.uid())));

-- ----------------------------------------------------------------------------
-- 7b. Server-side attachment validation (size/type vs settings, live ticket)
-- ----------------------------------------------------------------------------
create or replace function public.support_attachments_validate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_mb int := 10;
  v_allowed text[] := array['image/png','image/jpeg','image/webp','application/pdf','text/plain','text/csv'];
  v_deleted timestamptz;
begin
  select attachment_max_size_mb, attachment_allowed_types
    into v_max_mb, v_allowed
    from public.support_settings where id = 1;

  if new.file_size > coalesce(v_max_mb, 10) * 1024 * 1024 then
    raise exception 'support: attachment exceeds the configured size limit' using errcode = '23514';
  end if;
  if not (new.mime_type = any (coalesce(v_allowed, array['image/png']))) then
    raise exception 'support: attachment type is not allowed' using errcode = '23514';
  end if;

  select deleted_at into v_deleted from public.support_tickets where id = new.ticket_id;
  if v_deleted is not null then
    raise exception 'support: ticket is deleted' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists support_attachments_validate on public.support_attachments;

create trigger support_attachments_validate
  before insert on public.support_attachments
  for each row execute function public.support_attachments_validate();

-- ----------------------------------------------------------------------------
-- 8. SLA due default from priority (calendar hours; business-hours is P2)
-- ----------------------------------------------------------------------------
create or replace function public.support_ticket_sla_due()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sla_due_at is null then
    new.sla_due_at := now() + case new.priority
      when 'urgent' then make_interval(hours => 4)
      when 'high' then make_interval(hours => 24)
      when 'low' then make_interval(days => 7)
      else make_interval(hours => 72)
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists support_ticket_sla_due on public.support_tickets;

create trigger support_ticket_sla_due
  before insert on public.support_tickets
  for each row execute function public.support_ticket_sla_due();

-- ----------------------------------------------------------------------------
-- 9. Seeds: suggested questions + two strictly-accurate support FAQs
-- ----------------------------------------------------------------------------
insert into public.support_suggested_questions
  (category_id, question, suggested_subject, suggested_message, display_order, is_active)
select c.id, q.question, q.subject, q.message, q.ord, true
from public.support_categories c
join (values
  ('Payouts & Withdrawals', 'My withdrawal is still pending — what should I check?',
   'Withdrawal pending', 'My withdrawal has been pending. Please help me check its status.', 1),
  ('Payouts & Withdrawals', 'My payout failed or never arrived',
   'Payout never arrived', 'A payout I expected has not arrived. Here are the details:', 2),
  ('Payments & Transactions', 'A buyer says their payment failed',
   'Buyer payment failed', 'A buyer reported a failed payment. The details are:', 3),
  ('Account & Login', 'I cannot sign in to my account',
   'Cannot sign in', 'I am unable to sign in. What I tried so far:', 4),
  ('Earnings & Revenue', 'My earnings look incorrect',
   'Earnings discrepancy', 'My earnings do not match what I expected. Details:', 5),
  ('Clipping & Campaigns', 'Question about a clip campaign or reward',
   'Clip campaign question', 'I have a question about a clip campaign:', 6),
  ('Technical Issue / Bug', 'Something is broken or shows an error',
   'Something is broken', 'What I was doing, what I expected, and what happened instead:', 7),
  ('Feature Request', 'I have an idea for a new feature',
   'Feature idea', 'The feature I would like to see:', 8)
) as q(cat, question, subject, message, ord) on q.cat = c.name
on conflict do nothing;

insert into public.support_faq_articles (question, answer, category, is_published, display_order)
values
  ('How do I contact support?',
   'Open Support from your dashboard header, the Support tab in the mobile navigation, or the Support item in your profile menu. Choose "Start a conversation", pick a category, and describe the issue. Your conversation stays under "My tickets".',
   'General', true, 1),
  ('What happens after I create a ticket?',
   'Your ticket appears in your ticket list with a ticket number (for example SUP-00042). Our team replies in the same conversation and you will see an unread indicator on new replies. You can keep replying in that conversation until it is resolved.',
   'General', true, 2)
on conflict do nothing;

commit;
