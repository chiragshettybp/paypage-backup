# PayPage — Canonical Security Controls (C1–C19)

This file is the single source of truth for the 19 security controls applied to
the **entire** PayPage application (public site, auth, onboarding, creator
dashboard, storefront + builder, products, sessions, checkout, Razorpay,
digital delivery, bookings, earnings, withdrawals, Admin, Supabase DB/RPCs/
Storage/Edge Functions, and deployment config).

Every audit finding, remediation item, test, and final report MUST reference
these IDs and use these exact definitions. Do not renumber or rename them.

| ID  | Control |
|-----|---------|
| C1  | Row-Level Security (RLS) |
| C2  | Authentication on Every Protected API Route |
| C3  | Never Trust the Frontend |
| C4  | Rate Limiting |
| C5  | Sanitize and Validate User Input |
| C6  | Parameterized Database Queries |
| C7  | Lock Down CORS |
| C8  | Enforce HTTPS |
| C9  | Prevent IDOR (Insecure Direct Object Reference) |
| C10 | Disable Debug Mode in Production |
| C11 | CAPTCHA or Equivalent Protection on Public Forms |
| C12 | Log Admin Actions |
| C13 | Protect Private Storage Buckets |
| C14 | Secure Admin Pages and Routes |
| C15 | Update Vulnerable Dependencies |
| C16 | AI-Assisted Security Review |
| C17 | Security Headers |
| C18 | Verify Razorpay Webhook Signatures |
| C19 | Protect Secrets and Configuration |

## Implementation rules (binding)

- Audit existing code, migrations, and deployed config before changing anything.
- Reuse existing working controls/infrastructure; implement only missing or
  defective protections. No duplicate security systems; no unrelated rebuilds.
- Fix critical/high severity first.
- Implement fixes, write regression tests, run the suite, verify results.
- Never weaken authorization or expose secrets to make a test pass.
- Anything unverifiable is marked **NOT VERIFIED** with the reason — never
  claimed secure.
- Do not stop at documentation; continue through implementation and verification.
