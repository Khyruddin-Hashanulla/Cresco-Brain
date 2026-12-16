# Order lifecycle rules

- Marketplace orders are operational records; issued sales documents remain the GST ledger.
- Orders begin as ordered. Valid transitions are recorded as dated order events; only paid orders count as remitted cash.
- A shipped order uses the configured assumed delivery date until the user confirms delivery. Assumptions never mark cash paid.
- Customer returns create a reverse-fee expense and a credit note when the original invoice can be matched. Stock changes only after receipt and a resellable decision.
- RTO has no reverse fee. Its invoice cancellation is marked `CA REVIEW: RTO tax treatment` and needs CA confirmation.
- Resellable receipts add stock through inventory adjustments. Non-resellable receipts record a purchase-cost write-off.
- Profit and period reporting use order date, except cash reporting, which uses paid date. These estimates are for review, not tax filing.
- Payout check differences remain visible as unallocated reconciliation amounts unless later allocated to orders.
- Imports navigation is disabled unless `NEXT_PUBLIC_ENABLE_IMPORTS=true`; its code and database tables remain available.
