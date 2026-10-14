-- ========================================================================
-- Support content: real suggested questions, FAQs and saved replies.
--
-- Everything here was checked against the live codebase before writing:
--  - resend-with-cooldown verification email (VerifyEmailNotice,
--    LoginForm useResendVerification) and /forgot-password route
--  - payout form under Dashboard → Settings → Payout with IFSC validation
--    (features/profile: account holder + number + IFSC like HDFC0001234)
--  - Razorpay checkout ("Secured by Razorpay. Receipt by email.", free
--    ₹0 items complete server-side) and MIN_WITHDRAWAL = 100 (INR)
--  - clipping join-by-6-digit-code + reward = valid_views / 1000 × rate
--    (docs/clippingfeature.md, AGENTS.md money discipline)
--  - approval-gated AutoDM (/autodm request → admin approves)
-- Suggested messages are detail-prompting templates, never invented facts.
--
-- Idempotent: every row is guarded by WHERE NOT EXISTS on its natural key
-- (question text / FAQ question / macro name), so re-running changes nothing
-- and hand-written admin content is never touched. Display orders start at
-- 10+ so the new rows sort after the original 20261014000003 seeds.
-- ========================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Suggested questions (shown in the ticket form per category)
-- ----------------------------------------------------------------------------
insert into public.support_suggested_questions
  (category_id, question, suggested_subject, suggested_message, display_order, is_active)
select c.id, v.question, v.subject, v.message, v.ord, true
from public.support_categories c
join (values
  ('Payouts & Withdrawals',
   'How do I withdraw my earnings?',
   'How withdrawals work',
   'I would like to understand how to withdraw my earnings. My balance is around:',
   10),
  ('Payouts & Withdrawals',
   'My payout details will not save',
   'Payout details will not save',
   'I am trying to save my payout details under Settings → Payout (account holder name, account number, IFSC) and this is what happens:',
   11),
  ('Payouts & Withdrawals',
   'I withdrew to the wrong bank account',
   'Withdrawal to wrong account',
   'I need help with a withdrawal that went to the wrong account. Date, amount and any reference you can see on your side:',
   12),
  ('Payments & Transactions',
   'A buyer paid but cannot see their order',
   'Buyer paid, no order visible',
   'A buyer completed payment but cannot see the order. Buyer email, date, amount, and the payment ID from the Razorpay receipt:',
   10),
  ('Payments & Transactions',
   'How do buyers pay me?',
   'How buyer payments work',
   'I would like to understand how buyers pay for my products and sessions.',
   11),
  ('Account & Login',
   'I did not receive my verification email',
   'No verification email',
   'I signed up and have not received the verification email. I already checked spam. The email I signed up with:',
   10),
  ('Account & Login',
   'I want to change my username or display name',
   'Change username or display name',
   'Current username and display name, and what you would like them to be:',
   11),
  ('Earnings & Revenue',
   'A sale is missing from my earnings',
   'Sale missing from earnings',
   'A sale I expected is not showing in my earnings. Product or session name, sale date and amount:',
   10),
  ('Clipping & Campaigns',
   'How do I join a clip campaign?',
   'How to join a clip campaign',
   'I would like to join a clip campaign. What I need help with:',
   10),
  ('Clipping & Campaigns',
   'How was my clip reward calculated?',
   'Clip reward calculation',
   'I have a question about how my clip reward was calculated. Campaign name and clip details:',
   11),
  ('Auto DM',
   'How do I get AutoDM access?',
   'How to get AutoDM access',
   'I would like access to AutoDM. What I need help with:',
   10),
  ('Auto DM',
   'AutoDM is not working as expected',
   'AutoDM not working',
   'What I set up, what I expected to happen, and what actually happened:',
   11),
  ('Products & Digital Downloads',
   'A buyer cannot download their file',
   'Buyer cannot download file',
   'A buyer cannot download their file after paying. Product name, buyer email and the exact error they see:',
   10),
  ('Technical Issue / Bug',
   'I see an error message on screen',
   'Error on screen',
   'The exact error text, which page you were on, and what you clicked just before:',
   10)
) as v(cat, question, subject, message, ord) on v.cat = c.name
where not exists (
  select 1 from public.support_suggested_questions q where q.question = v.question
);

-- ----------------------------------------------------------------------------
-- 2. FAQ articles (published; shown in the creator support panel)
-- ----------------------------------------------------------------------------
insert into public.support_faq_articles
  (question, answer, category, is_published, display_order)
select v.question, v.answer, v.category, true, v.ord
from (values
  ('What is the minimum withdrawal amount?',
   '₹100. Once your earnings reach ₹100 you can raise a withdrawal from the Withdrawals section of your dashboard. Save your payout details first under Dashboard → Settings → Payout — account holder name, account number and IFSC — so the money has somewhere to go.',
   'Payouts', 3),
  ('How do buyers pay me?',
   'Through a secure Razorpay checkout. Buyers complete the payment in the Razorpay window and receive an email receipt. Free (₹0) items are delivered with no payment step.',
   'Payments', 4),
  ('How do clip campaigns work?',
   'Admins publish campaigns with a per-1k-views rate. You join with the 6-digit campaign code, submit your content URL, and the team reviews it. Rewards use the valid views confirmed by the team: valid views divided by 1000, multiplied by the campaign rate.',
   'Clipping', 5),
  ('How do I get AutoDM access?',
   'Open the AutoDM page and request access. An admin reviews your request, and once approved the AutoDM panel unlocks for you.',
   'AutoDM', 6),
  ('I did not get my verification email — what now?',
   'Check your spam folder first, then use the “Resend email” button on the verification notice (there is a short cooldown between resends). The same option appears on the login page when your account needs verification.',
   'Account', 7),
  ('Where do I update my bank and payout details?',
   'Under Dashboard → Settings → Payout. You will need the account holder name, account number and IFSC code (it looks like HDFC0001234).',
   'Payouts', 8),
  ('Where can I see my earnings and past withdrawals?',
   'The Earnings section of your dashboard shows what you have made; the Withdrawals section tracks every withdrawal you have raised.',
   'Earnings', 9),
  ('What should I include in a ticket so it is resolved faster?',
   'What you were doing, what you expected, and what happened instead — plus any order or ticket numbers, dates, amounts and screenshots. That is usually everything the team needs to act without a follow-up question.',
   'General', 10)
) as v(question, answer, category, ord)
where not exists (
  select 1 from public.support_faq_articles a where a.question = v.question
);

-- ----------------------------------------------------------------------------
-- 3. Saved replies / macros (admin composer; {{variables}} resolve per ticket)
-- ----------------------------------------------------------------------------
insert into public.support_macros
  (name, content, category, is_active, display_order)
select v.name, v.content, v.category, true, v.ord
from (values
  ('First response — ticket received',
   'Hi {{creator_name}}, thanks for writing in about "{{subject}}" ({{ticket_number}}). I have picked this up and will update you right here.',
   'General', 10),
  ('Need more info',
   'Hi {{creator_name}}, to look into {{ticket_number}} I need a little more:
- Order or payment ID (from the Razorpay receipt, if this is about a payment)
- Date and amount involved
- A screenshot of what you see
Send those over and I will take it from there.',
   'General', 20),
  ('Withdrawal pending — checking',
   'Hi {{creator_name}}, I can see your question about the withdrawal in {{ticket_number}}. I am checking its status and will update you here.',
   'Payouts', 30),
  ('Withdrawal resolved',
   'Hi {{creator_name}}, the withdrawal matter in {{ticket_number}} is resolved from our side. If the money has not reflected within your bank''s usual time, reply here and I will dig further.',
   'Payouts', 40),
  ('Buyer payment issue — next steps',
   'Hi {{creator_name}}, sorry your buyer hit a snag with "{{subject}}". Please share the buyer email, the date and amount, and the payment ID from their Razorpay receipt (or a screenshot of the error) — that is what I need to trace it.',
   'Payments', 50),
  ('Login help — reset password',
   'Hi {{creator_name}}, you can set a new password from the login page using "Forgot password". If the reset email does not arrive, check spam — or reply here with the email on the account and I will help.',
   'Account', 60),
  ('Email verification help',
   'Hi {{creator_name}}, use the "Resend email" button on the verification notice (there is a short cooldown between resends). If it still does not arrive, tell me the signup email and I will check from our side.',
   'Account', 70),
  ('Clip reward explained',
   'Hi {{creator_name}}, clip rewards use valid views divided by 1000, multiplied by the campaign''s per-1k rate — counted after the team''s review. Share the campaign name and I will break down your figure for {{ticket_number}}.',
   'Clipping', 80),
  ('Closing — resolved',
   'Hi {{creator_name}}, I am marking {{ticket_number}} as resolved. If anything is still off, just reply here and it will reopen.',
   'General', 90)
) as v(name, content, category, ord)
where not exists (
  select 1 from public.support_macros m where m.name = v.name
);

commit;
