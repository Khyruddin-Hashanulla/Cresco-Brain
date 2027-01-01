"use client";

import Link from "next/link";
import { ArrowUpRight, Boxes, FileText, Package, Receipt, Wallet } from "lucide-react";
import { computeCashPosition, computeDashboard, formatINR, formatMonth, monthBounds, purchaseGst } from "@/lib/accounting";
import { can } from "@/lib/permissions";
import type { DemoState } from "@/lib/types";
import type { OrderSalesReport } from "@/lib/order-sales-report";

const panel = "dashboard-focus-card rounded-2xl border border-white/10 bg-[#061914] shadow-[0_0_28px_rgba(0,207,178,0.12)]";
const muted = "text-sm text-[#526578]";
const link = "text-sm font-semibold text-[#087c76] hover:underline";

function PanelTitle({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-2">
    <div><h2 className="font-display text-lg font-bold text-[#192b39]">{title}</h2><p className={muted}>{description}</p></div>
    {action}
  </div>;
}

function Kpi({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: React.ReactNode; tone?: string }) {
  return <div className={panel + " min-w-0 p-5"}>
    <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-[#526578]">{label}</p><span className={`dashboard-kpi-icon flex size-8 shrink-0 items-center justify-center rounded-lg ${tone || "text-[#087c76]"}`}>{icon}</span></div>
    <p className="mt-4 break-words font-display text-2xl font-extrabold tracking-tight text-[#192b39]">{value}</p>
    <p className="mt-1 text-xs leading-5 text-[#526578]">{detail}</p>
  </div>;
}

export function DashboardOverview({ state, month, metrics, marketplace }: {
  state: DemoState; month: string; metrics: ReturnType<typeof computeDashboard>; marketplace: OrderSalesReport;
}) {
  const bounds = monthBounds(month)!;
  const cash = computeCashPosition(state, bounds.to);
  const inputGst = state.purchases.filter(p => p.date >= bounds.from && p.date <= bounds.to).reduce((sum, p) => sum + purchaseGst(p), 0);
  const [year, monthNo] = month.split("-").map(Number);
  const points = Array.from({ length: 6 }, (_, i) => {
    const date = new Date(Date.UTC(year, monthNo - 6 + i, 1));
    const key = date.toISOString().slice(0, 7);
    const range = monthBounds(key)!;
    const data = computeDashboard(state, range.from, range.to);
    const hasActivity = data.invoiceCount > 0 || data.creditNoteCount > 0 || data.paidOrdersActivity.length > 0 || data.expenses > 0;
    return { key, sales: data.dashboardNetSales, profit: data.managementProfit, hasActivity };
  });
  const max = Math.max(1, ...points.flatMap(p => [p.sales, p.profit]));
  const min = Math.min(0, ...points.flatMap(p => [p.sales, p.profit]));
  const span = max - min;
  const chartTop = 16;
  const chartHeight = 126;
  const baseline = chartTop + chartHeight * max / span;
  const bar = (value: number, x: number, color: string, barClass: string) => {
    const height = Math.abs(value) / span * chartHeight;
    return <rect className={barClass} x={x} y={value >= 0 ? baseline - height : baseline} width="15" height={height} rx="2" fill={color} />;
  };
  const cashRows = [
    ["Opening cash", cash.openingCash],
    ["Recorded receipts", cash.cashIn],
    ["Supplier payments", -cash.cashPurchases],
    ["Expenses and refunds", -cash.cashExpenses - cash.refunds],
    ["Estimated closing cash", cash.closingCash],
  ] as const;
  const canProfit = can(state.role, "view:ca");
  return <>
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi label="Net sales" value={formatINR(metrics.dashboardNetSales)} detail={`${metrics.invoiceCount} invoices · ${metrics.paidOrdersOrderCount} paid unbilled orders`} icon={<ArrowUpRight className="size-5" />} />
      <Kpi label="Net output GST" value={formatINR(metrics.netTax)} detail="Issued documents · draft" icon={<Receipt className="size-5" />} />
      <Kpi label="Estimated cash balance" value={formatINR(cash.closingCash)} detail={cash.missingMarketplaceReceipts ? "Marketplace receipts need review" : "Recorded cash movements to period end"} icon={<Wallet className="size-5" />} />
      <Kpi label="Inventory value" value={formatINR(metrics.stockValue)} detail={`${metrics.lowStock.length} low-stock or out-of-stock products · current stock`} icon={<Boxes className="size-5" />} tone="text-[#a85d11]" />
    </section>
    <section className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <div className={panel + " p-5"}>
        <PanelTitle title={canProfit ? "Sales and profit overview" : "Sales overview"} description="Last six months · recorded sales and management estimates" />
        <div className="mt-4 flex flex-wrap gap-4 rounded-lg bg-[#f2f5f8] p-3 text-sm">
          <div><p className="text-xs text-[#526578]">Period net sales</p><strong>{formatINR(metrics.dashboardNetSales)}</strong></div>
          {canProfit ? <div><p className="text-xs text-[#526578]">Estimated operating profit</p><strong className="text-[#087c76]">{formatINR(metrics.managementProfit)}</strong></div> : null}
        </div>
        <div className="dashboard-chart-legend mt-4 flex justify-end gap-4 text-xs font-semibold text-[#526578]">
          <span><i className="dashboard-chart-sales-dot mr-1 inline-block size-2.5 rounded-full bg-[#b9f06a]" /> Net sales</span>
          {canProfit ? <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[#087c76]" /> Est. profit</span> : null}
        </div>
        <svg viewBox="0 0 440 178" className="dashboard-sales-chart mt-2 w-full" role="img" aria-label="Six month sales and estimated profit chart. Months without sales or expense records are marked as no activity.">
          {[0, 1, 2, 3, 4].map(i => <g key={i}>
            <line className="dashboard-chart-gridline" x1="38" x2="436" y1={chartTop + i * chartHeight / 4} y2={chartTop + i * chartHeight / 4} stroke="#dce3e9" strokeDasharray="3 3" />
            <text className="dashboard-chart-axis-label" x="34" y={chartTop + i * chartHeight / 4 + 3} textAnchor="end" fontSize="8" fill="#526578">₹{Math.round(max - i * span / 4).toLocaleString("en-IN", { notation: "compact", maximumFractionDigits: 1 })}</text>
          </g>)}
          <line className="dashboard-chart-baseline" x1="38" x2="436" y1={baseline} y2={baseline} stroke="#a9b9c5" />
          {points.map((p, i) => <g key={p.key}>
            <title>{p.hasActivity ? `${formatMonth(p.key)} · Sales ${formatINR(p.sales)}${canProfit ? ` · Estimated profit ${formatINR(p.profit)}` : ""}` : `${formatMonth(p.key)} · No sales or expense records`}</title>
            {bar(p.sales, 48 + i * 65, "#b9f06a", "dashboard-chart-sales-bar")}
            {canProfit ? bar(p.profit, 65 + i * 65, "#087c76", "dashboard-chart-profit-bar") : null}
            {!p.hasActivity ? <text className="dashboard-chart-no-activity" x={63 + i * 65} y="156" textAnchor="middle" fontSize="9" fill="#9eafa1">—</text> : null}
            <text className="dashboard-chart-axis-label" x={63 + i * 65} y="172" textAnchor="middle" fontSize="9" fill="#526578">{new Date(p.key + "-01T12:00:00Z").toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}</text>
          </g>)}
        </svg>
        <p className="dashboard-chart-note text-[11px] text-[#9eafa1]">— No sales or expense records for that month</p>
        <details className="text-xs text-[#526578]"><summary className="cursor-pointer">View monthly figures</summary>
          <div className="mt-2 space-y-1">{points.map(p => <p key={p.key}>{formatMonth(p.key)} · {p.hasActivity ? `Sales ${formatINR(p.sales)}${canProfit ? ` · Est. profit ${formatINR(p.profit)}` : ""}` : "No sales or expense records"}</p>)}</div>
        </details>
      </div>
      <div className={panel + " p-5"}>
        <PanelTitle title="Cash position" description={`Cumulative through ${formatMonth(month)}`} />
        <div className="mt-4 divide-y divide-[#e3e9ee]">{cashRows.map(([label, value], i) => <div key={label} className={`flex justify-between gap-2 py-3 text-sm ${i === 4 ? "font-bold text-[#143449]" : "text-[#526578]"}`}>
          <span>{label}</span><span className="whitespace-nowrap font-semibold">{formatINR(value)}</span>
        </div>)}</div>
        {can(state.role, "view:expenses") ? <Link href="/expenses" className={link}>Open cash register →</Link> : null}
      </div>
    </section>
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]">
      <div className={panel + " p-5"}>
        <PanelTitle title="Order activity" description={`Orders by date · ${formatMonth(month)}`} action={<Link href="/sales" className={link}>View orders →</Link>} />
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[["Placed", marketplace.placed], ["Delivered", marketplace.delivered], ["Cancelled", marketplace.cancelled], ["Returns", marketplace.customerReturns], ["RTO", marketplace.rto]].map(([label, count]) =>
            <div key={label} className="rounded-lg border border-[#dce3e9] bg-[#f2f5f8] p-3"><p className="text-xs text-[#526578]">{label}</p><p className="mt-1 text-xl font-bold">{count}</p></div>)}
        </div>
        <p className="mt-3 text-sm text-[#526578]">Cash received {formatINR(marketplace.cashReceived)} · Awaiting payout {marketplace.awaitingPayout} · Overdue {marketplace.overdue}</p>
        {marketplace.missingCostCount ? <p className="mt-2 text-xs text-[#a85d11]">Some order costs are missing. Review purchases before relying on profit estimates.</p> : null}
      </div>
      <div className={panel + " p-5"}>
        <PanelTitle title="GST monthly summary" description="Recorded documents · draft" action={<span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">CA review</span>} />
        {[["Output GST", metrics.netTax], ["Purchase GST recorded", inputGst]].map(([label, amount]) => <div key={label} className="flex justify-between gap-2 border-b border-[#e3e9ee] py-3 text-sm text-[#526578]"><span>{label}</span><strong>{formatINR(Number(amount))}</strong></div>)}
        <p className="mt-3 text-xs text-[#526578]">Purchase GST requires ITC eligibility review. Net payable is not determined here.</p>
        {can(state.role, "view:ca") ? <Link href="/ca-pack" className={link + " mt-3 inline-block"}><FileText className="mr-1 inline size-4" /> Open CA Pack →</Link> : null}
      </div>
    </section>
  </>;
}

export function DashboardActions({ state }: { state: DemoState }) {
  return <div className="flex flex-wrap gap-2">
    {can(state.role, "manage:sales") ? <Link href="/sales#record-sale" className="rounded-lg bg-[#b9f06a] px-4 py-2.5 text-sm font-bold text-black hover:bg-[#d0f99a]">+ Record sale</Link> : null}
    {can(state.role, "manage:purchases") ? <Link href="/purchases#add-purchase" className="rounded-lg border border-[#dce3e9] bg-white px-4 py-2.5 text-sm font-semibold text-[#192b39]"><Package className="mr-1 inline size-4" /> Add purchase</Link> : null}
    {can(state.role, "manage:expenses") ? <Link href="/expenses#add-expense" className="rounded-lg border border-[#dce3e9] bg-white px-4 py-2.5 text-sm font-semibold text-[#192b39]">+ Add expense</Link> : null}
  </div>;
}
