"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeIndianRupee,
  Check,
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
  documentTotals,
  formatDate,
  formatINR,
  formatMonth,
  financialQuarterBounds,
  latestActivityMonth,
} from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";
import { buildOrderSalesReport } from "@/lib/order-sales-report";

export default function DashboardPage() {
  const { state, dismissPricingDefaultsPrompt } = useDemo();
  const [today, setToday] = useState("1970-01-01");
  const showPricingDefaultsPrompt = state.role === "owner" && state.workspace.settings?.pricing_defaults_prompt_pending === true;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setToday(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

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
  const setupSteps = [
    { title: "Add your products", detail: "Enter each product you sell.", href: "/products", done: state.products.some((product) => product.status === "active") },
    { title: "Add your starting stock", detail: "Record a purchase or opening stock so stock and product costs are useful.", href: "/purchases", done: state.purchases.length > 0 || state.inventoryAdjustments.some((adjustment) => adjustment.reason === "Opening stock") },
    { title: "Record your first order", detail: "Add an order once. Cresco updates its status, sales and stock reports.", href: "/sales", done: state.orders.length > 0 || state.saleDocuments.some((document) => document.type === "invoice" && document.status === "issued") },
  ];
  const showGettingStarted = !isReadOnly(state.role) && setupSteps.some((step) => !step.done);
  const marketplace = buildOrderSalesReport(state, from.slice(0, 7), to.slice(0, 7), today);
  const recent = [
    ...metrics.documents.map((document) => ({
      key: `document-${document.id}`, reference: document.documentNumber, date: document.documentDate,
      platform: document.platform, kind: document.type === "credit_note" ? "Credit note" : "Tax invoice",
      status: document.type === "credit_note" ? "Credit" : document.settlementStatus,
      total: documentTotals(document).total * (document.type === "credit_note" ? -1 : 1),
    })),
    ...metrics.paidOrdersActivity.map((order) => ({
      key: `${order.type}-${order.id}`, reference: order.reference, date: order.date, platform: order.platform,
      kind: order.type === "paid_order" ? "Paid order · no issued invoice" : "Order return · no credit note",
      status: order.type === "paid_order" ? "Paid" : "Returned", total: order.total,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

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

      {showGettingStarted ? (
        <Card>
          <CardHeader
            title="Getting started"
            description="Complete these basics for more useful stock, sales and cash totals. Your progress saves automatically."
          />
          <ol className="grid gap-2 p-4 sm:grid-cols-3">
            {setupSteps.map((step, index) => (
              <li key={step.title} className="rounded-lg border border-outline-variant p-3">
                <div className="flex items-center gap-2">
                  <span className={step.done ? "flex size-7 items-center justify-center rounded-full bg-success-container text-on-success-container" : "flex size-7 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant"}>
                    {step.done ? <Check className="size-4" aria-label="Complete" /> : <span className="text-xs font-bold">{index + 1}</span>}
                  </span>
                  <h2 className="text-sm font-semibold">{step.title}</h2>
                </div>
                <p className="mt-2 text-xs leading-5 text-on-surface-variant">{step.detail}</p>
                {!step.done ? <Link href={step.href} className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">Start <ArrowRight className="size-3.5" aria-hidden /></Link> : <p className="mt-3 text-xs font-semibold text-success">Done</p>}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Net sales"
          value={formatINR(metrics.dashboardNetSales)}
          detail={`Net documents ${formatINR(metrics.netSales)} · paid orders ${formatINR(metrics.paidOrdersSales)} · returns ${formatINR(metrics.paidOrdersReturns)}`}
          icon={BadgeIndianRupee}
          tone="primary"
        />
        <StatCard
          label="Net output GST (draft)"
          value={formatINR(metrics.netTax)}
          detail={`Invoice GST less credit-note GST · taxable ${formatINR(metrics.netTaxable)}`}
          icon={FileText}
          tone="neutral"
        />
        <StatCard
          label="Estimated cash position"
          value={formatINR(cash.closingCash)}
          detail={`Opening cash ${formatINR(openingCash)} · recorded payouts included${cash.missingMarketplaceReceipts || cash.incompletePayoutChecks ? " · payout data needs review" : ""}`}
          icon={Wallet}
          tone={cash.closingCash >= 0 ? "success" : "error"}
        />
        <StatCard
          label="Stock attention"
          value={`${metrics.lowStock.length} SKUs`}
          detail={`Stock value ${formatINR(metrics.stockValue)} at average taxable acquisition cost`}
          icon={PackageOpen}
          tone={metrics.lowStock.length > 0 ? "warning" : "success"}
        />
      </section>

      <p className="text-[12px] leading-5 text-on-surface-variant">
        Net sales includes {metrics.paidOrdersOrderCount} paid orders without a matching issued invoice. The order value includes GST and uses the payment date. Recorded returns and RTO use the return date unless an issued credit note exists. GST and CA reports continue to use issued documents.
      </p>

      <Card>
        <CardHeader
          title="Order activity"
          description={`Order-date activity for ${quarter?.label ?? "this period"}. Paid orders without a matching invoice also appear in Net sales by payment date.`}
          action={
            <div className="flex flex-wrap items-center gap-4">
              {state.workspace.sellingPlatform === "Meesho" && !state.workspace.isDemo ? (
                <Link href="/imports" className="text-[12px] font-bold text-primary hover:underline">Upload Meesho report</Link>
              ) : null}
              <Link href="/sales" className="text-[12px] font-bold text-primary hover:underline">Review orders</Link>
            </div>
          }
        />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Orders placed"
            value={`${marketplace.placed}`}
            detail={`${formatINR(marketplace.placedValue)} order value · includes cancelled`}
            icon={PackageOpen}
            tone="primary"
          />
          <StatCard
            label="Delivered"
            value={`${marketplace.delivered}`}
            detail={`${marketplace.assumedDelivered} assumed from dispatch date`}
            icon={ArrowRight}
            tone="success"
          />
          <StatCard
            label="Cancelled · returns · RTO"
            value={`${marketplace.cancelled} · ${marketplace.customerReturns} · ${marketplace.rto}`}
            detail="Order records by order date"
            icon={PackageOpen}
            tone="warning"
          />
          <StatCard
            label="Estimated order profit"
            value={formatINR(marketplace.estimatedProfit)}
            detail="Management estimate from order, fee and product cost data"
            icon={BadgeIndianRupee}
            tone={marketplace.estimatedProfit >= 0 ? "success" : "error"}
          />
        </div>
        {marketplace.missingCostCount > 0 ? <p className="mx-4 mb-4 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">
          Order profit is incomplete for {marketplace.missingCostCount} orders without a recorded positive product cost. Review purchases before relying on this estimate.
        </p> : null}
      </Card>

      <section className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Estimated operating view"
            description="Issued documents and paid unbilled orders, with estimated GST-exclusive sales and recorded costs."
            action={<Badge tone="secondary">Companion view</Badge>}
          />
          <div className="divide-y divide-outline-variant px-5 py-1 text-[14px]">
            <Row label="Estimated net taxable sales" value={formatINR(metrics.managementTaxable)} />
            <Row
              label="Less: estimated COGS at average recorded cost"
              value={`- ${formatINR(metrics.managementCogs)}`}
              muted
            />
            <Row label="Less: unbilled order RTO stock write-offs" value={`- ${formatINR(metrics.managementRtoWriteoffs)}`} muted />
            <Row
              label="Less: operating expenses"
              value={`- ${formatINR(metrics.expenses)}`}
              muted
            />
            <Row
              label="Estimated operating profit"
              value={formatINR(metrics.managementProfit)}
              strong
              tone={metrics.managementProfit >= 0 ? "success" : "error"}
            />
          </div>
          <div className="border-t border-outline-variant px-5 py-3 text-[11px] leading-4 text-on-surface-variant">
            This management estimate uses product-master GST rates for unbilled orders and average recorded taxable acquisition costs. Recorded expenses are included. The marketplace card above uses order dates and may include unpaid orders. Reconcile unrecorded fees and bank remittances before relying on the estimate.
            {metrics.managementMissingCostOrTax > 0 ? ` ${metrics.managementMissingCostOrTax} paid orders lack a product or valid GST rate.` : ""}
            {metrics.undatedReceivedCredits > 0 ? ` ${metrics.undatedReceivedCredits} received credit notes use their document date until a receipt date is recorded.` : ""}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="GST split"
            description={`Issued documents · ${formatDate(from)} to ${formatDate(to)}`}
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
                <span className="text-on-surface-variant">Net output GST on documents</span>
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
            title="Recent sales activity"
            description="This quarter’s issued documents and paid orders without an issued invoice."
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
                  <th className="px-5 py-2.5 font-bold">Reference</th>
                  <th className="px-3 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Platform</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-5 py-2.5 text-right font-bold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {recent.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center">
                      <p className="text-[13px] font-semibold text-on-surface">No sales activity in this quarter.</p>
                      <Link href="/sales" className="mt-3 inline-flex text-[12px] font-bold text-primary hover:underline">
                        Record a sale / invoice
                      </Link>
                    </td>
                  </tr>
                ) : recent.map((entry) => {
                  return (
                    <tr key={entry.key} className="hover:bg-surface-container-low/60">
                      <td className="px-5 py-3">
                        <span className="font-mono text-[11px] text-on-surface">
                          {entry.reference}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-on-surface-variant">
                          {entry.kind}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-on-surface-variant">
                        {formatDate(entry.date)}
                      </td>
                      <td className="px-3 py-3 text-on-surface-variant">{entry.platform}</td>
                      <td className="px-3 py-3">
                        <Badge
                          tone={
                            entry.total < 0
                              ? "warning"
                              : entry.status === "settled" || entry.status === "Paid"
                                ? "success"
                                : "neutral"
                          }
                        >
                          {entry.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums">
                        {formatINR(entry.total)}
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
