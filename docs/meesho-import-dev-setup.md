# Meesho importer: safe development setup

The application reads its Supabase URL and publishable key from environment variables. Put development values in an ignored `.env.local` file; Next.js loads it ahead of `.env`. Never place a service-role key in a `NEXT_PUBLIC_` variable. The importer uses the signed-in user's session and RLS.

## Create an isolated development project

1. Create a new Supabase project dedicated to Cresco development. Do not use the production project URL or credentials.
2. In the new project, copy its project URL and publishable key from its API settings.
3. In the repository, create `.env.local` (already ignored by Git) with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_DEMO_MODE=false`. Leave `SUPABASE_SERVICE_ROLE_KEY` unset.
4. Restart `npm run dev`. At startup, check the console's `[Cresco] Supabase target` host and the project host displayed in the Meesho import preview. Stop if either host is not your development project.
5. In Supabase development project settings, enable the same auth provider(s) used by this app. Sign in and finish workspace onboarding there.

## Copy schema and protect production

1. Before any production schema operation, create a full encrypted database backup using your approved database tooling. Retain it outside the repository and verify that the backup can be listed/restored to a disposable database. Never commit backup files.
2. Obtain source and development Postgres connection strings privately from Supabase. Keep them in shell variables or a password manager; never paste them into chat or commit them.
3. Export the production schema only, for example with `supabase db dump --db-url "$SOURCE_DATABASE_URL" --schema public -f /tmp/cresco-public-schema.sql`. This is a read-only operation against production. Do not use a production connection string for `db push`, `psql` writes, import RPCs, or application `.env.local`.
4. Review the exported schema for environment-specific objects and secrets. Apply it to the empty development database using your approved Postgres restore process, then apply every checked-in migration in order. Do not import production customer/order rows into development; use the supplied samples, which are parsed into an allow-listed structure.
5. Before each migration command, print and verify the target project host. Apply `0010_meesho_import_foundation.sql` and `0011_meesho_atomic_imports.sql` only to the development database first. Confirm the new tables and RLS policies in the development project's SQL editor.
6. Run the verification below. Only after you independently review the dev results, backup, and migration SQL should you decide whether to schedule any production deployment. This checklist does not authorize or perform that deployment.

## Verify imports in development

1. Confirm `.env.local` points to the dev host; confirm startup warning and preview banner show that same host.
2. Sign in as the workspace owner. Try the Imports page as staff/CA accounts and verify they cannot preview or commit.
3. Upload the October order CSV as **Orders**, preview, note added/skipped/error counts, confirm once, then preview and confirm the exact same file again. The second confirm should add 0 and skip all candidate rows.
4. Upload the November payment workbook as **Payments**. Confirm the preview uses only `Order Payments` and excludes the workbook's disclaimer/formula/helper rows. Note validation errors, repeated order references, and unmatched references. Confirm once, then confirm the exact same workbook again; second commit should add 0 and skip all rows.
5. Upload a copy of either file with one source cell changed. Preview should identify the changed row as a possible conflict where its order reference already exists. The original and changed source lines should remain separately reviewable.
6. In the dev SQL editor, verify batch and row counts against the UI. As owner, read the new tables. As an authenticated non-owner, reads should return no rows; anon should have no table/function access. Verify a non-owner RPC call is rejected. Do not test by weakening RLS.
7. Review import history; check that rows added, skipped, and flagged match the commit response. Confirm payment rows are labeled estimates and are not written to Expenses & Cash.

## Rollback

Do not delete imported production data to roll back. In development, take a snapshot first; then drop the RPC and the two `meesho_import_*` tables, and revert the additive hash columns/indexes from migration 0010 if needed. Existing sales, purchases, stock, and generic imports are not altered by these migrations.
