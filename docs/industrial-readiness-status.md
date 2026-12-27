# Industrial readiness status

## Decision

Controlled local/demo use and hosted API smoke verification are passing. Full production acceptance remains on hold pending CA/source reconciliation, hosted email/backup/load/concurrency checks and owner acceptance.

## Verified

- Linked Supabase migration list now matches local through 0029; `0029_atomic_workspace_persistence.sql` was applied to `CRESCO-BRAIN` after dry-run confirmation.
- 68 automated tests passed across the local suites (invariants 52/52, persistence payload 4/4, business/buyer/CA-period 9/9, demo/live config 3/3) along with lint, typecheck and production build.
- Fresh local migrations 0001–0029 pass one transaction per file; local RLS functional suite passes 12/12 after enabling storage RLS, and `scripts/check-persist-workspace-changes.sql` passes rollback/retry/tenant/role checks.
- Hosted synthetic API checks on `CRESCO-BRAIN` passed: owner full `persist_workspace_changes`, rollback, retry idempotency, cross-workspace rejection, staff write allowed, CA write blocked and anonymous RPC blocked. Synthetic users/workspaces/audits were cleaned up.
- The local signed-in CA Pack loaded the buyer and HSN review controls.
- An isolated PostgreSQL fixture verified the buyer migration, a B2B insert and rollback of a deliberately failed multi-document save.
- 80 randomized comparisons produced identical dashboard results before and after the calculation optimization; browser route sweep passed 75/75 and demo quota warning was verified.

## Synthetic calculation benchmark

The fixture uses one product, linked marketplace orders and invoices, one opening stock adjustment and no purchase bills. Totals were checked at each size.

| Invoices and linked orders | Dashboard calculation |
| --- | --- |
| 1,000 each | 14 ms |
| 10,000 each | 79 ms |
| 50,000 each | 370 ms |

These measurements cover in-process calculations on this machine. They do not establish hosted database, network, browser rendering, concurrent usage or recovery performance.

## Outstanding acceptance evidence

- Reconcile cash and bank statements, including opening cash and recorded settlements. The December workspace previously displayed a negative estimated closing cash balance of ₹30,954.78.
- Check legacy buyer classifications and GSTINs against original invoices. The December review displayed three unclassified documents.
- Reconcile returns, credit notes, stock receipts and GSTR-2B with source documents. CA review and filing remain independent decisions.
- Exercise hosted concurrent edits, interrupted-network saves, large imports, email/invite delivery and restoration of a backup. Basic hosted atomic RPC rollback/retry and role checks have passed with synthetic cleanup, but they do not cover multi-user concurrency or recovery operations.
- Obtain owner and CA acceptance before relying on the app as the sole accounting source.

No live business records were changed during these checks.
