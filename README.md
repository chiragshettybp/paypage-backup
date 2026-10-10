# PayPage

One link to sell your digital products and 1:1 sessions.

PayPage gives creators a personalized storefront (`/@username`) with products, bookable sessions,
instant session slots, digital downloads, testimonials, and FAQs — complete with an online storefront
builder, Razorpay checkout, and a creator dashboard for earnings, orders, and payouts.

## Features

- **Public storefronts** — `paypage.example/@username` with products, sessions, testimonials, FAQ, and a live theme editor
- **Commerce** — digital product sales with downloadable access, Razorpay checkout, payment success/failure pages
- **Sessions & bookings** — bookable 1:1 sessions with slot scheduling
- **Creator dashboard** — overview stats, orders, bookings, earnings, payouts
- **Storefront builder** — drag-and-drop section toggles, theme colors, featured/bestseller badges, FAQ editor
- **Auth & onboarding** — email/phone signup with Supabase Auth, username paging, profile completion

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS 4
- **UI**: HeroUI (React), Lucide icons
- **Backend**: Supabase (Postgres, Auth, RLS, Edge Functions)
- **Payments**: Razorpay
- **Deployment**: Vercel (static SPA) + Supabase (edge functions)

## Project Structure

```
src/
  app/          # Router, layouts, auth guards
  components/   # Shared UI + layout components
  features/     # Feature modules (auth, storefront, checkout, products, sessions…)
  lib/          # Supabase client, config, api, types, utilities
  hooks/        # Shared hooks (auth, online, platform settings)
supabase/
  migrations/   # SQL schema migrations (run in order)
  functions/    # Edge Functions (checkout, webhooks, payouts)
public/         # Static assets (logo, landing slides, PWA manifest + service worker)
```

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Create your environment file
cp .env.example .env          # then fill in your Supabase / Razorpay keys

# 3. Run local Supabase (optional, for edge functions & migrations)
npx supabase start

# 4. Start the dev server
npm run dev
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `VITE_SUPABASE_URL` | Supabase project URL | ✅ |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon (public) key | ✅ |
| `VITE_RAZORPAY_KEY_ID` | Razorpay public key ID | ✅ |

Privileged secrets (`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`,
`SUPABASE_SERVICE_ROLE_KEY`) are **server-side only**; set them as Supabase Edge Function
secrets, never in `VITE_*` variables or the client bundle.

## Commands

```bash
npm run dev        # start dev server
npm run build      # typecheck + production build to dist/
npm run typecheck  # tsc type checking only
npm run lint       # eslint
npm run preview    # serve the production build locally
```

## Deployment

Frontend deploys to Vercel (Vite SPA with rewrites); Supabase hosts auth, DB, storage, and
edge functions. See [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md) for the full guide:
env vars, SPA routing, Supabase setup, edge function deployment, and Razorpay webhooks.