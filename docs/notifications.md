# PayPage — Notifications

Status: **in-app only.** This documents the notification model and its gaps.
There is **no outbound email, push, SMS, or webhook notification channel** in
the application.

## 1. What exists

### 1.1 Realtime notice bus + toasts (the only notification channel)

- **Creator**: `src/features/finance/hooks/useCreatorRealtime.ts` subscribes to
  `orders`, `bookings`, `payments`, `ledger_entries`, `withdrawals`, `clips`,
  `clip_rewards`, `clip_campaign_participants`, `clip_reviews`,
  `clip_campaigns`, and emits canned messages via `emitRealtimeNotice`
  (`src/features/finance/realtime.ts`). Rendered by
  `src/features/finance/components/RealtimeNotice.tsx` — a fixed top-right,
  `role="status"`, auto-dismiss (5 s), max 3 stack.
- **Admin**: `src/features/admin/hooks/useAdminRealtime.ts` watches
  `ADMIN_REALTIME_WATCHED_TABLES` (18 tables) and emits a per-table notice.
- **Toasts**: global HeroUI `Toast.Provider` (`src/main.tsx`) used for
  synchronous action feedback after a mutation (create/join/submit/reply/etc.).
  Not an inbound channel.

### 1.2 Other in-app surfaces

- **Support unread badge** (`src/components/support/SupportUnreadBadge.tsx`) —
  passive, from read-states; not realtime (see `docs/support.md` §5).
- **Support chat realtime** — only while that ticket is open
  (`TicketChat.tsx`, `SupportTicketDetailPage.tsx`).
- **Admin Overview** — polled aged-item alerts (aged payment 24 h,
  aged-approved withdrawal 7 d) and the reconciliation summary.

### 1.3 Email

The **only** outbound email is Supabase Auth's own: signup confirmation,
recovery, email change, magic link, invite — templates in
`supabase/templates/*.html`. The app itself sends nothing. "Receipt by email" at
checkout is Razorpay's own, not PayPage's.

## 2. Coverage by event

| Event | Buyer | Creator | Admin |
|---|---|---|---|
| Payment success | in-app checkout flow; Razorpay receipt email | realtime notice "A payment just updated." (only if logged in / realtime connected) | — |
| Withdrawal status change | — | realtime notice + `invalidateFinance` | toast on the actor's own mutation |
| Clip approval/rejection | — | realtime notice "One of your clips just updated." | — |
| Clip earnings | — | realtime notice + invalidate | — |
| Support reply | — | **only if that ticket chat is open** | **only if that ticket detail is open** |
| New support ticket | — | — | **no alert at all** |

Key limitation: realtime notices are **ephemeral and connection-scoped**. If the
creator is offline/away when the row changes, they get nothing later — there is
no persistent inbox and no email fallback. The HeroUI toast for the actor's own
action is confirmation, not notification.

## 3. What is absent

- **No notifications table** (no persisted per-user notification records).
- **No email/push/SMS/webhook provider** (`resend`, `sendgrid`, `smtp`,
  `nodemailer`, `onesignal`, `fcm` — none present).
- **No `pg_notify`-based delivery** for support.
- **Support tables are not in either realtime registry**, so admins are never
  proactively told a ticket exists.
- `buyer_email` is collected and stored (`create-checkout-intent`,
  `complete-free-purchase`) but never used to send anything.

## 4. Recommendations (ordered)

1. **Persist notifications**: a `notifications` table (user_id, kind, entity,
   read_at) written in the same transaction as the triggering event, plus a
   bell/inbox. This removes reliance on the client being connected.
2. **Add support + withdrawals + clips to the realtime registries** as a
   stopgap (cheap; makes badges live).
3. **Transactional email** for the events users must not miss: withdrawal
   approved/completed/rejected, clip approved/rejected, ticket answered. This
   requires choosing a provider and adding an edge function; keep PII minimal
   and link to the app rather than embedding sensitive detail.
4. **Align Privacy copy**: if email is added, update `docs/privacy.md` and the
   Privacy/Support pages.

## 5. Related

- Observability/health channel (not notifications): `src/lib/observability.ts`,
  `docs/analytics.md`.
- Support system: `docs/support.md`.
