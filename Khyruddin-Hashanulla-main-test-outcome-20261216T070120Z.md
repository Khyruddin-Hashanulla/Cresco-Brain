# Test outcome — Khyruddin-Hashanulla / main — 2026-12-16T07:01:20Z

Feature: Supplier Purchase Payments (multi-payment, history, reversal, derived bill status, initial payment on create).

Mode: browser + static, demo data only (synthetic, local). Live Supabase untouched.

## Result: PASS (1 high bug found & fixed; 1 medium + 3 low deferred)

- Build/typecheck/lint/invariants: PASS (build was failing before fix F01).
- Payment history, reverse, partial+final payment, overpay block, initial-payment create, stock-in, and cash reconciliation all verified in the browser with no console errors.

## Fixed
- F01 (High): `/sales` prerender used `new Date()`, breaking `npm run build`. Deferred to a mount effect. Commit `5e9005e`.

## Deferred (see report)
- F02 (Low): reversed row displays "Reversed · Reversed" when no reason given.
- F03 (Medium): supplier-wise ledger helper unused / no ledger UI.
- F04 (Low): add-purchase invoice date is required with no default and only native validation.
- F05 (Low): overpay block relies on native `max`; no inline error.

Full evidence: `.gstack/qa-reports/run-20261216T065557Z/qa-report-purchases-2026-12-16.md`
