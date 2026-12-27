# Production Test Results

Date: 2026-12-27 (initial audit 2026-12-26)
Base commit: `9b5092d` (isolated worktree `/Volumes/Others Disk/CRESCO-BRAIN-audit`; current fixes in main working tree are uncommitted)
App: Next.js 16.5.1, React 19.3.1
Database: local PostgreSQL 16 with Supabase `auth` / `storage` stubs
Browser: Microsoft Edge (Chromium) via Puppeteer

No existing live business data was modified. On 2026-12-27 the linked `CRESCO-BRAIN` project was used with explicit user authorization for migration `0029` and synthetic API/RLS checks; synthetic rows were removed and cleanup verified. Remaining hosted checks are marked NOT RUN.

## Automated checks

| Check | Command / location | Result |
| --- | --- | --- |
| Lint | `npm run lint` | PASS |
| Typecheck | `npm run typecheck` | PASS |
| Invariants | `npm run check:invariants` | PASS — 52/52 (was 51/51 before adding sale-line override regression) |
| Persistence payload tests | `npm run check:persistence` | PASS — 4/4 |
| Demo/live mode config tests | `npm run check:config` | PASS — 3/3 (explicit `false` now fails closed to live mode if Supabase config is missing) |
| Production build | `npm run build` | PASS — 38 routes/pages generated |
| Order transaction SQL check | `scripts/check-order-transaction.sql` on local PG16 | PASS (exit 0) |
| CA month-order SQL check | `scripts/check-ca-month-orders.sql` on local PG16 | PASS (exit 0) |
| Fresh migration apply | all 29 files `0001`–`0029` on fresh DB, one transaction per file | PASS |
| RLS / DB functional suite | `/tmp/cresco-rls-test.sql` on fresh 0001–0029 DB | PASS — 12/12 groups after enabling `storage.objects` RLS |
| Atomic workspace persistence SQL check | `scripts/check-persist-workspace-changes.sql` on local PG16 | PASS — success, rollback, idempotent retry, cross-workspace rejection, CA write block |
| Hosted migration state | `supabase migration list` against linked `CRESCO-BRAIN` | PASS — all local migrations through `0029` match remote |
| Hosted API/RLS smoke | `/tmp/cresco-hosted-check.cjs` against linked `CRESCO-BRAIN` with explicit authorization | PASS — synthetic owner full RPC, rollback, retry, cross-workspace rejection, staff write allowed, CA/anon blocked; cleanup verified |
| Browser flow suite 1 | `/tmp/cresco-verify-flows/flows1.mjs` (patched for port 3101 and current CA Pack assertion) | PASS — 79/79 |
| Browser flow suite 2 | `/tmp/cresco-verify-flows/flows2.mjs` | PASS — 80/80 |
| Route/theme sweep | `/tmp/cresco-verify-artifacts/verify-report.json` | PASS — 75/75 route × viewport checks, 0 console/page/failed-request/HTTP>=400 errors, no horizontal overflow |
| Quota warning check | `/tmp/cresco-verify-artifacts/quota-report.json` | PASS — 5,231,970 chars reached quota; amber alert shown; changes kept in memory only |
| Performance sweep | `/tmp/cresco-audit-tools/perf.mjs` | Completed — see below; localStorage quota exceeded at 10,000 synthetic import rows |

## Browser flow coverage

### Flow suite 1 — 79/79 PASS

Covered:

- Dark/light theme persistence, contrast/background change, and no horizontal overflow across routes.
- Role gating for owner/staff/CA: navigation filtering, restricted views, AccessDenied copy, read-only controls and blocked actions.
- Sales, purchases, supplier payments, reversals, payment modal validation, stock adjustments, reconciliation, imports, marketplace summary, CA Pack, settings and team access.
- Class Ordered/Unpaid/Part Paid products and outstanding balance calculations.
- Duplicate import handling, duplicate-safe staging/posting, and raw marketplace description/HSN retention.
- Correct behavior after fixes: Staff blocked from `/ca-pack`; CA products empty-state copy; CA AccessDenied copy; capital warning only when capital differs from the workbook ₹13,000.

### Flow suite 2 — 80/80 PASS

Covered:

- Business defaults and marketplace preferences persistence, pricing/inclusive-tax calculations, negative-value validation.
- Order lifecycle create/transition/expand/details, return handling, and resellable return stock date (physical receipt date `2026-12-07`).
- Credit note/refund/stock-return separation, CA month locks, imports, backup/restore, archive validation, audit entries.
- Duplicate-row injection during import staging and posting: duplicate ready rows produced only one invoice for the order.
- Raw HSN `761510` and raw marketplace description preserved after posting.
- CA/Staff/Owner permission boundaries and role switching.

### Route sweep — 75/75 clean

All 15 routes were loaded at 375, 768, 1024, 1280 and 1440 widths. Every status was `200` or `304`; every route/viewport had `errors=0 console=0 failed=0 http=0` and `overflow=false`, including `/products` at 768px. The theme toggle changed background/theme state and survived reload under the flow suite.

## Database migration and RLS results

### Migration apply

- Created a fresh local database from minimal Supabase `auth`/`storage` stubs.
- Added Supabase-equivalent default table/sequence grants for `anon`, `authenticated`, and `service_role` before applying migrations, then enabled RLS on `storage.objects`.
- Applied all migration files `0001` through `0029` with `psql -1`, stopping on first error. All passed.
- Important operational note: `0007_atomic_supplier_payments.sql` uses `create temporary table ... on commit drop`. Applying it in autocommit mode fails; each migration must run inside a transaction (or the production migration runner must guarantee transactionality). Confirm this on hosted Supabase/CLI before production.
- Template-clone caveat: the pre-existing template DB had broad `authenticated` table grants re-applied after migrations, so the RLS team-membership check failed there until rights were corrected. The authoritative RLS run above used a clean database with Supabase-equivalent default privileges created before migrations and `storage.objects` RLS enabled; any staging template must preserve migration revokes.

### RLS / functional suite — 12/12 PASS

| Group | Result | Notes |
| --- | --- | --- |
| 1. Owner1 tenant isolation and owner reads | PASS | Only own workspace rows visible. |
| 2. Staff own-workspace writes and cross-workspace/owner-only blocks | PASS | Expense writes allowed for own workspace; cross-workspace and owner-only writes blocked. |
| 3. CA read-only | PASS | Reads allowed; inserts/updates/deletes denied. |
| 4. Owner2 isolation + platform admin read-only | PASS | Owner2 isolated; platform admin can read cross-workspace data but cannot write business tables. |
| 5. Profile escalation and direct audit tampering | PASS | Direct profile updates denied by privilege/trigger; audit log insertion/update denied. |
| 6. Issued document immutability | PASS | Issued invoices/lines immutable; drafts editable; payment/settlement status updates allowed. |
| 7. Team management | PASS | Owner-only RPC paths, role validation, audit trigger verified. |
| 8. Stock adjustment RPC | PASS | Owner/staff only, idempotent, non-negative result, workspace-scoped. |
| 9. Meesho import RPC | PASS after migration 0027 | Owner-only, duplicate-safe hash idempotency, conflicting rows flagged. Before fix, every import failed with invalid JSON allow-list syntax. |
| 10. CA month lock/unlock | PASS | Owner-only, blocked affected writes, reasoned audited unlock. |
| 11. Storage document policies | PASS | Read/write follow workspace roles; cross-workspace prefix and CA writes denied. |
| 12. Cross-workspace parent references | PASS after migration 0027 | Sale, purchase, stock, order, import-row and related parent references rejected when parent is in another workspace. |

Test caveats:

- This runs on local PostgreSQL with Supabase stubs, not the hosted Supabase project. Auth JWT claims, Storage API behavior, PostgREST privileges and hosted migration state still require staging verification.
- RLS test fixture grants were configured to emulate Supabase defaults; migrations' explicit `revoke` statements were then allowed to take effect.

## Atomic workspace persistence (local)

`0029_atomic_workspace_persistence.sql` adds `persist_workspace_changes(uuid, jsonb)`, a single security-invoker RPC that validates workspace write permission, applies every changed entity group in one transaction, and validates each upsert count against the caller's workspace. `src/lib/supabase/persist-live-changes.ts` now sends one RPC with the full delta instead of multiple sequential PostgREST/RPC calls.

Verified locally:

- `scripts/check-persist-workspace-changes.sql`: full mixed-entity success path; late inventory failure rolls back workspace, product, expense, import batch, import row and adjustment writes; retry is idempotent; cross-workspace product ID is rejected; CA writes are blocked.
- `scripts/persist-live-changes.test.mts`: empty delta, all RPC key mappings, one-RPC call shape and upstream error propagation pass 4/4.
- `src/lib/supabase/persist-live-changes.ts` typecheck and production build pass.

Not verified locally: actual hosted PostgREST/RLS execution, network interruption between client and RPC, and concurrent multi-user edits.

## Hosted API and migration check (CRESCO-BRAIN, 2026-12-27)

The linked project was used only after explicit user instruction; it was not an isolated staging project. No existing business rows were modified. The check created synthetic owner/staff/CA users and two synthetic workspaces, exercised the hosted PostgREST/Auth/RLS path, then deleted all synthetic workspaces, audit rows and auth users; cleanup verification confirmed no synthetic workspace or audit rows remained.

- `supabase db push` applied `0029_atomic_workspace_persistence.sql` after a dry run confirmed it was the only pending migration; `supabase migration list` now matches local through `0029`.
- Hosted synthetic checks passed: owner `create_workspace` and full multi-entity `persist_workspace_changes`; late-failure rollback; retry idempotency; cross-workspace product rejection; CA write blocked; staff write allowed; anonymous RPC blocked.
- Cleanup passed for synthetic workspaces, audit rows and users.

Still not verified: hosted signup/magic link/password-reset/invite email delivery, concurrent multi-user edits, interrupted-network saves, backup restore, full schema-drift audit and load testing.

## Performance measurements

Synthetic `importRows` state loaded into the demo (`NEXT_PUBLIC_DEMO_MODE=true`) and navigated to `/imports`, waiting for the row count to render.

| Rows | JSON size | Stringify | localStorage setItem | Page render | DOM nodes | JS heap |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 65,779 bytes (64 KB) | 0.8 ms | 0.4 ms | 96 ms | 2,499 | 10.7 MB |
| 1,000 | 589,700 bytes (576 KB) | 1.5 ms | 0.9 ms | 461 ms | 22,299 | 19.5 MB |
| 10,000 | 5,873,901 bytes (5.60 MB) | 16.8 ms | FAILED — `QuotaExceededError` | Not run | — | — |
| 50,000 | 29,425,901 bytes (28.1 MB) | 73.1 ms | FAILED — `QuotaExceededError` | Not run | — | — |

Interpretation:

- The browser localStorage quota blocks persistence between roughly 1,000 and 10,000 import rows on this origin (5.87 MB failed). The demo provider now catches the quota error, continues in memory, and displays an explicit amber alert; reload still loses the unsaved changes.
- Even at 1,000 rows, the import table renders all visible rows at once (22,299 DOM nodes, 461 ms in this environment).
- The live-mode client also loads workspace ledger tables into browser memory; these measurements are not a substitute for live-mode load testing with server-side pagination and aggregate queries.

## Reconciliation checks

These were checked against documented source notes and accounting invariants. Source workbooks and settlement reports were not available for independent recalculation.

| Item | Observed behavior / evidence | Status |
| --- | --- | --- |
| Opening capital | User figure ₹26,000 vs workbook ₹13,000. Demo seed starts at ₹26,000; UI flags difference; setting to ₹13,000 clears warning (flows2). | OPEN — requires CA/user decision; not silently overwritten. |
| October package notes | README records 22 invoices ₹10,037, 7 credit notes ₹3,205, net ₹6,832, taxable ₹5,789.83, GST ₹1,042.17. Demo seed is synthetic (3 invoices + 1 credit note), not the full workbook. | OPEN — missing source workbooks prevent independent full reconciliation. |
| Missing October opening stock/purchase bills | README states missing; October COGS is an estimate. | OPEN — source data gap. |
| Missing Meesho settlement/commission/TCS/bank reports | README states deferred; cash is explicitly partial. | OPEN — source data gap. |
| Four October-folder credit notes dated 5/6/10 Nov (₹1,961) | Credit notes stay in their document-date period; invariants and flows verify November reporting and no October stock addition. | PASS — behavior correct; data caveat documented. |
| Grinder HSN mismatch | Issued invoices use `761510`, master `850940`; raw values preserved on posted lines (flow suite 2); new unit test covers `makeSaleLine` overrides; TCS `85094010` is normalized only for matching. | PASS — raw values preserved and flagged, not silently rewritten. |
| `taxable_shipping` not additive | No code path in this audit adds `taxable_shipping` to revenue; source note says confirm with CA. | OPEN — CA confirmation required before import/reporting use. |
| Credit notes vs stock returns | Credit note does not add stock; only physically received returns affect stock; independent dates verified by invariants. | PASS |
| GST-inclusive pricing | Tax extracted from document total, never added on top; invariant and flow checks pass. | PASS |

## Not run / blocked

- Hosted Supabase Auth flows beyond password sign-in used by synthetic users: signup, magic link, password reset, invite acceptance and email delivery (SMTP/Brevo).
- Full hosted schema-drift/default-privilege/storage-policy audit; the hosted smoke covered authenticated RPC success/rollback/retry/cross-workspace/role checks.
- Concurrent multi-user edits and interrupted-network save recovery. The atomic `persist_workspace_changes` RPC is now verified against both local PostgreSQL failure injection and hosted PostgREST with synthetic cleanup.
- Backup/restore rehearsal on hosted Supabase.
- Production monitoring, alerting, logging and uptime checks.
- Load testing with real network/database at 1k/10k/50k rows.
- Browser matrix beyond Chromium Edge (Safari, Firefox, mobile devices).
- Accessibility audit with assistive technology.

## Reproduction notes

- Source fixes, migrations `0027`–`0029`, and persistence tests are present in the main working tree (`/Volumes/Others Disk/CRESCO-BRAIN`); they are uncommitted. The main working tree was rechecked after integration: lint, typecheck, invariants (52/52), persistence tests (4/4), and production build all PASS.
- Browser suites require an isolated production server with demo mode enabled (`NEXT_PUBLIC_DEMO_MODE=true npm run start -- -p 3100`); the latest patched scratch flow copies used port 3101.
- Temporary logs are under `/tmp/cresco-audit-*`; they are evidence for this audit and are not committed.
- The untracked `docs/production-readiness-review.md` in the main worktree was not modified.
