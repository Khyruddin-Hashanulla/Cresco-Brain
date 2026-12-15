<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:cresco-project-rules -->

## Cresco project rules

### Commands
- `npm run dev` — local demo.
- `npm run lint` — ESLint must pass.
- `npm run typecheck` — TypeScript must pass.
- `npm run build` — production build must pass.

### Architecture
- App routes live in `src/app/(app)/`; the shared shell is `src/components/app-shell.tsx`.
- Demo data is synthetic and local-only: `src/lib/demo-data.ts`, persisted by `src/components/demo-provider.tsx`.
- Accounting rules live in `src/lib/accounting.ts`. Do not re-implement tax extraction in components.
- Roles and permissions live in `src/lib/permissions.ts`.
- Production schema and RLS live in `supabase/migrations/`. Never weaken RLS to make a demo page work.

### Business invariants
- GST-inclusive prices: extract tax from the document total. Do not add GST on top.
- Tax period follows the sales document date; credit notes stay in their own period.
- A credit note does not add stock. Only a received physical return changes stock.
- Preserve raw marketplace SKU, description and HSN values. Normalise only in reporting views.
- Marketplace imports are one-way, idempotent, duplicate-safe and audited.
- Issued sales documents are immutable; corrections use credit notes.
- Staff may manage daily sales, purchases, stock and expenses. They must not see P&L, imports, CA pack or settings.
- CA is read-only. Platform admin is read-only and audited.

### Source data caveats
- Capital: user says ₹26,000; workbook shows ₹13,000. Flag, do not silently overwrite.
- October opening stock/purchase bills and Meesho settlement reports are missing.
- Four October-folder credit notes are dated in November and belong to November.
- Grinder HSN: issued invoices `761510`; master `850940`. Preserve both.
- `taxable_shipping` is not additive in the sample; confirm with the CA.

### Style
- Use existing UI primitives from `src/components/ui.tsx`.
- No new libraries without checking `package.json` and existing patterns.
- Do not add comments unless they explain a non-obvious business rule.
- Never expose the Supabase service role key to the browser.

<!-- END:cresco-project-rules -->
