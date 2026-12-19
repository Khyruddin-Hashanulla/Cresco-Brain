"use client";

import { useState } from "react";
import { Ban, Clock3, PackageCheck, RotateCcw, ShoppingBag, Wallet, CircleHelp, Banknote, CheckCheck, TrendingUp, PackageMinus } from "lucide-react";
import { Card, CardHeader, StatCard } from "@/components/ui";
import { formatINR } from "@/lib/accounting";
import { isValidMonthRange } from "@/lib/sales-filters";

type Basis = "order" | "delivery" | "payment";
type Result = { available: boolean; reason?: string; basis?: Basis; from?: string; to?: string; metrics?: Record<string, number>; rows?: Record<string, unknown>[] };
type ProfitResult = { basis: "order" | "payout"; metrics: Record<string, number>; rows: Record<string, unknown>[] };
const monthNow = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
const money = (v: unknown) => formatINR(Number(v) || 0);

export function MeeshoSalesSummary() {
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [basis, setBasis] = useState<Basis>("order"); const [result, setResult] = useState<Result | null>(null); const [profitBasis, setProfitBasis] = useState<"order" | "payout">("order"); const [profit, setProfit] = useState<ProfitResult | null>(null); const [profitError, setProfitError] = useState(""); const [profitBusy, setProfitBusy] = useState(false); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  function clearDateResults() { setResult(null); setProfit(null); setError(""); setProfitError(""); }
  async function load() {
    const current = monthNow(); const selectedFrom = from || current; const selectedTo = to || current;
    setResult(null); setError("");
    if (!isValidMonthRange(selectedFrom, selectedTo)) { setError("Choose a valid date range with the start month on or before the end month."); return; }
    setFrom(selectedFrom); setTo(selectedTo); setBusy(true);
    try { const start = `${selectedFrom}-01`; const [y, m] = selectedTo.split("-").map(Number); const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); const r = await fetch(`/api/sales/meesho?from=${start}&to=${end}&basis=${basis}`); const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "Could not load summary"); setResult(j); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load summary"); }
    finally { setBusy(false); }
  }
  async function loadProfit() {
    const current = monthNow(); const selectedFrom = from || current; const selectedTo = to || current;
    setProfit(null); setProfitError("");
    if (!isValidMonthRange(selectedFrom, selectedTo)) { setProfitError("Choose a valid date range with the start month on or before the end month."); return; }
    setFrom(selectedFrom); setTo(selectedTo); setProfitBusy(true);
    try { const start = `${selectedFrom}-01`; const [y, m] = selectedTo.split("-").map(Number); const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); const r = await fetch(`/api/sales/meesho/profit?from=${start}&to=${end}&basis=${profitBasis}`); const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "Could not load profit view"); setProfit(j); }
    catch (e) { setProfitError(e instanceof Error ? e.message : "Could not load profit view"); }
    finally { setProfitBusy(false); }
  }
  const metrics = result?.metrics ?? {}; const rows = result?.rows ?? [];
  return <Card><CardHeader title="Imported Meesho order and settlement summary" description="Only uploaded Meesho export rows appear here. Manually tracked marketplace orders below stay separate until you import and match the seller files." />
    <div className="flex flex-wrap items-end gap-3 border-b border-outline-variant p-5">
      <div><label className="mb-1 block text-xs font-bold" htmlFor="meesho-from">From month</label><input id="meesho-from" type="month" value={from} onChange={e => { setFrom(e.target.value); clearDateResults(); }} className="rounded-lg border border-outline-variant p-2" /></div>
      <div><label className="mb-1 block text-xs font-bold" htmlFor="meesho-to">To month</label><input id="meesho-to" type="month" value={to} onChange={e => { setTo(e.target.value); clearDateResults(); }} className="rounded-lg border border-outline-variant p-2" /></div>
      <div><label className="mb-1 block text-xs font-bold" htmlFor="meesho-basis">Date basis</label><select id="meesho-basis" className="rounded-lg border border-outline-variant bg-white p-2" value={basis} onChange={e => { setBasis(e.target.value as Basis); setResult(null); setError(""); }}><option value="order">Order date</option><option value="delivery">Delivery date</option><option value="payment">Payment date</option></select></div>
      <button type="button" disabled={busy} onClick={() => void load()} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-on-primary">{busy ? "Loading…" : "Apply period"}</button>
    </div>
    {error ? <p role="alert" className="p-5 text-sm text-error">{error}</p> : null}
    {result?.available === false ? <p className="p-5 text-sm text-on-surface-variant">{result.reason}</p> : null}
    {result?.available && basis === "order" ? <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Order count" value={String(metrics.orders ?? 0)} detail="Order-date basis" icon={ShoppingBag} />
      <StatCard label="Units sold" value={String(metrics.units ?? 0)} detail="Cancelled orders excluded" icon={PackageCheck} />
      <StatCard label="Sold value" value={money(metrics.soldValue)} detail="Meesho discounted listing value; not payout" icon={Wallet} />
      <StatCard label="Delivered / cancelled" value={`${metrics.delivered ?? 0} / ${metrics.cancelled ?? 0}`} detail="Statuses reported in order export" icon={Ban} />
    </div> : null}
    {result?.available && basis === "payment" ? <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
      <StatCard label="Payment rows" value={String(metrics.paymentRows ?? 0)} detail="May include multiple adjustments per order" icon={ShoppingBag} />
      <StatCard label="Estimated settlement" value={money(metrics.estimatedSettlement)} detail="Estimate only; not cash received" icon={Wallet} />
      <StatCard label="Return shipping fees" value={money(metrics.returnFees)} detail="Absolute total of imported fee values" icon={RotateCcw} />
      <StatCard label="Customer returns / RTO" value={`${metrics.customerReturns ?? 0} / ${metrics.rto ?? 0}`} detail="Payment-file statuses" icon={Clock3} />
      <StatCard label="Unmatched payment rows" value={String(metrics.unmatched ?? 0)} detail="No matching order export row" icon={CircleHelp} tone={Number(metrics.unmatched ?? 0) > 0 ? "warning" : "success"} />
      <StatCard label="Final settlement" value="Not available" detail="Current payment report is estimated" icon={CheckCheck} />
      <StatCard label="Bank received" value="Not reconciled" detail="No bank match has been recorded" icon={Banknote} />
      <StatCard label="Due / overdue" value="Unavailable" detail="Requires verified delivery and payout records" icon={CircleHelp} />
    </div> : null}
    {result?.available ? <div className="px-5 pb-4 text-xs text-on-surface-variant">Final settlement, bank received, due and overdue are not available from the current imported records. Delivery-date reporting requires a verified delivery date source.</div> : null}
    {result?.available && rows.length ? <div className="max-h-80 overflow-auto scrollbar-none"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-surface-container-low"><tr>{["Order reference", "Status", "Date", "SKU / transaction", "Units", "Amount / estimate", "Return fee", "Match"].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={`${String(r.reference)}-${i}`} className="border-t border-outline-variant"><td className="p-3 font-mono">{String(r.reference ?? "")}</td><td className="p-3">{String(r.status ?? "")}</td><td className="p-3">{String(r.date ?? "")}</td><td className="p-3">{String(r.sku ?? r.transaction ?? "")}</td><td className="p-3">{String(r.quantity ?? "—")}</td><td className="p-3">{money(r.amount ?? r.estimatedSettlement)}</td><td className="p-3">{r.returnFee == null ? "—" : money(Math.abs(Number(r.returnFee) || 0))}</td><td className="p-3">{String((r.paymentMatched ?? r.orderMatched) ? "Matched" : "Unmatched")}</td></tr>)}</tbody></table></div> : null}
    {result?.available && !rows.length ? <p className="p-6 text-center text-sm text-on-surface-variant">No imported Meesho rows for this date range and basis.</p> : null}
    <div className="border-t border-outline-variant bg-surface-container-low/50">
      <CardHeader title="Profit view · management estimate" description="Order month or estimated payout month. Not a tax filing, bank reconciliation, or certified profit statement." className="border-b-0 pb-2" />
      <div className="grid grid-cols-1 items-end gap-4 px-5 pb-5 sm:grid-cols-[minmax(220px,1fr)_auto]">
        <div className="min-w-0"><label className="mb-1.5 block text-xs font-bold" htmlFor="profit-basis">Profit month basis</label><select id="profit-basis" className="h-10 w-full rounded-lg border border-outline-variant bg-white px-3 text-sm sm:max-w-sm" value={profitBasis} onChange={e => { setProfitBasis(e.target.value as "order" | "payout"); setProfit(null); setProfitError(""); }}><option value="order">Order month</option><option value="payout">Estimated payout month</option></select></div>
        <button type="button" className="h-10 w-full rounded-lg bg-primary px-4 text-sm font-bold text-on-primary sm:w-auto" disabled={profitBusy} onClick={() => void loadProfit()}>{profitBusy ? "Calculating…" : "Calculate estimate"}</button>
      </div>
      {profitError ? <p role="alert" className="px-5 pb-4 text-sm text-error">{profitError}</p> : null}
      {profit ? <><div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Estimated profit" value={money(profit.metrics.estimatedProfit)} detail={`${profit.metrics.estimatedRows ?? 0} order(s) with both settlement and cost`} icon={TrendingUp} tone={(profit.metrics.estimatedProfit ?? 0) >= 0 ? "success" : "warning"} /><StatCard label="Estimated COGS" value={money(profit.metrics.cogs)} detail="Weighted average purchase cost; returned units adjusted" icon={PackageCheck} /><StatCard label="Damaged / unsellable cost" value={money(profit.metrics.damagedCost)} detail="Based on inspected write-offs" icon={PackageMinus} /><StatCard label="Unmatched data" value={`${profit.metrics.missingSettlement ?? 0} settlement · ${profit.metrics.missingCost ?? 0} cost`} detail={`${profit.metrics.fallbackCost ?? 0} use product-master fallback cost`} icon={CircleHelp} tone={(profit.metrics.missingSettlement ?? 0) + (profit.metrics.missingCost ?? 0) > 0 ? "warning" : "neutral"} /></div><div className="px-5 pb-4 text-xs text-on-surface-variant">Return-shipping fees shown in the settlement file are already included in its estimated net settlement, so they are disclosed but not deducted a second time. Estimates are based on imported data; payout-month is not bank-confirmed cash.</div>{profit.rows.length ? <div className="max-h-80 overflow-auto scrollbar-none"><table className="w-full min-w-[900px] text-left text-xs"><thead className="sticky top-0 bg-surface-container-low"><tr>{["Order", "Date", "SKU", "Qty", "Estimated settlement", "Unit cost source", "COGS", "Damaged cost", "Return fee", "Estimated profit"].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{profit.rows.map((row, i) => <tr key={`${String(row.reference)}-${i}`} className="border-t border-outline-variant"><td className="p-3 font-mono">{String(row.reference)}</td><td className="p-3">{String(row.date ?? "—")}</td><td className="p-3">{String(row.sku ?? "—")}</td><td className="p-3">{String(row.quantity ?? 0)}</td><td className="p-3">{row.estimatedSettlement == null ? "Missing" : money(row.estimatedSettlement)}</td><td className="p-3">{String(row.costSource ?? "missing")}</td><td className="p-3">{money(row.cogs)}</td><td className="p-3">{money(row.damagedCost)}</td><td className="p-3">{money(row.returnFeesAlreadyDeducted)}</td><td className="p-3 font-bold">{row.estimatedProfit == null ? "Incomplete" : money(row.estimatedProfit)}</td></tr>)}</tbody></table></div> : <p className="p-5 text-sm text-on-surface-variant">No Meesho orders for this profit period.</p>}</> : null}
    </div>
  </Card>;
}
