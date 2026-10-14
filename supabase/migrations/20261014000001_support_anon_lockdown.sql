-- ========================================================================
-- Support system: lock anon out of all support tables
--
-- The platform's default grants leave new tables selectable by anon;
-- support data must never be reachable without authentication (same
-- posture as clip_* tables and profiles). RLS remains the row-level
-- enforcer for authenticated creators and admins; grants for the
-- authenticated role are unchanged (creators insert tickets/messages/
-- read-states directly, admins manage rows directly — no RPC layer).
-- ========================================================================

begin;

revoke all on public.support_categories from anon;
revoke all on public.support_suggested_questions from anon;
revoke all on public.support_tickets from anon;
revoke all on public.support_messages from anon;
revoke all on public.support_attachments from anon;
revoke all on public.support_ticket_events from anon;
revoke all on public.support_ticket_read_states from anon;
revoke all on public.support_macros from anon;
revoke all on public.support_faq_articles from anon;
revoke all on public.support_settings from anon;

commit;
