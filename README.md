# Cresco Seller Ledger

A multi-tenant seller ledger for Indian marketplace sellers. The first target is a Meesho seller in West Bengal, with GST-inclusive sales, credit notes, stock, expenses, import staging and a draft CA handoff.

## Current status

This repository includes a local demo mode and a Supabase-backed multi-tenant path. It is not yet certified for production or filing use: production rollout still requires applying and validating all migrations, database integration and concurrency tests, workload testing, backups, monitoring, and operational procedures.

- Next.js `16.5.1` App Router, React `19.3.1`, Tailwind CSS v4, TypeScript.
- Demo state is stored in browser `localStorage` under `cresco.demo.v1`.
- A Supabase schema and RLS migration is included for the production path.
- Subscriptions are a static “Coming Soon” card. There is no billing or checkout.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The home route redirects to `/dashboard`.

```bash
npm run lint
npm run typecheck
npm run build
```

## Demo pages

| Route | Purpose |
| --- | --- |
| `/dashboard` | Net sales, GST, cash, stock and review flags |
| `/sales` | Invoices and credit notes, GST-inclusive line detail |
| `/purchases` | Supplier bills, stock-in and supplier directory |
| `/products` | Product master, HSN, listing aliases and live stock |
| `/calculator` | GST-inclusive break-even and margin simulator |
| `/expenses` | Expense register and estimated cash reconciliation |
| `/imports` | One-way import staging, SKU mapping and posting |
| `/ca-pack` | Draft Q3 GST summary and CA review notes |
| `/settings` | Profile, roles, audit trail and demo reset |

Demo mode includes a role switcher for previewing access. In a live workspace, the Owner invites Staff or a CA reviewer from **Settings → Team access**. Staff can maintain daily records; CA reviewers can inspect the books and CA pack without editing. Owners can change roles or remove access. New invitees receive an invitation email, set a password on the acceptance page, and join the existing workspace without creating a business profile. Existing confirmed Cresco accounts are added immediately and receive a sign-in email. Failed invitation emails stay pending and can be resent from the team panel. Invitation delivery uses Supabase Auth SMTP by default, or the Brevo API when server-side Brevo settings are configured.

## Accounting rules implemented

- Customer prices are **GST-inclusive**. Tax is extracted from the document value, not added on top.
- GST period follows the **document date**. Credit notes are reported in their own period.
- Credit notes link to an original invoice. A financial credit note does not automatically add stock; physical return is separate.
- Stock = purchase receipts − issued invoices + received returns + audited stock adjustments.
- Stock value and estimated COGS use the weighted average of recorded acquisition costs; missing historic costs remain estimates.
- Supplier bills and payments are separate ledger records. New bills require a supplier-unique invoice or internal reference; non-cash payments require a transaction reference.
- Issued sales documents are immutable in the database; corrections use credit notes.

## Supabase setup

1. Create a Supabase project.
2. Apply every SQL migration in `supabase/migrations/` in numeric order, including `0023_workspace_team_access.sql` and `0024_team_invitation_delivery.sql`, before deploying the corresponding app version. Migrations after `0001_initial_schema.sql` add business fields, payment controls, inventory adjustments, retry safety, tighter write permissions, owner-managed team access, and invitation delivery/resend state.
3. Create the first auth user, then promote the platform admin by user id:

```sql
update public.profiles
set is_platform_admin = true
where id = (select id from auth.users where email = 'cresco.ecommerce@gmail.com');
```

Promotion is intentionally not automatic by email. Do not grant admin access from client-supplied values.

4. Copy `.env.example` to `.env.local` and add the project URL, publishable key, and server-only service role key. Set `NEXT_PUBLIC_SITE_URL` to the public app origin (not localhost in production). Brevo API settings are optional.
5. Configure Supabase Auth SMTP (`Authentication → Emails → SMTP Settings`) and verify the sender domain with your email provider (for Brevo SMTP: `smtp-relay.brevo.com`, port `587`, Brevo SMTP login/key). With no Brevo API key configured, invitation and access-notification emails use this SMTP connection through the Supabase Auth invite and magic-link templates.
6. Add `<NEXT_PUBLIC_SITE_URL>/auth/accept-invite` and `<NEXT_PUBLIC_SITE_URL>/auth/update-password` to the Supabase Auth redirect allowlist. The invitation page accepts Supabase invite/magic-link sessions as well as `token_hash` links. Password reset requests use cross-browser recovery links, and the update-password page also accepts `token_hash` recovery links if the Reset Password email template is customized.
7. Optional: set `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` on the server to send branded team emails through the Brevo transactional API. Verify the sender domain with SPF/DKIM/DMARC. Keep the service role key and Brevo API key server-side only; all browser reads/writes must be governed by RLS.

The migration creates a private `workspace-documents` Storage bucket. Files must be stored under `<workspace_id>/...`.

## Production readiness

The current browser store loads workspace ledger tables into client memory. This is suitable for a small workspace but needs server-side pagination and aggregate queries before large ledgers or high-volume use. GitHub Actions now runs lint, typecheck, invariant checks, and a production build; database integration/concurrency tests, browser end-to-end tests, load tests, production monitoring, and backup/restore checks are still required. Do not treat a passing local build as evidence of production capacity.

## Data caveats carried into the demo

- Owner-stated capital is **₹26,000**; the workbook shows **₹13,000** opening cash. Reconcile before real import.
- October opening stock and purchase bills are missing. October COGS remains an estimate.
- Meesho settlement, commission, TCS and bank remittance reports are deferred. Cash is explicitly partial.
- October package: 22 invoices ₹10,037, 7 October credit notes ₹3,205, net ₹6,832, net taxable ₹5,789.83, net GST ₹1,042.17.
- Four credit notes in the October folder are dated 5, 6 and 10 November and total ₹1,961. They belong to November.
- Issued grinder invoices use HSN `761510`; the product master is `850940`. Preserve issued values and flag the mismatch.
- TCS reports use `85094010`; normalise only for matching.
- `taxable_shipping` is not additive in the source sample. Confirm with the CA before using it as revenue.
- December order labels: 8 orders, ₹3,092.24, 7 COD / 1 prepaid, all IGST, no settlement.
- Two November Meesho rows in the workbook are provisional.

## Project layout

```text
src/app/(app)/*          Demo routes and shared shell
src/components/*         Demo provider, shell and UI primitives
src/lib/accounting.ts    GST extraction, stock, cash and summaries
src/lib/demo-data.ts     Synthetic seed data
src/lib/permissions.ts   Role permission map
supabase/migrations/*    Production schema, RLS and audit
```

Source business files remain in the repository root: the workbook, GST reports, tax invoices and order labels.
