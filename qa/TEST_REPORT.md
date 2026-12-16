# Cresco Brain QA report

Date: 2026-12-16 (Asia/Kolkata)  
Mode: test and report only. No application source, migration, or config was edited during this QA task. No database writes or destructive git commands were run.

## 1. Environment and discovery

- Stack: Next.js 16.5.1, React 19.3.1, TypeScript 5, Supabase JS/SSR, PostgreSQL migrations; npm package manager; Node v22.16.0, npm 11.4.2.
- Scripts: `npm run dev`, `npm run build`, `npm run lint`, `npm run typecheck`, `npm run check:invariants`. There is no dedicated Playwright or `test` script.
- Supabase configuration variable names observed: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_DEMO_MODE`, `NEXT_PUBLIC_SITE_URL`. No values are reproduced here. QA_EMAIL/QA_PASSWORD were not configured in the supplied environment.
- Routes/pages: `/dashboard`, `/notifications`, `/purchases`, `/products`, `/sales`, `/calculator`, `/expenses`, `/imports`, `/ca-pack`, `/settings`; plus onboarding and auth routes under `/auth/*`, admin pages under `/admin/*`, and API routes for imports, sales, returns, CA pack.
- Sidebar sections match the ten requested business sections; Imports is conditionally shown only when `NEXT_PUBLIC_ENABLE_IMPORTS=true` in `src/components/app-shell.tsx`.
- Migrations present: 0001–0016. The repository includes workspace/member/profile, product/listing, purchase/payment, sale-document/line/charge, expense, import, audit, stock adjustment, Meesho import/return inspection, CA lock, lifecycle order/event, and payout check schema. Functions include workspace/role helpers, purchase payment/creation, stock adjustment, Meesho import/reporting/return inspection/profit, CA month snapshot/lock, plus triggers and workspace RLS policies. Exact applied migration state could not be established: `supabase status` failed because CLI telemetry attempted a blocked write to `~/.supabase/telemetry.json`; no local Supabase instance was started.
- Roadmap search: `cresco-order-lifecycle-brief.md` was not found. `AGENTS.md`, README, `docs/order-lifecycle-rules.md`, plans/memos, and Sales UI rules are present. The local app's invariant includes GST-inclusive extraction, credit-note-period reporting, and no stock addition before physical receipt.
- Login and browser UI were not exercised. QA_EMAIL/QA_PASSWORD are absent; database target appears configured through environment variables, but could be live business data. Therefore no auth/browser write test was safe.

### Build health

| Check | Result | Evidence |
|---|---|---|
| `npm run lint` | PASS | Exit 0 |
| `npm run typecheck` | PASS | Exit 0 |
| `npm run check:invariants` | PASS | 20 tests passed, 0 failed |
| `npm run build` | BLOCKED | Next build failed opening `/Volumes/Others Disk/CRESCO-BRAIN/.next/trace` with EPERM; build directory was not writable. This is an environment/write permission failure, not a demonstrated compile failure. |
| `supabase status` | BLOCKED | CLI was unable to write telemetry under `~/.supabase`; applied migrations remain unknown. |
| Browser start/console/network | BLOCKED | App not started: Next build output is not writable and no separate safe DB/test configuration was established. No screenshots or browser console observations. |

## 2. Roadmap coverage matrix

“DONE” is code-level implementation presence, not runtime proof. Runtime-sensitive behavior remains PARTIAL until exercised against a safe test database and real UI. Coverage count: 4 DONE, 21 PARTIAL, 6 MISSING; 25/31 (80.6%) have at least some implementation. No requirement is claimed behaviorally PASS based solely on source inspection.

| ID | Requirement | Expected location | Status | Evidence |
|---|---|---|---|---|
| R1 | Valid lifecycle transitions | `src/components/demo-provider.tsx` transition maps; Sales order controls | PARTIAL | Transition map exists; no browser/database exercise. |
| R2 | Dated `order_events`; undo reverses cash/stock effects | lifecycle provider, persistence | PARTIAL | Events and one-step undo exist; cash/stock reversal behavior unverified and lifecycle stock-out is absent. |
| R3 | Mandatory unique Order ID per platform; required core fields | migration 0015, order forms | PARTIAL | DB unique constraint and form checks exist; duplicate/error behavior not run. |
| R4 | Record sale has no Paid choice; all new orders start ordered | Sales modal/provider | MISSING | Existing invoice form still accepts payment status; lifecycle create path is separate and does not replace that modal. |
| R5 | Bulk action bar for lifecycle actions | Sales page | PARTIAL | Selection and transition buttons exist; mixed selections, valid-action filtering, return outcome/date handling are not demonstrated. |
| R6 | Expected payout date from effective delivery + configured days | Sales/provider/settings | PARTIAL | Date display uses assumptions; no runtime settings/reload test. |
| R7 | Paid amount defaults to expected; difference stored as adjustment | provider/payout check | MISSING | Different amount is not consistently recorded as per-order `platform_adjustment`; payout flow leaves a global difference. |
| R8 | Cash only on Paid | reports/accounting | PARTIAL | Paid-date reporting path exists; no DB/UI reconciliation run. |
| R9 | Overdue definition | Sales report | PARTIAL | Report computes due/overdue from dates; no runtime date-boundary proof. |
| R10 | Customer return: zero payout, fee setting, linked credit note | provider/CA Pack | PARTIAL | Return fee and matching-invoice credit-note code exists; invoice match is required, fee override and payout/cash outcomes unverified. |
| R11 | RTO no fee/payout, CA review flag | provider/Sales | PARTIAL | Comment and cancellation behavior exist; tax treatment requires CA review and is not validated. |
| R12 | Stock only on received + resellable; write-off otherwise | provider/inventory adjustments | PARTIAL | Receipt outcome paths and ledger adjustment exist; no stock reconciliation test. |
| R13 | Stock deducted on Shipped | order transition | MISSING | No order shipment stock-out movement found. |
| R14 | Purchases/Product cost and missing-cost warning | profit report | MISSING | Current estimated profit falls back to product master purchase price; no warning for absent cost. |
| R15 | Month-range report and requested cards | Sales report | PARTIAL | Month controls/cards are present; report calculations have not been behaviorally compared. |
| R16 | Date basis labels and outcome breakdown | Sales report | PARTIAL | Labels and breakdown present; month boundary and cash basis not verified. |
| R17 | Specified estimated profit formula | Sales report | PARTIAL | Estimate exists but cost sourcing and several lifecycle edge cases differ/are incomplete. |
| R18 | Imports hidden behind feature flag, code/tables retained | App shell/routes | DONE | `IMPORTS_ENABLED` defaults false from env; route and migrations remain. Direct URL behavior not browser-tested. |
| R19 | CA Pack return fee/write-off/counts, retain draft badge and GST rules | CA Pack | DONE | Three metrics were added; static inspection only, no CA export reconciliation. |
| R20 | Readable statuses, no raw `not_settled` | Sales labels | PARTIAL | Lifecycle uses underscore replacement; document settlement labels may still surface raw enum values. |
| R21 | Bulk paste `OrderID, State`, preview, duplicate handling, one DB transaction | Sales/provider | PARTIAL | Prompt preview and one local state update exist; state parsing and server-side atomic transaction are absent. |
| R22 | Assumed delivery defaults/label/replacement, no cash from assumption | Sales/provider | PARTIAL | Assumed date display and confirmed-date action exist; settings and persisted cash behavior not run. |
| R23 | Needs attention list and count badge | Sales page | PARTIAL | Amber count notice exists, but not an actionable list/badge as specified. |
| R24 | Delivered count includes confirmed + assumed with assumed sublabel | Sales report | PARTIAL | Count text includes assumed count; no independent scenario run. |
| R25 | Full payout check flow incl period, selection, allocation/unallocated | Sales/provider/payout_checks | PARTIAL | Simplified Meesho-only prompt and unallocated difference exist; platform/period selection, deselection, allocation, and reconciliation are missing. |
| R26 | All lifecycle settings exist, save, reload, affect behavior | Settings/workspace | MISSING | No complete controls for timing/deduction/default return fee were found. |
| R27 | Inclusive GST extraction; intrastate CGST/SGST; interstate IGST | `src/lib/accounting.ts`, tests | DONE | Existing invariant tests pass for GST extraction; exact requested WB/Maharashtra scenario not run through UI. |
| R28 | Credit note belongs to own period and links original | accounting/provider | DONE | Existing invariant test “credit notes stay in their own period” passes. |
| R29 | Financial credit note and physical return separate | accounting/Sales | DONE | Existing invariant test confirms stock only after received return; UI flow not exercised. |
| R30 | HSN and GST from product master | Sales/provider | PARTIAL | Existing sale-line helper uses product master; grinder master/invoice mismatch caveat exists. |
| R31 | Auth, Owner, workspace isolation and RLS | auth + migrations | PARTIAL | RLS policies and role helpers exist; logged-out/direct API/cross-workspace tests blocked. |

## 3. Test results

| ID | Section | Steps | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|
| T01 | Build | Run `npm run lint`. | Lint completes with no errors. | Exit 0. | PASS | Command output (no diagnostics). |
| T02 | Build | Run `npm run typecheck`. | TypeScript completes without errors. | Exit 0. | PASS | Command output. |
| T03 | Unit tests | Run `npm run check:invariants`. | All existing invariants pass. | 20 passed, 0 failed. | PASS | TAP output: test numbers 1–20, final `# pass 20`, `# fail 0`. |
| T04 | Build | Run `npm run build`. | Production build completes. | Next failed opening `.next/trace` with EPERM because build directory is not writable. | BLOCKED | Build command output; exact EPERM path recorded above. |
| T05 | Database | Run `supabase status`. | Report local DB state and applied migrations. | CLI failed writing telemetry under `~/.supabase`; no local DB started. | BLOCKED | CLI error output. |
| T06 | Auth/UI | Open app, sign in as Owner, visit sections and inspect console/network. | Authenticated page behavior and no console/request errors. | Not run: QA credentials absent and target not confirmed safe. | BLOCKED | Environment variable names; no QA_EMAIL/QA_PASSWORD configured. |
| T07 | Data safety | Capture DB/UI baseline, run QA-tagged writes, clean only QA rows, verify baseline restored. | Baseline/final totals reconcile exactly. | No writes. Baseline values unavailable; target may be live. | BLOCKED-SAFETY | `qa/baseline.json`, `qa/created-data.json`. |
| T08 | Responsive UI | Inspect at 390px and 1440px; keyboard-check forms. | No page-level horizontal overflow; forms usable. | Not run because browser was not started. | BLOCKED | No screenshot/browser session. |
| T09 | Scenarios | Run S1–S18 in isolated DB and compare UI and SQL. | All stated dates, money, GST, stock and cash agree. | Not run; no isolated DB or QA credentials. | BLOCKED | No DB write/read test executed. |
| T10 | Imports | Inspect feature flag and directly open `/imports`. | Sidebar hidden by default; retained route behaves intentionally. | Static flag indicates hidden by default; direct URL behavior not run. | PARTIAL | `src/components/app-shell.tsx`, `IMPORTS_ENABLED`. |

The 20 invariant cases exercise inclusive GST extraction, idempotent import parsing, credit-note periods, return-stock helpers, purchase totals/payments, stock balances, date validation, CSV safety, assumed dates and payout difference arithmetic. They are existing unit/invariant checks and do not substitute for UI/DB scenario tests.

The build and Supabase CLI failures were not retried: both fail due protected filesystem paths, and retrying without changed permissions cannot add evidence. No application runtime failure is inferred from either environment error.

## 4. Failures in detail

### F01 — High: Lifecycle shipment does not decrement inventory

- Steps: create an order and mark it shipped; compare stock movement ledger.
- Expected: shipped transition writes a negative quantity adjustment.
- Actual: status/event changes are recorded, but no stock-out adjustment is created by the lifecycle transition.
- Evidence: `src/components/demo-provider.tsx` transition handler; only the resellable return path creates an inventory adjustment.
- Suggested fix: atomically validate available quantity and add a negative adjustment with stable idempotency tied to order/event; reverse it on undo.

### F02 — High: Record sale still follows invoice/payment workflow

- Expected: mandatory marketplace Order ID and every new order starts ordered, with no Paid choice.
- Actual: legacy invoice form remains separate and includes a payment status choice. Lifecycle order creation is a separate flow.
- Evidence: `src/app/(app)/sales/page.tsx`, RecordSaleModal near lines 620–800.
- Suggested fix: unify the create-order workflow or explicitly distinguish operational order capture from invoice issuance and remove the Paid choice for marketplace orders.

### F03 — High: Payout reconciliation cannot allocate differences

- Expected: choose platform/period/orders, optionally assign delta to an order; otherwise persist a visible unallocated amount and reconcile actual cash.
- Actual: the UI is Meesho-only, selects all due records, prompts for a total, and keeps a global difference; no per-order allocation/deselect controls.
- Evidence: Sales report payout button around `src/app/(app)/sales/page.tsx:198`; `payout_checks` schema in migration 0016.
- Suggested fix: dedicated payout-check tab with selectable rows, expected amounts, actual/date, allocation editor and explicit unallocated ledger entry.

### F04 — High: Profit/cost report silently uses product-master cost

- Expected: Purchases/Products cost with weighted average if available; warning when cost is missing.
- Actual: Sales report uses `product.purchasePrice` directly and does not show a missing-cost warning.
- Evidence: Sales report profit reduction around `src/app/(app)/sales/page.tsx:198`.
- Suggested fix: use recorded weighted average cost helper as-of order date; make missing cost an explicit report row/warning.

### F05 — Medium: Needs-attention notice is not an actionable list

- Expected: stale unpaid/unreturned order list plus count badge.
- Actual: one amber notice with count and generic instruction; no order rows or direct actions.
- Evidence: `src/app/(app)/sales/page.tsx:195`.
- Suggested fix: show the matching orders with order ID, age, platform and RTO/return actions.

### F06 — High: Settings required by lifecycle are not all exposed

- Expected: assumed days, payment days, deduction percent/flat and return fee can be changed and persist.
- Actual: reads use defaults from workspace settings, but no complete settings UI was found for these values.
- Evidence: `src/app/(app)/settings/page.tsx` and `src/components/demo-provider.tsx` workspace settings updater.
- Suggested fix: owner-only validated settings controls and persistence tests.

## 5. Cross-section reconciliation

BLOCKED-SAFETY. No known-safe test workspace and no QA credentials were available. Dashboard, Sales, CA Pack, Expenses & Cash, and independent SQL totals were not compared. No business rows were created or modified. Baseline values are null by design; see `qa/baseline.json`.

## 6. Data created and cleanup proof

No rows were created, changed, or deleted. `qa/created-data.json` has an empty `createdRows` list. Cleanup proof is not applicable because no DB connection was exercised. Baseline/final totals are unavailable; attempting to read a potentially live workspace without credentials and a confirmed environment could expose business data, so it was not done.

## 7. Top 10 fixes in priority order

1. Decrement stock on shipped; reverse on undo and prevent negative stock.
2. Complete payout check selection, platform/period, allocated versus unallocated adjustments, and cash ledger reconciliation.
3. Implement per-order expected amount/platform deduction and `platform_adjustment` on Paid.
4. Use purchase-derived weighted cost and show missing-cost warnings in profit.
5. Expose lifecycle settings and prove settings affect due dates/fees after reload.
6. Unify marketplace order creation with mandatory fields; remove Paid from create form.
7. Make bulk paste parser support `OrderID, State`, flag duplicates within paste/database, and write in a server transaction.
8. Add actionable Needs attention list and status count badge.
9. Complete return-after-paid/clawback handling and test undo cash/stock effects.
10. Run browser + DB integration suite on a disposable Supabase project and verify all RLS, responsive, CSV, and CA Pack reconciliations.

## 8. What could not be tested and why

- Production build: blocked by protected `.next` output directory permissions.
- Local migration state: Supabase CLI blocked by protected home telemetry path; no `supabase start` attempted.
- App/browser: not started against a backend because `.env` has configured Supabase variables but it was not established as a disposable QA project; QA credentials absent.
- DB baseline, writes, RLS, cleanup: BLOCKED-SAFETY; no live business rows were touched.
- Notifications, all form/table interactions, exports opened in spreadsheet software, calculator 10-case independent comparison, browser console/network, and responsive screenshots: BLOCKED pending safe authenticated browser session.
- Migration application status: unknown. Files 0001–0016 are present in repository; presence does not prove deployment.

## 9. Summary and sidebar verdicts

### Result counts

- PASS: 3 test IDs (T01 lint, T02 typecheck, T03 suite); T03 contains 20 passing subtests.
- FAIL: 0 confirmed application test failures.
- PARTIAL: 1 (T10 Imports flag inspected statically; direct URL behavior not run).
- NOT_IMPLEMENTED: 0 separately executed test IDs; roadmap omissions are shown in the matrix.
- BLOCKED: 5 test IDs (T04 build, T05 Supabase, T06 auth/UI, T08 responsive, T09 scenarios).
- BLOCKED-SAFETY: 1 (T07 baseline/write/cleanup).

Coverage matrix separately rates requirements as 4 DONE, 21 PARTIAL and 6 MISSING. A zero FAIL count means no executable application test produced a failing assertion; it does not imply release readiness.

### Five most serious problems

1. No stock decrement on shipment (inventory can overstate available units).
2. Payout reconciliation does not support allocation or full period/platform selection.
3. Paid amount differences are not consistently stored per order as platform adjustments.
4. Profit does not use weighted purchase cost and does not warn on missing cost.
5. Lifecycle settings have defaults in migration, but owner controls to update them were not found.

### Sidebar section verdicts

| Section | Verdict | Reason |
|---|---|---|
| Dashboard | Needs fixes | Existing unit checks pass, but live DB-to-dashboard reconciliation and browser flows are blocked. |
| Notifications | Needs fixes | Overdue/low-stock/attention creation and read behavior were not verified. |
| Purchases | Needs fixes | Existing payment invariant suite passes; QA create/edit/delete and stock/cost reconciliation were blocked. |
| Products & Stock | Needs fixes | Stock helper tests pass; shipment stock-out is missing and UI/DB stock reconciliation is untested. |
| Sales | Needs fixes | Major lifecycle gaps R4, R7, R13, R14, R21, R25 remain; exact scenarios were not run. |
| Calculator | Needs fixes | Inclusive GST helper test passes; requested 10 independent UI input combinations were not run. |
| Expenses & Cash | Needs fixes | Return fee expense is present in code; closing cash and order paid-date reconciliation were not run. |
| Imports | Needs fixes | Hidden by default in sidebar source; direct route and import workflow were not browser-tested. |
| CA Pack | Needs fixes | Return metrics exist; draft exports and period reconciliation were not run. |
| Settings | Needs fixes | Lifecycle settings controls were not found; persistence/behavior tests are blocked. |
