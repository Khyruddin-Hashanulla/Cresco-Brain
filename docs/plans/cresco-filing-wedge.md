<!-- /autoplan restore point: "/Volumes/Others Disk/CRESCO-BRAIN/.gstack/tmp/autoplan/main-autoplan-restore-20261214-104901.md" -->
# Plan: Cresco marketplace GST filing wedge

Source: `docs/memos/cresco-gst-filing-wedge.md` (approved 2026-12-14)
Branch: main
Status: DRAFT (under autoplan review)

## Problem
The owner-operator reconciles marketplace GST books by hand in spreadsheets and WhatsApps the workbook to a CA. It costs hours per month, CA fees, and carries GST-error risk. The app already has the correctness core (GST-inclusive extraction, credit notes, immutability) and the main pages; what's missing is a trustworthy end-to-end month the operator will actually file from.

## Decision (from the approved memo + CEO gate)
Ship the **filing wedge** on localStorage only: sales + purchases + expenses + GST summary + CA export, for **October 2026, output-tax / GSTR-1 working only** (ITC deferred — purchase tax is not modeled and October purchase bills are missing). The export is labeled "Output GST (GSTR-1 working)", never "Net GST/payable". Add a monthly archive export + restore and label localStorage a working copy, not the books of record. Defer import HSN/settlement polish, auth, and Supabase. Success = the operator runs October through the app by 2026-12-21 and files GSTR-1 from its summary/export instead of the spreadsheet.

## Scope — ships now
- Correctness already in place: GST-inclusive tax extraction (never add tax on top), credit notes dated in their own period, issued-document immutability, no stock change on credit note (only a received physical return changes stock).
- A complete sales → purchases → expenses → GST summary → CA export path for **one** selected month.
- Read-only roles remain unable to mutate; imports stay owner-only.
- The CA export is a downloadable, filing-ready summary (per-period, GSTIN/HSN totals as available) the operator trusts.

## Scope — explicitly deferred
- Raw marketplace SKU/description/HSN carry-through and normalization (761510 vs 850940).
- Meesho settlement detail (commission, TCS, bank charges) beyond existing status field.
- Idempotent import dedupe hardening and import audit polish.
- Vitest suite / broad test infra (add only the invariant checks needed to trust the month).
- Auth/onboarding persistence and Supabase wiring (localStorage stays the store).

## Files likely touched
- `src/lib/accounting.ts` (period selection, GST summary correctness).
- `src/components/demo-provider.tsx` (period-scoped accessors, export helpers if needed).
- `src/app/(app)/sales/page.tsx`, `src/app/(app)/purchases/page.tsx`, `src/app/(app)/expenses/page.tsx`, `src/app/(app)/reports/page.tsx` (period filter + export entry points).
- `src/components/ui.tsx` (only if a primitive is genuinely missing).
- `src/lib/types.ts` (only if the export needs a new shape).

## Testing
- Minimal invariant tests for accounting rules (see step 5).
- Manual one-month reconciliation against the spreadsheet (the real acceptance test).
- Lint, typecheck, build gates.

## Risks / open questions
- `taxable_shipping` is not additive in the sample — confirm treatment with the CA before it affects totals.
- Capital is ₹26,000 (user) vs ₹13,000 (workbook) — flagged, never silently overwritten; out of scope for the wedge beyond keeping the flag.
- Missing October opening stock/purchase bills and Meesho settlement reports — the target month must be one with complete exports.
- Export format the CA will accept (CSV vs printable) is unconfirmed.

## Implementation plan
1. **Freeze scope.** Locked target: **October 2026, output-tax (GSTR-1) only**. Record the expected October output totals from the reconciled workbook in a one-page decision note; everything not needed for this filing is out.
2. **Month-scoped data path.** Ensure sales, purchases, and expenses can all be filtered/selected by a single period and that period selection is consistent with the accounting rule (tax period follows the sales document date; credit notes stay in their own period).
3. **GST summary for the month.** Verify `buildGstSummary`/`computeDashboard` in `src/lib/accounting.ts` produce period totals from inclusive prices only; fix any period-selection or credit-note leakage bug found.
4. **CA export.** Produce a downloadable export (CSV or printable) for the selected period: document register (invoices + credit notes), tax summary by rate/HSN as available, and expense totals. No new library; reuse existing export/util patterns.
5. **Correctness guard rails for the wedge.** Add minimal invariant checks (lightweight script or a few Vitest cases if Vitest is present) covering: inclusive extraction, credit-note period inclusion/exclusion, immutability, and stock-return behavior.
6. **Reconcile with the spreadsheet.** Run the chosen month, compare line-by-line with the spreadsheet, log every mismatch as the spec, fix correctness first.
7. **Verify.** `npm run lint`, `npm run typecheck`, `npm run build` pass; manually walk the one-month path end-to-end in the dev server.

## Review record

<!-- autoplan-accepted:ceo -->
- Name the target month and filing scope before coding; record expected output totals in a one-page decision note. Verify: decision note exists and matches the exported period.
- Relabel "Net GST" as output-tax-only OR add purchase GST/ITC capture; export must state what is included/excluded. Verify: export header declares inclusions.
- Introduce one `FilingPeriod` object consumed by every page and the export; remove hardcoded `2026-12-31`. Verify: grep finds no hardcoded period end; pages share the period source.
- One shared CSV writer with escaping + UTF-8 BOM; confirm the CA-accepted format first; target the existing `ca-pack` surface, not a new `reports` route. Verify: round-trip CSV test; no duplicate export path.
- Operationalize reconciliation: exact workbook/sheets, signed expected-output table, mismatch disposition log; mismatch count + CA sign-off = exit.
- Require a monthly downloadable archive + restore; label localStorage a working copy, not the books of record.
- Add one executable `check:invariants` (node --test or existing toolchain) and wire it into verify; cover inclusive extraction, cross-period credit notes, stock-return behavior, and provider-level immutability of issued documents.
- Keep one marketplace-native element in the wedge (Meesho import → reconciliation diff preserving raw HSN); never silently merge HSN aliases; exclude/flag `taxable_shipping` pending CA.
- Exclude cash/profit from the filing export unless opening balances are modeled.
<!-- /autoplan-accepted:ceo -->

CEO review (in-host; Codex unavailable → N/A): 2 critical, 6 high, 4 medium findings captured in `.gstack/tmp/autoplan/ceo-review.md`. Reality: 7/7 rows, verdict=complete, unverified=1 (target month).

<!-- autoplan-accepted:eng -->
- Step 0 load path: either un-defer minimum import correctness (preserve customer state, tax type, document date, row tax; reject missing date) or ship a deterministic October fixture (22 invoices + 7 credit notes) + manual-entry instructions. Acceptance asserts row counts and totals. Verify: fixture/posted counts = 22/7.
- Define exact October bounds in the decision note (calendar `2026-10-01..31` recommended, pre-registration treatment stated) and encode one `FilingPeriod`; all screens/export read it. Verify: no hardcoded `2026-12-31`.
- Relabel artifact "Output GST working paper — not upload-ready"; B2C-only; list schema gaps; obtain CA sign-off that a working paper is acceptable. Verify: export header text.
- `monthBounds()` + ISO/`from<=to` validation; fail closed on empty/inverted/malformed. Verify: boundary tests.
- Single `src/lib/csv.ts` (RFC4180, BOM, formula guard, stable columns, raw numbers/ISO dates, manifest header); separate summary/register files. Verify: round-trip tests incl. `=SUM()`.
- `npm run check:invariants` wired into Step 7 (extract provider mutations into pure reducers + `node --test`, or add Vitest devDep). Define immutability = only `settlementStatus`/`stockReturnStatus` may change; all business bytes identical. Verify: invariants run in CI/verify.
- Stock filtering by `status==="issued"` in `getStockForProduct`; test draft/cancelled invoice and pending CN.
- Idempotent import posting (compute ready rows inside functional setState; skip existing `doc_imp_*`); or declare manual load and drop imports.
- Export is a period-scoped archive + restore path; label localStorage a working copy; validate/migrate storage shape; audit every export (incl. read-only roles).
- Perf: `useMemo` ca-pack on `[state, period]`; single-pass stock; keep cash/profit out of the filing artifact.
- No server export route this phase; client role gating is UX, not security; never expose service-role key.
<!-- /autoplan-accepted:eng -->

Eng review (in-host; Codex N/A): 3 critical, 6 high, 6 medium findings captured in `.gstack/tmp/autoplan/eng-review.md`. Test plan: `~/.gstack/projects/CRESCO-BRAIN/khyruddinhashanulla-main-eng-review-test-plan-20261214-110331.md`. Reality: 7/7 rows, verdict=complete.

