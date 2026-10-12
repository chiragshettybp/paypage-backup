# PayPage - Vercel Deployment Guide

## Quick Deploy

1. **Connect Repository**: Import this repo to Vercel
2. **Configure Environment Variables** (Project Settings → Environment Variables):
   Use the exact `VITE_` names below in all environments (Development, Preview, Production) —
   Vite inlines them at build time, so the build will fail to function correctly without them.
   - `VITE_SUPABASE_URL` - Your Supabase project URL
   - `VITE_SUPABASE_ANON_KEY` - Supabase anon key
   - `VITE_RAZORPAY_KEY_ID` - Razorpay test/live key ID
   - `VITE_SITE_URL` - The deployed production origin (e.g. `https://paypageapp.vercel.app`),
     scoped to **Production** only. Used for auth email redirects; leave unset locally.
3. **Deploy**: Vercel will auto-detect Vite and use the `vercel.json` config

## Environment Variables Required

> Set these in **Vercel → Project → Settings → Environment Variables** with the exact names
> shown. They are consumed by Vite at build time (the `src/lib/config.ts` env helper), so each
> `VITE_` value is exposed to the browser — use public/anon credentials only.

| Variable | Description | Required |
|----------|-------------|----------|
| `VITE_SUPABASE_URL` | Supabase project URL (e.g., `https://xxx.supabase.co`) | ✅ |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon/public key | ✅ |
| `VITE_RAZORPAY_KEY_ID` | Razorpay key ID for checkout | ✅ |
| `VITE_SITE_URL` | Production origin for auth email redirects (e.g., `https://paypageapp.vercel.app`). Set in the Production environment only. | Recommended |

Privileged credentials (service-role key, Razorpay secret, webhook secret) must **never** be
set as `VITE_` variables — they would be shipped to the client bundle. Keep them server-side
in Supabase Edge Function secrets (see below).

## Server-Side Secrets (Supabase Edge Functions)

Configure these in Supabase Dashboard → Settings → Edge Functions → Secrets:
- `RAZORPAY_KEY_SECRET` - Razorpay secret key
- `RAZORPAY_WEBHOOK_SECRET` - Webhook signing secret
- `SUPABASE_SERVICE_ROLE_KEY` - Service role key for admin operations

## Vercel Configuration

The `vercel.json` handles:
- **SPA Routing**: All routes rewrite to `index.html` for client-side routing
- **Security Headers**: CSP, X-Frame-Options, etc.
- **Asset Caching**: Static assets cached for 1 year
- **Region**: Mumbai (bom1) for low latency in India

## Routes Covered

| Route Pattern | Handled |
|---------------|---------|
| `/` (landing) | ✅ |
| `/@username` (storefronts) | ✅ |
| `/@username/product/:id` | ✅ |
| `/@username/session/:id` | ✅ |
| `/checkout/:type/:id` | ✅ |
| `/payment/success`, `/payment/failed` | ✅ |
| `/dashboard` (all views) | ✅ |
| `/admin` (all views) | ✅ |
| `/onboarding` | ✅ |
| `/login`, `/signup`, `/forgot-password` | ✅ |
| `/auth/callback`, `/reset-password` | ✅ |
| `/terms`, `/privacy` | ✅ |
| `/403`, `/404`, `/500` | ✅ |

## Hard Refresh & Direct URL Handling

The app handles hard refreshes and direct URL access through:
1. **Vercel Rewrites**: All routes serve `index.html` → React Router handles routing
2. **React Router v6**: Client-side navigation with proper guards
3. **AuthProvider**: Restores session from localStorage on load
4. **ErrorBoundary**: Catches render errors, shows recovery options

## Supabase Setup

1. Run migrations in Supabase SQL Editor (in order):
   - `supabase/migrations/20260919000000_init.sql`
   - `supabase/migrations/20260919000001_identity_payments.sql`
   - `supabase/migrations/20260919000002_storefront.sql`
   - `supabase/migrations/20260919000003_checkout.sql`
   - `supabase/migrations/20260919000004_financial_engine.sql`
   - `supabase/migrations/20260919000005_withdrawals.sql`

2. Deploy Edge Functions:
   ```bash
   supabase functions deploy create-checkout-intent
   supabase functions deploy razorpay-webhook
   supabase functions deploy verify-payment
   supabase functions deploy get-delivery
   supabase functions deploy save-storefront
   supabase functions deploy create-withdrawal
   ```

3. Set Edge Function secrets:
   ```bash
   supabase secrets set RAZORPAY_KEY_ID=xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_WEBHOOK_SECRET=xxx SUPABASE_SERVICE_ROLE_KEY=xxx
   ```

## Supabase Auth URL Configuration (manual — required for email links)

> These are Supabase Dashboard settings and must be changed by hand. They are
> **not** modified by deploying this repo.

In **Supabase Dashboard → Authentication → URL Configuration**:

- **Site URL**: set to the deployed production origin, e.g.
  `https://paypageapp.vercel.app`. A `localhost` Site URL is the usual reason
  confirmation emails open `localhost`.
- **Redirect URLs** allowlist: add
  `https://paypageapp.vercel.app/auth/callback`,
  `https://paypageapp.vercel.app/reset-password`,
  `http://localhost:5173/auth/callback`, and
  `http://localhost:5173/reset-password`. Add a Vercel preview wildcard only if
  you use preview deployments.

The app sends `emailRedirectTo` (see `authRedirectUrl` in `src/lib/config.ts`)
built from `VITE_SITE_URL` in production and `window.location.origin` in
development. Supabase only honours it when the value is in the allowlist;
otherwise it falls back to the Site URL.

## Branded Auth Emails

PayPage-branded HTML templates for Supabase Auth live in
[`supabase/templates/`](supabase/templates/README.md). That README lists each
template, the exact subject lines, the sender name, and the manual Dashboard
steps to paste them in. Manual settings are required to apply them.

## Razorpay Webhook URL

Configure in Razorpay Dashboard → Settings → Webhooks:
- URL: `https://ssexwmtmwkoilivtacpk.supabase.co/functions/v1/razorpay-webhook`
- Events (payments only — PayPage has no payout automation, so never subscribe to `payout.*`): `order.paid`, `payment.authorized`, `payment.captured`, `payment.failed`, `refund.created`, `refund.processed`

## Build Commands

```bash
# Install
npm install

# Typecheck
npm run typecheck

# Build for production
npm run build

# Preview production build locally
npm run preview
```

## Troubleshooting

### Hard refresh shows 404
- Ensure `vercel.json` rewrites are deployed
- Check Vercel Function logs for routing issues

### Auth not persisting
- Verify `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set in Vercel
- Check Supabase Auth → URL Configuration has correct site URL

### Razorpay checkout fails
- Verify `VITE_RAZORPAY_KEY_ID` is set in Vercel
- Check Edge Function logs in Supabase Dashboard

### Storefront not loading
- Ensure creator's storefront is published and visible
- Check `profile_storefront` and `creator_storefront_public` views

## Performance

- **Code Splitting**: Automatic via Vite manualChunks
- **Asset Optimization**: ESBuild minification, gzip compression
- **Caching**: Static assets cached 1 year via Vercel headers
- **Bundle Analysis**: Run `npm run build && npx vite-bundle-analyzer dist`

## Support

For issues:
1. Check Vercel Function Logs
2. Check Supabase Edge Function Logs
3. Check Browser Console for client errors