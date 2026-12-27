# Production readiness review

> Update 2026-12-27: this is the initial review snapshot. The local multi-request persistence defect in `persist-live-changes.ts` has since been replaced by the atomic `persist_workspace_changes` RPC (migration 0029), with local SQL/payload tests and hosted synthetic API/RLS checks passing; migration 0029 is applied to the linked project. Hosted email/backup/concurrency, reconciliation and workload checks below remain required.

## Decision

Hold the full business-data import. The local build and accounting tests pass, but live persistence and reconciliation have not been demonstrated against an isolated database.

## Checks performed

| Check | Result |
| --- | --- |
| ESLint | Pass |
| TypeScript | Pass |
| Next.js production build | Pass |
| Accounting and workflow invariants | 51 passed, 0 failed |
| PostgreSQL order transaction test | Blocked |
| PostgreSQL CA month activity test | Blocked |
| Authenticated browser and live database reconciliation | Not verified |
| Backup restoration and load testing | Not verified |

The disposable PostgreSQL instance could not start because the environment denied shared-memory creation. No business database was modified.

## Functional findings

- Some live saves used multiple requests. For example, standalone sale documents, lines and charges were written separately in `persist-live-changes.ts`. **Local update:** all live write groups now go through one atomic `persist_workspace_changes` RPC (migration 0029); local SQL failure injection/retry checks pass. Hosted staging failure and concurrency tests are still required before relying on this path.
- Ledger rows are paged from the database but accumulated in browser memory. Large historical datasets need realistic load measurements and possibly server-side pagination and summaries.
- **Local update:** explicit `NEXT_PUBLIC_DEMO_MODE=false` now fails closed to live mode even if public Supabase config is missing, instead of silently entering demo mode; unset mode still defaults to demo when config is incomplete. Confirm the deployment sets the flag explicitly and is using the intended live workspace before entry.
- The applied migration state and actual live database behavior were not verified. SQL test files exist but did not run in this environment.

## Before full import

1. Use an isolated test workspace and database with all migrations applied. Run both SQL checks and exercise sales, purchases, partial payments, returns, expenses, imports and month locks through the application.
2. Compare database, UI and exported totals for cash, stock, GST and payouts against independently calculated examples. Test interrupted saves, retries, simultaneous edits and duplicate imports.
3. Rehearse importing a representative historical batch and measure loading and saving times.
4. Verify a backup can be restored to a separate database and agree on a recovery procedure.
5. Reconcile source records with the bookkeeper or CA. The repository notes conflicting opening capital figures (₹26,000 versus ₹13,000), missing October opening stock/purchase records and settlement reports, and HSN discrepancies. Confirm which figures apply to your actual records.

Use original invoices and existing books as the source of truth until the checks pass.
