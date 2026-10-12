# PayPage auth email templates

Branded HTML templates for the Supabase Auth emails PayPage sends. They mirror
the app's identity: Inter typeface, near-black `#111111` text, and the PayPage
yellow `#FEF004` used for the accent bar and primary call-to-action.

| File | Supabase template | Status |
|------|-------------------|--------|
| `confirmation.html` | Confirm signup | **Active** — sent by `signUp` / `resend` |
| `recovery.html` | Reset password | **Active** — sent by `resetPasswordForEmail` |
| `magic_link.html` | Magic link | Optional — only if you enable magic links |
| `email_change.html` | Change email address | Optional — only if you enable email changes |
| `invite.html` | Invite user | Optional — only if you use the admin invite API |

The app currently triggers only **Confirm signup** and **Reset password**.
The remaining three are included so the whole Supabase email set stays on-brand
if those flows are enabled later.

Templates use Supabase's Go template variables only:

- `{{ .ConfirmationURL }}` — the signed action link (carries `redirect_to`, so it
  respects the `emailRedirectTo` the app sends).
- `{{ .SiteURL }}` — used only to load `{{ .SiteURL }}/logo.png`.
- `{{ .Email }}` — the recipient's address.

No secrets, tokens, or user-supplied URLs are embedded in the markup.

---

## Manual Supabase Dashboard settings (not automated)

These live only in the Supabase Dashboard and must be updated by hand. Nothing
in this repository changes them.

### 1. URL Configuration — Authentication → URL Configuration

This is what stops confirmation emails from pointing at `localhost`.

- **Site URL**: set to the deployed production origin, e.g.
  `https://paypageapp.vercel.app`.
  - Supabase uses the Site URL whenever the requested redirect is not in the
    allowlist below — a `localhost` Site URL is the usual cause of production
    links opening `localhost`.
  - The email logo is loaded from `{{ .SiteURL }}/logo.png`, so this value also
    fixes the header image.
- **Redirect URLs** (allowlist) — add every origin the app may redirect to:
  - `https://paypageapp.vercel.app/auth/callback`
  - `https://paypageapp.vercel.app/reset-password`
  - `http://localhost:5173/auth/callback`
  - `http://localhost:5173/reset-password`
  - If you use Vercel preview deployments, add a wildcard for them, e.g.
    `https://*-<your-team-slug>.vercel.app/**`.

Keep the list tight. Never add `*` or a bare scheme.

### 2. Email Templates — Authentication → Email Templates

For each template you use, open it, paste the matching file's contents, and set
the subject:

| Template | Suggested subject |
|----------|-------------------|
| Confirm signup | `Confirm your email for PayPage` |
| Reset password | `Reset your PayPage password` |
| Magic link | `Your PayPage login link` |
| Change email address | `Confirm your new email for PayPage` |
| Invite user | `You've been invited to PayPage` |

### 3. Sender identity — Authentication → Email Templates / SMTP Settings

- Set the **sender name** to `PayPage`.
- Supabase's built-in SMTP can send only from its shared address and has low
  rate limits. For production, configure **custom SMTP** (Authentication → SMTP
  Settings) with a verified sender such as `no-reply@<your-domain>` so the From
  name and address read as PayPage.

### 4. Vercel environment variable

Add to **Vercel → Project → Settings → Environment Variables**, scoped to
**Production** only:

| Name | Value |
|------|-------|
| `VITE_SITE_URL` | `https://paypageapp.vercel.app` (your real production origin) |

`src/lib/config.ts` uses `VITE_SITE_URL` as the origin for auth email redirects.
When it is unset (local development, preview builds) the app falls back to
`window.location.origin`, so localhost keeps working untouched.

---

## Optional: wire templates into local Supabase

If you later run `supabase start` locally and want these templates there too,
add a `supabase/config.toml` with content paths (do not commit secrets):

```toml
[auth.email.template.confirmation]
subject = "Confirm your email for PayPage"
content_path = "./supabase/templates/confirmation.html"

[auth.email.template.recovery]
subject = "Reset your PayPage password"
content_path = "./supabase/templates/recovery.html"
```
