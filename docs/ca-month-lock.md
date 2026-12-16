# CA monthly export and month lock

Migration `0014_ca_month_lock.sql` adds owner-only month snapshots and locking. The CA Pack page can export a CSV with source rows for sales documents and credit notes, purchase bills, expenses, Meesho order rows, Meesho payment rows, and inspected returns. The Meesho raw details are only the sanitized allow-list fields stored by the importer.

Locking stores a JSON snapshot plus an MD5 fingerprint and writes an audit event. Database triggers prevent inserts, updates, and deletes in the locked month for sales documents and lines, purchases and lines, expenses, stock adjustments, Meesho import rows, and return inspections. Unlocking requires a reason and creates an audit record. Estimated settlements remain estimates; this export is a source pack, not a filing or a bank reconciliation.

## Apply and verify safely

1. Use the separate development Supabase project described in `meesho-import-dev-setup.md`; back up production before later production rollout.
2. Apply migrations `0010` through `0014` to development in numeric order.
3. In the app, select a test month and load the pack. Compare its CSV rows with the source Sales, Purchases, Expenses, Imports, and return inspection records.
4. Lock the test month, export again, then try editing a dated sale, purchase, expense, Meesho row, and return inspection. Each dated edit must fail with a locked-month message. Verify a record in another month still edits.
5. Unlock with a reason. Confirm the audit log contains both lock and unlock events, then confirm the previously blocked edits can proceed.
6. Re-lock and compare the exported snapshot hash and source content. The lock operation is idempotent while the lock exists.

## Rollback

Export every locked month's CSV before rollback. Unlock months through the UI with a correction reason and preserve the unlock audit events. A schema rollback requires dropping the nine `ca_month_guard_*` triggers, `ca_month_locks`, and functions created by migration 0014. This removes the frozen snapshots; the audit log keeps lock/unlock event metadata but not the full snapshot. Do not run rollback against production without a full database backup and exported lock snapshots.

The SQL migration and trigger behavior have not been executed against a PostgreSQL/Supabase database in this phase. Validate on development before any production use.
