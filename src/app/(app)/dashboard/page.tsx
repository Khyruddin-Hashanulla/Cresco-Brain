"use client";

import Link from "next/link";
import {
  ArrowRight,
  BadgeIndianRupee,
  FileText,
  PackageOpen,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  StatCard,
  secondaryButtonClass,
} from "@/components/ui";
import {
  buildGstSummary,
  computeDashboard,
  computeCashPosition,
  formatDate,
  formatINR,
  formatMonth,
  financialQuarterBounds,
  latestActivityMonth,
} from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";

export default function DashboardPage() {
  const { state, dismissPricingDefaultsPrompt } = useDemo();
  const showPricingDefaultsPrompt = state.role === "owner" && state.workspace.settings?.pricing_defaults_prompt_pending === true;

  if (!can(state.role, "view:dashboard")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const quarter = financialQuarterBounds(latestActivityMonth(state));
  const from = quarter?.from ?? state.workspace.periodStart;
  const to = quarter?.to ?? state.workspace.periodStart;
  const openingCash = state.workspace.settings?.pricing_defaults?.openingCash ?? state.workspace.capital;
  const metrics = computeDashboard(state, from, to);
  const cash = computeCashPosition(state);
  const gst = buildGstSummary(state, from, to);
  const recent = [...state.saleDocuments]
    .filter((document) => document.status === "issued")
    .sort((a, b) => b.documentDate.localeCompare(a.documentDate))
    .slice(0, 5);

  return (
    <div className="space-y-5">
      {showPricingDefaultsPrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101827]/45 p-4" role="presentation">
          <section className="w-full max-w-lg rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 shadow-2xl sm:p-8" role="dialog" aria-modal="true" aria-labelledby="pricing-defaults-title">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><BadgeIndianRupee className="size-6" aria-hidden /></span>
            <p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-primary">Make pricing easier</p>
            <h2 id="pricing-defaults-title" className="mt-2 font-display text-2xl font-extrabold tracking-tight">Set your product price defaults</h2>
            <p className="mt-3 text-sm leading-6 text-on-surface-variant">Choose your main selling platform, usual GST, fees and costs, and a default minimum stock level for new products. These defaults are available in Settings and can be changed per product where needed.</p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={dismissPricingDefaultsPrompt} className={secondaryButtonClass}>I’ll do this later</button>
              <Link href="/settings#default-configuration" onClick={dismissPricingDefaultsPrompt} className={secondaryButtonClass + " bg-primary text-on-primary hover:bg-primary-container hover:text-on-primary"}>Go to settings <ArrowRight className="size-4" aria-hidden /></Link>
            </div>
          </section>
        </div>
      ) : null}
      <PageHeader
        eyebrow={`${quarter?.label ?? "Current quarter"} · ${state.workspace.isDemo ? "demo draft" : "draft"}`}
        title="Business at a glance"
        description={`${state.workspace.name} · ${formatDate(from)} to ${formatDate(to)}. GST documents are dated, not grouped by order date, so November credit notes stay in November.`}
        actions={
          <>
            <Link href="/ca-pack" className={secondaryButtonClass}>
              <FileText className="size-4" aria-hidden />
              Open CA pack
            </Link>
            <Link href="/sales" className={secondaryButtonClass}>
              <ArrowRight className="size-4" aria-hidden />
              Review sales
            </Link>
          </>
        }
      />

      {isReadOnly(state.role) ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#cfe3ff] bg-[#edf6ff] px-4 py-3 text-[12px] leading-5 text-[#003352]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            CA reviewer view is read-only. Every open, export and support action is audited.
          </p>
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Net invoiced sales"
          value={formatINR(metrics.netSales)}
          detail={`${metrics.invoiceCount} invoices · ${metrics.creditNoteCount} credit notes`}
          icon={BadgeIndianRupee}
          tone="primary"
        />
        <StatCard
          label="GST collected (draft)"
          value={formatINR(metrics.netTax)}
          detail={`Ex-GST taxable value ${formatINR(metrics.netTaxable)}`}
          icon={FileText}
          tone="neutral"
        />
        <StatCard
          label="Estimated cash balance"
          value={formatINR(cash.closingCash)}
          detail={`Opening cash ${formatINR(openingCash)} · settlements not imported`}
          icon={Wallet}
          tone={cash.closingCash >= 0 ? "success" : "error"}
        />
        <StatCard
          label="Stock attention"
          value={`${metrics.lowStock.length} SKUs`}
          detail={`Stock value ${formatINR(metrics.stockValue)} at average recorded cost`}
          icon={PackageOpen}
          tone={metrics.lowStock.length > 0 ? "warning" : "success"}
        />
      </section>

      <section className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Estimated operating view"
            description="GST-exclusive sales less estimated COGS and operating expenses. Use the CA pack for the final review."
            action={<Badge tone="secondary">Companion view</Badge>}
          />
          <div className="divide-y divide-outline-variant px-5 py-1 text-[14px]">
            <Row label="Net taxable sales" value={formatINR(metrics.netTaxable)} />
            <Row
              label="Less: estimated COGS at average recorded cost"
              value={`- ${formatINR(metrics.estimatedCogs)}`}
              muted
            />
            <Row
              label="Less: operating expenses"
              value={`- ${formatINR(metrics.expenses)}`}
              muted
            />
            <Row
              label="Estimated operating profit"
              value={formatINR(metrics.estimatedProfit)}
              strong
              tone={metrics.estimatedProfit >= 0 ? "success" : "error"}
            />
          </div>
          <div className="border-t border-outline-variant px-5 py-3 text-[11px] leading-4 text-on-surface-variant">
            {state.workspace.isDemo
              ? "COGS is an estimate until October opening stock and purchase bills are imported. Meesho settlement and bank remittance data are also pending, so cash is a working estimate."
              : "Estimated COGS and stock value use average recorded acquisition costs. Reconcile stock movements, marketplace settlements and bank remittances before relying on the cash estimate."}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="GST split"
            description={`Net of credit notes · ${formatMonth(from.slice(0, 7))} onwards`}
            action={<Badge tone="warning">Draft</Badge>}
          />
          <div className="space-y-4 px-5 py-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
                Intra-state
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <MiniAmount label="CGST" value={formatINR(metrics.cgst)} />
                <MiniAmount label="SGST" value={formatINR(metrics.sgst)} />
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
                Inter-state
              </p>
              <div className="mt-2">
                <MiniAmount label="IGST" value={formatINR(metrics.igst)} />
              </div>
            </div>
            <div className="rounded-lg bg-surface-container-low px-3 py-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-on-surface-variant">Net GST collected</span>
                <span className="font-display text-[16px] font-bold tabular-nums">
                  {formatINR(metrics.netTax)}
                </span>
              </div>
            </div>
            <p className="text-[11px] leading-4 text-on-surface-variant">
              {state.workspace.isDemo
                ? "HSN 761510 on issued grinder invoices is preserved as issued, while the product master uses 850940. The mismatch is retained for CA review."
                : "Review product HSN classifications and place of supply with your CA before filing. This dashboard is a working view, not a tax return."}
            </p>
          </div>
        </Card>
      </section>

      <section className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Recent sales documents"
            description="Invoices and credit notes, ordered by document date."
            action={
              <Link href="/sales" className="text-[12px] font-bold text-primary hover:underline">
                View all
              </Link>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="bg-surface-container-low text-[11px] uppercase tracking-[0.3px] text-on-surface-variant">
                <tr>
                  <th className="px-5 py-2.5 font-bold">Document</th>
                  <th className="px-3 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Platform</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-5 py-2.5 text-right font-bold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {recent.map((document) => {
                  const total =
                    document.lines.reduce((value, line) => value + line.total, 0) +
                    document.charges.reduce((value, charge) => value + charge.total, 0);
                  return (
                    <tr key={document.id} className="hover:bg-surface-container-low/60">
                      <td className="px-5 py-3">
                        <span className="font-mono text-[11px] text-on-surface">
                          {document.documentNumber}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-on-surface-variant">
                          {document.type === "credit_note" ? "Credit note" : "Tax invoice"}
                          {document.originalDocumentNumber
                            ? ` · against ${document.originalDocumentNumber}`
                            : ""}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-on-surface-variant">
                        {formatDate(document.documentDate)}
                      </td>
                      <td className="px-3 py-3 text-on-surface-variant">{document.platform}</td>
                      <td className="px-3 py-3">
                        <Badge
                          tone={
                            document.type === "credit_note"
                              ? "warning"
                              : document.settlementStatus === "settled"
                                ? "success"
                                : "neutral"
                          }
                        >
                          {document.type === "credit_note"
                            ? "Credit"
                            : document.settlementStatus}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums">
                        {document.type === "credit_note" ? "− " : ""}
                        {formatINR(total)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Stock alerts"
            description="Derived from purchases, invoices and only received returns."
            action={
              <Link href="/products" className="text-[12px] font-bold text-primary hover:underline">
                Open stock
              </Link>
            }
          />
          <div className="space-y-3 px-5 py-4">
            {metrics.lowStock.length === 0 ? (
              <p className="text-[13px] text-on-surface-variant">
                All products are above their minimum stock level.
              </p>
            ) : (
              metrics.lowStock.map(({ product, current, status }) => (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-on-surface">
                      {product.name}
                    </p>
                    <p className="font-mono text-[11px] text-on-surface-variant">
                      {product.sku} · min {product.minStock}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-[16px] font-bold tabular-nums text-warning">
                      {current}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
                      {status}
                    </p>
                  </div>
                </div>
              ))
            )}
            <div className="rounded-lg bg-success-container px-3 py-2 text-[12px] text-on-success-container">
              Pending return stock is not added until inspection is confirmed.
            </div>
          </div>
        </Card>
      </section>

      <Card>
        <CardHeader
          title="Month-wise GST pack preview"
          description="Document-date grouping. October credit notes deducted in October; November credit notes deducted in November."
          action={<Badge tone="primary">GST draft</Badge>}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[13px]">
            <thead className="bg-surface-container-low text-[11px] uppercase tracking-[0.3px] text-on-surface-variant">
              <tr>
                <th className="px-5 py-2.5 font-bold">Period</th>
                <th className="px-3 py-2.5 text-right font-bold">Invoices</th>
                <th className="px-3 py-2.5 text-right font-bold">Credit notes</th>
                <th className="px-3 py-2.5 text-right font-bold">Taxable</th>
                <th className="px-3 py-2.5 text-right font-bold">CGST</th>
                <th className="px-3 py-2.5 text-right font-bold">SGST</th>
                <th className="px-3 py-2.5 text-right font-bold">IGST</th>
                <th className="px-5 py-2.5 text-right font-bold">Net total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {gst.monthly.map((row) => (
                <tr key={row.period}>
                  <td className="px-5 py-3">
                    <span className="font-bold text-on-surface">{formatMonth(row.period)}</span>
                    <span className="mt-0.5 block text-[11px] text-on-surface-variant">
                      {row.documents} documents
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{row.invoices}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{row.creditNotes}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatINR(row.taxable)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatINR(row.cgst)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatINR(row.sgst)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatINR(row.igst)}</td>
                  <td className="px-5 py-3 text-right font-bold tabular-nums">
                    {formatINR(row.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Row({
  label,
  value,
  muted,
  strong,
  tone,
}: {
  label: string;
  value: string;
  muted?: boolean;
  strong?: boolean;
  tone?: "success" | "error";
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <span className={muted ? "text-on-surface-variant" : "text-on-surface"}>{label}</span>
      <span
        className={
          strong
            ? `font-display text-[16px] font-bold tabular-nums ${
                tone === "error" ? "text-error" : "text-success"
              }`
            : "font-bold tabular-nums text-on-surface"
        }
      >
        {value}
      </span>
    </div>
  );
}

function MiniAmount({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-outline-variant px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
        {label}
      </p>
      <p className="mt-0.5 text-[14px] font-bold tabular-nums text-on-surface">{value}</p>
    </div>
  );
}
