# PayPage — Support System

Status: **implemented; previously undocumented.** This is the first written
description of the support subsystem. It is derived from the migrations and
source, not from `SUPPORT_SYSTEM_PLAN.md`, which describes a richer RPC-based
design that was **not** built (its checklist is entirely unchecked).

## 1. Model

Creator↔admin in-app ticketing. There is **no RPC layer and no server API for
support** — creators insert tickets/messages/read-states directly, and admins
manage rows directly, all guarded by RLS plus database triggers. This is stated
verbatim in `supabase/migrations/20261014000001_support_anon_lockdown.sql`:
"creators insert tickets/messages/read-states directly, admins manage rows
directly — no RPC layer."

Consequences:
- The client talks to Postgres via PostgREST (`.from('support_*')`), not
  `rpc()`.
- Integrity is enforced by triggers + RLS, not by a `SECURITY DEFINER`
  function. Security review should key off the policies/triggers.

## 2. Schema (10 tables)

`supabase/migrations/20261014000000_support_system.sql` (extended by
`20261014000003_support_hardening.sql` and `20261014000004_support_content.sql`):

`support_categories`, `support_suggested_questions`, `support_tickets`,
`support_messages`, `support_attachments`, `support_ticket_events`,
`support_ticket_read_states`, `support_macros`, `support_faq_articles`,
`support_settings`.

Notable behaviour (all in the migrations above):
- `support_tickets` — subject/description, status, priority
  (`low|normal|high|urgent`), assignment, category, and a generated
  `ticket_number`.
- `support_messages` — `message_type` (`public` | internal note),
  `sender_role` (`creator|admin|system`), idempotent via `client_message_id`.
- `support_ticket_events` — the support lifecycle audit trail (see §6).
- SLA: `support_ticket_sla_due` sets `sla_due_at` from priority on insert
  (urgent 4 h / high 24 h / normal 72 h / low 7 d). Business-hours SLA is a
  named follow-up in the migration comments.
- Attachments: private bucket `support-attachments`, server-side size/type
  validation, signed URLs for display.

## 3. Access control

- RLS on all 10 tables. Creators: read/insert/update own tickets; read own
  public + system messages and insert public only; own attachments, events,
  read-states. Admins: `_admin_all` via `public.is_admin(auth.uid())`.
- `anon` is fully revoked (`20261014000001_support_anon_lockdown.sql`) — support
  data is never publicly readable.
- Hardening: creator message inserts are pinned to `sender_role = 'creator'`
  (forgery guard); a trigger protects creator-owned ticket fields from being
  edited by the creator; status transitions stamp timestamps.

## 4. Flows

**Creator** (`src/components/support/*`, mounted globally via `SupportPanel` in
`src/main.tsx`):
- Create a ticket: category + suggested question + subject/description + up to
  `settings.attachment_max_count` attachments
  (`src/lib/api.ts` `createSupportTicket`).
- List/home: recent tickets + FAQ (`SupportHome.tsx`), filtered list
  (`TicketList.tsx`).
- Chat: `TicketChat.tsx` — messages, attachments (signed URLs), typing
  broadcast, marks read on open, live `support_messages` subscription.
- Unread indicator: `SupportUnreadBadge`, derived from
  `support_ticket_read_states` + `last_message_at`.

**Admin** (`src/features/admin/support/pages/`):
- Inbox `/admin?view=support` — search/status/priority/assignment filters,
  pagination, status stats.
- Ticket detail `/admin/support/:id` — reply vs internal note, status/priority/
  assignment/category updates, macros, ticket history (`support_ticket_events`),
  attachments, soft delete/restore, SLA due display.
- Config `/admin?view=support` (config) — categories, suggested questions,
  macros, FAQ, settings (default priority, attachment size/types).

## 5. Realtime

Realtime is **inline and scoped to the open ticket only**:
`TicketChat.tsx` (creator) and `SupportTicketDetailPage.tsx` (admin) each open a
channel filtered to `support_messages` for one ticket id.

There is **no global support realtime**: the support tables are in the
`supabase_realtime` publication, but neither `useCreatorRealtime` nor
`ADMIN_REALTIME_WATCHED_TABLES` subscribes to them. So:
- An admin is not alerted to a brand-new ticket.
- A creator is not alerted to a reply unless that exact ticket chat is open
  (the badge/list update only on refetch).

## 6. Audit

Support writes its lifecycle events to its **own** table
`support_ticket_events` (created/assigned/status/priority/category changes,
delete/restore). It does **not** write to the platform `admin_audit_log`, so
support actions are outside the `campaign.*` / `admin.clip.*` /
`admin.creator.*` audit convention in `AGENTS.md`.

## 7. Gaps

| # | Gap | Evidence |
|---|---|---|
| S1 | No email/push when a ticket is answered | see `docs/notifications.md` |
| S2 | No global unread realtime (badge stale up to 30 s) | not in realtime registries; query defaults `staleTime 30_000`, `refetchOnWindowFocus: false` |
| S3 | `support_settings.require_email_verification` is stored but never enforced | no client or server check |
| S4 | SLA is calendar-hours with no breach alert/escalation | migration comment names business-hours as follow-up |
| S5 | No AI/chatbot/auto-reply (by design; macros are human canned replies) | no such code |
| S6 | No support analytics page, no bulk inbox actions | plan-only; not built |
| S7 | Support system absent from `AGENTS.md` and `docs/` (until now) | — |
| S8 | `SUPPORT_SYSTEM_PLAN.md` does not match shipped code | plan vs implementation |

## 8. Testing

- Unit: `src/components/support/*` covered by e2e specs
  (`e2e/support-*.spec.ts`, `e2e/support-smoke.spec.ts`).
- SQL: `supabase/tests/support_regression.sql` (run via
  `node supabase/tests/run-regression.mjs`).
