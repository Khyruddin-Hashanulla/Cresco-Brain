# Production Readiness Report

Date: 2026-12-27
Audit base: commit `9b5092d`, branch `landing-page`, isolated worktree `/Volumes/Others Disk/CRESCO-BRAIN-audit`
Scope: local/demo production build, browser flows, accounting invariants, local PostgreSQL migrations/RLS, atomic persistence, performance, evidence reconciliation, and hosted API checks against the explicitly authorized `CRESCO-BRAIN` project using synthetic records only. Confirmed fixes are applied in the main working tree (uncommitted) and were verified there with lint, typecheck, invariants (52/52), persistence tests (4/4), config tests (3/3), production build (38 routes), fresh migrations 0001–0029, and hosted API smoke tests.

## Final decision

**NO-GO for full live bookkeeping/historical business-data import.** **Controlled local/demo verification and hosted API smoke tests: PASS.** The application is functionally coherent locally, migrations `0001`–`0029` are applied on the linked `CRESCO-BRAIN` project, and hosted synthetic API/RLS/atomic-persistence checks passed and were cleaned up. Release-blocking conditions remain:

- Hosted team invitation/email delivery, password reset, backup/restore, monitoring and realistic hosted load/concurrency were not exercised. The linked `CRESCO-BRAIN` project was used only with explicit user authorization and synthetic records that were removed; it was not an isolated staging project.
- Hosted basic atomic `persist_workspace_changes` success, rollback, retry, cross-workspace, staff/CA and anonymous checks passed; interrupted-network and concurrent multi-user edits remain to be verified.
- Source accounting records remain unresolved with the CA: opening capital ₹26,000 vs ₹13,000, missing October opening stock/purchase bills and Meesho settlement reports, October-folder credit notes dated November, grinder HSN mismatch, and `taxable_shipping` treatment.
- Migration `0007` still requires transactional application; schema drift and full hosted RLS/storage matrix beyond the smoke checks were not audited.
- Demo mode now warns explicitly when localStorage quota is exceeded, but changes still remain memory-only after the warning; the live loader keeps workspace tables in browser memory, and realistic large-ledger load testing/pagination is still required.

The detailed execution evidence is in `docs/production-test-results.md`.

## What passed

| Area | Result |
| --- | --- |
| Lint / typecheck | PASS |
| Invariants | 52/52 PASS |
| Persistence payload unit tests | 4/4 PASS |
| Demo/live mode config tests | 3/3 PASS; explicit `NEXT_PUBLIC_DEMO_MODE=false` now fails closed if Supabase config is missing |
| Production build | PASS (38 routes) |
| Browser flow suites | 79/79 and 80/80 PASS (latest run before the 0029 client rewrite; build revalidated after) |
| Route/theme sweep | 75/75 route × viewport checks PASS, zero console/page/request errors, no horizontal overflow |
| Fresh migrations 0001–0029 on local PG16 | PASS (one transaction per file) |
| Local RLS / DB functional suite | 12/12 groups PASS on fresh 0001–0029 database after enabling storage RLS |
| Atomic workspace persistence SQL checks | PASS — success path, rollback on late failure, retry idempotency, cross-workspace rejection, CA write block |
| Hosted migration state | PASS — `CRESCO-BRAIN` remote migration list matches local through `0029` |
| Hosted synthetic API/RLS smoke | PASS — owner success, rollback, retry, cross-workspace rejection, staff write allowed, CA/anon blocked; synthetic users/workspaces/audits cleaned up |
| Order-transaction and CA-month SQL checks | PASS (separate local fixtures) |
| Demo quota handling | PASS — explicit amber alert appears while unsaved changes remain memory-only |
| Production, permissions, immutable documents, stock and return rules | Verified by invariants + browser flows |
| Local demo performance | 100 rows: 96 ms; 1,000 rows: 461 ms; 10,000/50,000 rows exceed localStorage quota and now warn explicitly |

## Confirmed findings

| ID | Severity | Finding | Status / evidence |
| --- | --- | --- | --- |
| P1-01 | P1 | Meesho atomic import RPC always failed for non-empty payloads with `invalid input syntax for type json` because the allow-list expression parsed as `item->'data' - array[...]` without parentheses. | **Fixed** in `0027_import_allowlist_and_workspace_guards.sql`; DB suite group 9 PASS. |
| P1-02 | P1 | Cross-workspace parent integrity was not enforced: a member could insert child rows (e.g. `sale_lines`) tagged with their workspace while referencing another workspace's parent row/UUID, if known. | **Fixed** in migration 0027 with same-workspace triggers for sale, purchase, stock, order, listing, import and payout references; DB suite group 12 PASS. |
| P1-03 | P1 | Marketplace import duplicate handling could stage/post duplicate platform order/SKU rows, risking duplicate invoices. | **Fixed** in `src/components/demo-provider.tsx` (normalized platform/order/SKU key, existing-invoice and in-batch order guards); flow suites PASS including injected duplicate ready rows. |
| P1-04 | P1 | Posted marketplace lines could lose raw row description/HSN and fall back to product-master values (`761510` vs `850940`). | **Fixed** in `src/lib/accounting.ts` (`makeSaleLine` overrides) and provider persistence; new invariant + flow suite checks PASS. |
| P1-05 | P1 | Staff could open `/ca-pack`; route was not guarded at the page level despite permission rules. | **Fixed** in `src/components/ca-pack-coming-soon.tsx` with role guard + AccessDenied; flows1 PASS. |
| P2-01 | P2 | CA read-only products empty state told users to “Use Adjust stock”, a control CA cannot use. | **Fixed** in `src/app/(app)/products/page.tsx`; flows1 PASS. |
| P2-02 | P2 | AccessDenied copy told blocked users to switch to CA role even when blocked for being CA, and was not accurate for all restricted cases. | **Fixed** in `src/components/ui.tsx`; flows PASS. |
| P2-03 | P2 | Capital discrepancy warning remained visible when capital was set to the authoritative workbook value ₹13,000. | **Fixed** in `settings-page-content.tsx`; warning now only when capital ≠ ₹13,000; flows2 PASS. |
| P2-04 | P2 | Duplicate-skipped staging notice could imply rows were added when none were staged. | **Fixed** in `src/app/(app)/imports/page.tsx` (returns added count, accurate notices); flows PASS. |
| P1-06 | P1 | **Fixed; extended failure/concurrency checks pending:** Live persistence now builds one delta payload and calls one atomic `persist_workspace_changes` RPC for workspace, products/listings, suppliers, purchases, payments/invoice updates, existing sale documents, order activity, expenses, imports and stock adjustments. A later failure rolls back all earlier writes in the same transaction. | Fixed in `supabase/migrations/0029_atomic_workspace_persistence.sql` and `src/lib/supabase/persist-live-changes.ts`; local SQL/unit checks pass, hosted migration 0029 is applied, and hosted synthetic API success/rollback/retry/tenant/role checks pass. Concurrent edits and interrupted-network recovery remain to be tested. |
| P2-05 | P2 | **Partially fixed:** Demo mode localStorage quota fails between 1,000 and 10,000 synthetic import rows (5.87 MB at 10,000 rows → `QuotaExceededError`); changes remain memory-only after showing the new explicit warning. Live mode still loads ledger tables into client memory. | Quota handling and amber `role="alert"` warning verified in browser; server-side pagination/aggregates and realistic hosted load testing remain open. |
| P2-06 | P3 | **Open operational note:** Migration `0007` uses `create temporary table ... on commit drop` and fails if applied outside a transaction. | Apply migration files with a transactional runner (`psql -1` verified locally) and confirm hosted Supabase CLI behavior. |

No confirmed P0 defect was found in the inspected application or local schema.

## Accounting and source-data review

The repository documentation records unresolved source-data issues that prevent signing off business figures:

- Opening capital: user states ₹26,000; workbook states ₹13,000. The app flags the difference and does not silently overwrite.
- October opening stock and purchase bills are missing; October COGS remains an estimate.
- Meesho settlement, commission, TCS and bank remittance reports are missing; cash position is explicitly partial.
- Documented October package: 22 invoices ₹10,037; 7 October credit notes ₹3,205; net ₹6,832; net taxable ₹5,789.83; net GST ₹1,042.17. The demo seed is synthetic (3 invoices + 1 credit note), not a replacement for reconciling the workbook.
- Four credit notes in the October folder are dated 5, 6 and 10 November (₹1,961 total); they belong to November. Credit notes follow their document date and do not add stock.
- Grinder invoices used HSN `761510`; product master uses `850940`. Both values are preserved; issued values are not silently rewritten. TCS `85094010` is normalized only for matching.
- `taxable_shipping` is not additive in the source sample; no code path found in this audit treats it as revenue. Confirm with the CA before import.

Accounting invariants that passed: GST-inclusive extraction (never add tax on top), credit notes in their own period, stock only from issued invoices / physical returns / received credit-note returns, physical return date controlling stock, immutable issued documents, role permissions, CA month lock, and cash/payout reconciliation cases.

## Pre-launch conditions (must close before GO)

1. **Hosted Supabase verification:** Linked remote migrations now match local through `0029`; complete an isolated staging/production-readiness audit of schema drift, default grants/revokes, storage bucket policies, and the full hosted RLS matrix before release.
2. **Auth and team lifecycle:** Password sign-in and authenticated RPCs are verified for synthetic hosted users; still test signup, magic links, password reset, invite/accept, duplicate invite handling, role changes/removal, SMTP/Brevo deliverability, and blocked/unauthorized access on the hosted deployment.
3. **Atomic live writes:** Hosted synthetic `persist_workspace_changes` success, rollback, retry, cross-workspace and staff/CA/anon checks passed; still test concurrent edits, interrupted network saves, duplicate imports at scale, and UI/server state agreement after failures.
4. **CA reconciliation gate:** Decide opening capital, obtain missing October opening stock/purchase bills and Meesho settlement reports, confirm treatment of `taxable_shipping` and HSN aliases, and reconcile stock/GST/cash/payout totals to source documents before importing real data.
5. **Scale and performance:** Run realistic seeded workspaces (at least 1k/10k/50k rows) against hosted/staging with pagination and aggregate queries; verify memory/CPU and interaction latency; replace the remaining demo memory-only fallback after quota warnings with a durable save/export path.
6. **Operational readiness:** Rehearse backup restore to a separate project/database, document recovery time/point objectives, configure monitoring/alerting/error tracking, and verify production environment flags (`NEXT_PUBLIC_DEMO_MODE` and Supabase URL/keys) prevent accidental demo or live leakage.
7. **Browser/accessibility matrix:** Smoke test target browsers (Safari, Firefox, Chrome/Edge, mobile widths) and review keyboard/focus/contrast with assistive technology.
8. **Release migration check:** Apply `0027`, `0028`, and `0029`; confirm `0007` transaction handling; record migration checksums/state in the deployment runbook.

## Go-live checklist

- [ ] CA/user sign-off on reconciled source figures and opening balances
- [ ] Hosted migrations 0001–0029 applied (done) and full schema-drift/RLS audit signed off
- [ ] Hosted auth, invite and email flows verified end-to-end (password login smoke passed; email/invite pending)
- [ ] Live persistence atomicity/failure recovery verified (hosted smoke passed; concurrency and interrupted-network recovery pending)
- [ ] Backup restore rehearsal passed
- [ ] Monitoring, logging and alerting enabled
- [ ] Load test and browser/accessibility checks signed off
- [ ] Production environment flags and secrets verified server-side only
- [ ] Representative historical import dry-run reconciled against source totals
- [ ] Rollback/incident procedure and go-live owner assigned

Until all conditions above are closed, use the app only for local/demo verification or an explicitly controlled staging exercise, not live bookkeeping.
