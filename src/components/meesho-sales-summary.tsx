"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Banknote, Clock3, FileUp, PackageCheck, RotateCcw, ShoppingBag, TrendingUp, Wallet } from "lucide-react";
import { Badge, Card, CardHeader, primaryButtonClass, secondaryButtonClass } from "@/components/ui";
import { Modal } from "@/components/modal";
import { formatINR } from "@/lib/accounting";

type Basis = "order" | "delivery" | "payment";
type Result = { available: boolean; reason?: string; metrics?: Record<string, number>; rows?: Record<string, unknown>[] };
type ProfitResult = { basis: "order" | "payout"; metrics: Record<string, number>; rows: Record<string, unknown>[] };
type Range = { from: string; to: string };

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date())
    .filter(part => ["year", "month", "day"].includes(part.type))
    .sort((a, b) => ["year", "month", "day"].indexOf(a.type) - ["year", "month", "day"].indexOf(b.type))
    .map(part => part.value).join("-");
}

function shiftDay(date: string, days: number) {
  const value = new Date(date + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function monthRange(date: string, previous = false): Range {
  const [year, month] = date.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1 - (previous ? 1 : 0), 1));
  const end = new Date(Date.UTC(year, month - (previous ? 1 : 0), 0));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

const money = (value: unknown) => value == null || value === "" ? "—" : formatINR(Number(value) || 0);
const statusText = (row: Record<string, unknown>) => String(row.status ?? "Unknown");
function orderGroup(row: Record<string, unknown>) {
  const status = statusText(row).toLowerCase();
  if (/cancel/.test(status)) return "Cancelled";
  if (/rto|return to origin/.test(status)) return "RTO";
  if (/return/.test(status)) return "Customer return";
  if (/\bdelivered\b/.test(status)) return row.paymentMatched ? "Delivered · payment row found" : "Delivered · no payment row";
  return "Other / unclassified";
}
const groups = [
  ["Delivered · payment row found", "#198049"],
  ["Delivered · no payment row", "#087e78"],
  ["Customer return", "#b85a0b"],
  ["RTO", "#b9232c"],
  ["Cancelled", "#63798c"],
  ["Other / unclassified", "#a3b2bf"],
] as const;

async function fetchReport(range: Range, basis: Basis): Promise<Result> {
  const response = await fetch(`/api/sales/meesho?from=${range.from}&to=${range.to}&basis=${basis}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Could not load summary");
  return data as Result;
}

export function MeeshoSalesSummary() {
  const [range, setRange] = useState<Range>({ from: "", to: "" });
  const [applied, setApplied] = useState<Range | null>(null);
  const [orders, setOrders] = useState<Result | null>(null);
  const [payments, setPayments] = useState<Result | null>(null);
  const [detail, setDetail] = useState<Result | null>(null);
  const [basis, setBasis] = useState<Basis>("order");
  const [profitBasis, setProfitBasis] = useState<"order" | "payout">("order");
  const [profit, setProfit] = useState<ProfitResult | null>(null);
  const [error, setError] = useState("");
  const [profitError, setProfitError] = useState("");
  const [busy, setBusy] = useState(true);
  const [profitBusy, setProfitBusy] = useState(false);
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async (period: Range, detailBasis: Basis) => {
    if (!period.from || !period.to || period.from > period.to) {
      setError("Choose a valid start and end date.");
      return;
    }
    setBusy(true);
    setError("");
    setProfit(null);
    setProfitError("");
    setSelected(null);
    try {
      const [orderData, paymentData, detailData] = await Promise.all([
        fetchReport(period, "order"),
        fetchReport(period, "payment"),
        detailBasis === "delivery" ? fetchReport(period, "delivery") : Promise.resolve(null),
      ]);
      setOrders(orderData);
      setPayments(paymentData);
      setDetail(detailData);
      setApplied(period);
      setFilter("all");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load summary.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const period = monthRange(today());
    void Promise.all([fetchReport(period, "order"), fetchReport(period, "payment")])
      .then(([orderData, paymentData]) => {
        if (!active) return;
        setOrders(orderData);
        setPayments(paymentData);
        setApplied(period);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : "Could not load summary.");
      })
      .finally(() => { if (active) { setRange(period); setBusy(false); } });
    return () => { active = false; };
  }, []);

  async function changeBasis(next: Basis) {
    setBasis(next);
    setDetail(null);
    if (next !== "delivery" || !applied) return;
    try {
      setDetail(await fetchReport(applied, next));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load delivery report.");
    }
  }

  async function calculateProfit() {
    if (!applied) return;
    setProfitBusy(true);
    setProfit(null);
    setProfitError("");
    try {
      const response = await fetch(`/api/sales/meesho/profit?from=${applied.from}&to=${applied.to}&basis=${profitBasis}`);
      const data = await response.json();
      if (!response.ok || !data.metrics) throw new Error(data.error ?? data.reason ?? "Could not calculate profit.");
      setProfit(data as ProfitResult);
    } catch (e) {
      setProfitError(e instanceof Error ? e.message : "Could not calculate profit.");
    } finally {
      setProfitBusy(false);
    }
  }

  const orderRows = useMemo(() => orders?.rows ?? [], [orders]);
  const paymentRows = payments?.rows ?? [];
  const counts = groups.map(([name, color]) => ({ name, color, count: orderRows.filter(row => orderGroup(row) === name).length }));
  const metrics = orders?.metrics ?? {};
  const paymentMetrics = payments?.metrics ?? {};
  const grossKnown = orderRows.every(row => row.amount != null && row.amount !== "" && Number.isFinite(Number(row.amount)));
  const gross = orderRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const visibleOrders = orderRows.filter(row => filter === "all" || (filter === "No payment match" ? !row.paymentMatched : orderGroup(row) === filter));
  const paidRows = paymentRows.filter(row => row.estimatedSettlement != null);
  const paymentReturns = Number(paymentMetrics.customerReturns ?? 0);
  const rto = Number(paymentMetrics.rto ?? 0);

  function preset(which: "month" | "last" | "7" | "30") {
    const now = today();
    const next = which === "month" ? monthRange(now) : which === "last" ? monthRange(now, true)
      : { from: shiftDay(now, -(Number(which) - 1)), to: now };
    setRange(next);
    void load(next, basis);
  }

  return <section id="meesho-performance" className="market-summary space-y-4" aria-label="Meesho sales summary">
    <div className="market-banner">
      <div><strong>Optional integration · imported reports</strong><p>Only uploaded Meesho reports are included. Core Sales & Orders works independently.</p></div>
      <Link href="/imports" id="market-upload-report-button" className="market-upload-button"><FileUp className="size-4" aria-hidden /> Upload report</Link>
    </div>
    <div className="market-heading">
      <div><h2>Meesho performance</h2><p>Track imported orders, settlement estimates, returns and profit.</p></div>
      <div className="market-period">
        <div className="market-presets">{([["month", "This month"], ["30", "Last 30 days"], ["7", "Last 7 days"], ["last", "Last month"]] as const).map(([key, label]) =>
          <button type="button" key={key} disabled={busy || profitBusy} onClick={() => preset(key)} className={applied && applied.from === range.from && applied.to === range.to && ((key === "month" && range.from === monthRange(today()).from && range.to === monthRange(today()).to) || (key === "last" && range.from === monthRange(today(), true).from && range.to === monthRange(today(), true).to) || ((key === "7" || key === "30") && range.to === today() && range.from === shiftDay(today(), -(Number(key) - 1)))) ? "active" : ""}>{label}</button>)}</div>
        <form className="market-dates" onSubmit={e => { e.preventDefault(); void load(range, basis); }}>
          <label>From <input type="date" required value={range.from} onChange={e => setRange({ ...range, from: e.target.value })} /></label>
          <label>To <input type="date" required min={range.from} value={range.to} onChange={e => setRange({ ...range, to: e.target.value })} /></label>
          <button className={secondaryButtonClass} disabled={busy || profitBusy}>Apply</button>
        </form>
      </div>
    </div>
    {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
    {busy ? <p role="status" className="text-sm text-on-surface-variant">Loading imported reports…</p> : null}
    {applied && orders?.available && payments?.available ? <>
      <p className="market-caption">Showing {applied.from} to {applied.to} · order and payment dates use their respective report fields.</p>
      <div className="market-tile"><span>Non-cancelled listed value <strong>{money(metrics.soldValue)}</strong></span><span>Units excluding cancelled <strong>{metrics.units ?? 0}</strong></span><span>Cancelled <strong>{metrics.cancelled ?? 0}</strong></span></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MarketMetric label="Gross order value" value={grossKnown ? money(gross) : "Incomplete"} detail={`Discounted listing value · ${metrics.orders ?? 0} rows · ${metrics.delivered ?? 0} delivered`} icon={<ShoppingBag />} />
        <MarketMetric label="Estimated settlement" value={paymentRows.length ? money(paymentMetrics.estimatedSettlement) : "—"} detail={`${paymentMetrics.paymentRows ?? 0} payment rows · bank receipt unverified`} icon={<Banknote />} />
        <MarketMetric label="Awaiting payout" value="Unavailable" detail="Verified due dates and bank receipts are not recorded" icon={<Clock3 />} />
        <MarketMetric label="Estimated profit" value={profit ? (profit.metrics.estimatedRows ? money(profit.metrics.estimatedProfit) : "Incomplete") : "Calculate"} detail={profit ? `${profit.metrics.estimatedRows ?? 0} orders with settlement and cost` : "Choose a profit basis below to calculate"} icon={<TrendingUp />} action={!profit ? () => void calculateProfit() : undefined} disabled={profitBusy} />
      </div>
      <div className="grid gap-3 xl:grid-cols-[1.3fr_1fr_1fr]">
        <Card>
          <CardHeader title="Order status breakdown" description={`${orderRows.length} imported order rows · ${metrics.units ?? 0} units excluding cancelled`} />
          <div className="space-y-3 p-4">
            <div className="market-bar">{counts.filter(g => g.count > 0).map(g => <span key={g.name} title={g.name} style={{ background: g.color, width: `${g.count / orderRows.length * 100}%` }} />)}</div>
            {counts.map(g => <div className="market-line" key={g.name}><span><i style={{ background: g.color }} />{g.name}</span><strong>{g.count} {orderRows.length ? `(${(g.count / orderRows.length * 100).toFixed(1)}%)` : ""}</strong></div>)}
          </div>
        </Card>
        <Card>
          <CardHeader title="Payout breakdown" description="Payment report estimates" />
          <div className="space-y-3 p-4">
            <div className="market-line"><span>Estimated settlement</span><strong>{money(paymentMetrics.estimatedSettlement)}</strong></div>
            <div className="market-bar"><span style={{ width: "100%", background: "#087e78" }} /></div>
            <div className="market-line"><span>Payment rows</span><strong>{paymentMetrics.paymentRows ?? 0}</strong></div>
            <div className="market-line"><span>Unmatched payment rows</span><strong>{paymentMetrics.unmatched ?? 0}</strong></div>
            <div className="market-note">{paidRows.length} rows have an estimate. Bank receipts and overdue amounts require reconciliation.</div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Return & RTO summary" description="Payment-file statuses" />
          <div className="space-y-2 p-4">
            <div className="market-tile"><span>Customer returns</span><strong>{paymentReturns}</strong></div>
            <div className="market-tile"><span>RTO rows</span><strong>{rto}</strong></div>
            <div className="market-tile"><span>Return shipping fees</span><strong>{money(paymentMetrics.returnFees)}</strong></div>
          </div>
        </Card>
      </div>
      <Card>
        <CardHeader title="Imported order register" description="Review source rows and payment matches. A matching payment row does not confirm bank receipt." />
        <div className="market-presets market-filters">{["all", "No payment match", ...groups.map(g => g[0])].map(name => <button type="button" key={name} className={filter === name ? "active" : ""} onClick={() => setFilter(name)}>{name === "all" ? "All" : name}</button>)}</div>
        <div className="overflow-x-auto">
          <table className="market-table"><thead><tr>{["Sub-order ID", "SKU", "Order date", "Source status", "Order value", "Payment match", "Action"].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{visibleOrders.map((row, i) => <tr key={`${String(row.reference)}-${i}`}>
              <td className="font-mono">{String(row.reference ?? "—")}</td><td>{String(row.sku ?? "—")} · × {String(row.quantity ?? "—")}</td>
              <td>{String(row.date ?? "—")}</td><td><Badge tone={orderGroup(row) === "RTO" ? "error" : orderGroup(row) === "Customer return" ? "warning" : "neutral"}>{statusText(row)}</Badge></td>
              <td>{money(row.amount)}</td><td>{row.paymentMatched ? "Row found" : "No row found"}</td>
              <td><button type="button" className={secondaryButtonClass} onClick={() => setSelected(row)}>Details</button></td>
            </tr>)}</tbody></table>
        </div>
        {!visibleOrders.length ? <p className="p-4 text-sm text-on-surface-variant">No order rows match this period and filter.</p> : null}
        <p className="market-caption px-4 py-3">Showing {visibleOrders.length} of {orderRows.length} order rows</p>
      </Card>
      <Card>
        <CardHeader title="Profit view · management estimate" description="Uses recorded purchase costs or product-master fallback. Estimates require settlement and cost data." />
        <div className="market-dates p-4"><label>Profit basis <select value={profitBasis} onChange={e => { setProfitBasis(e.target.value as "order" | "payout"); setProfit(null); }}><option value="order">Order date</option><option value="payout">Estimated payout date</option></select></label>
          <button type="button" className={primaryButtonClass} disabled={profitBusy} onClick={() => void calculateProfit()}>{profitBusy ? "Calculating…" : "Calculate estimate"}</button>
        </div>
        {profitError ? <p role="alert" className="p-4 text-sm text-error">{profitError}</p> : null}
        {profit ? <><div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <MarketMetric label="Estimated profit" value={money(profit.metrics.estimatedProfit)} detail={`${profit.metrics.estimatedRows ?? 0} orders estimated`} icon={<TrendingUp />} />
          <MarketMetric label="Estimated COGS" value={money(profit.metrics.cogs)} detail="Returned units adjusted" icon={<PackageCheck />} />
          <MarketMetric label="Damaged cost" value={money(profit.metrics.damagedCost)} detail="Inspected write-offs" icon={<RotateCcw />} />
          <MarketMetric label="Missing data" value={`${profit.metrics.missingSettlement ?? 0} / ${profit.metrics.missingCost ?? 0}`} detail={`Settlement / cost missing · ${profit.metrics.fallbackCost ?? 0} fallback costs`} icon={<Wallet />} />
        </div>
        <p className="market-caption px-4 pb-3">Return fees are already included in estimated net settlement. Profit is a management estimate.</p>
        <div className="overflow-x-auto"><table className="market-table"><thead><tr>{["Order", "Date", "SKU", "Qty", "Estimated settlement", "Cost source", "COGS", "Damaged cost", "Return fee", "Estimated profit"].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{profit.rows.map((row, i) => <tr key={`${String(row.reference)}-${i}`}>
            <td>{String(row.reference)}</td><td>{String(row.date ?? "—")}</td><td>{String(row.sku ?? "—")}</td><td>{String(row.quantity ?? 0)}</td>
            <td>{money(row.estimatedSettlement)}</td><td>{String(row.costSource ?? "missing")}</td><td>{money(row.cogs)}</td><td>{money(row.damagedCost)}</td>
            <td>{money(row.returnFeesAlreadyDeducted)}</td><td>{row.estimatedProfit == null ? "Incomplete" : money(row.estimatedProfit)}</td>
          </tr>)}</tbody></table></div>
        {!profit.rows.length ? <p className="p-4 text-sm">No orders for this profit period.</p> : null}</> : null}
      </Card>
    </> : null}
    <Card>
      <CardHeader title="Source report details" description="Inspect payment rows or delivery-date availability alongside the order register." />
      <div className="market-dates p-4"><label>Date basis <select value={basis} onChange={e => void changeBasis(e.target.value as Basis)}><option value="order">Order date</option><option value="payment">Payment date</option><option value="delivery">Delivery date</option></select></label></div>
      {basis === "delivery" ? <p className="p-4 text-sm">{detail?.reason ?? "Verified delivery dates are unavailable in the imported reports."}</p> : (() => {
        const source = basis === "order" ? orders : payments;
        if (!source?.available) return <p className="p-4 text-sm">{source?.reason ?? "Apply a period to load reports."}</p>;
        const rows = source.rows ?? [];
        return rows.length ? <div className="overflow-x-auto"><table className="market-table"><thead><tr>{["Reference", "Status", "Date", "SKU / transaction", "Units", "Amount / estimate", "Return fee", "Match", "Details"].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((row, i) => <tr key={`${String(row.reference)}-${i}`}><td>{String(row.reference ?? "—")}</td><td>{statusText(row)}</td><td>{String(row.date ?? "—")}</td>
            <td>{String(row.sku ?? row.transaction ?? "—")}</td><td>{String(row.quantity ?? "—")}</td><td>{money(row.amount ?? row.estimatedSettlement)}</td>
            <td>{row.returnFee == null ? "—" : money(Math.abs(Number(row.returnFee) || 0))}</td><td>{(row.paymentMatched ?? row.orderMatched) ? "Matched" : "Unmatched"}</td><td><button type="button" className={secondaryButtonClass} onClick={() => setSelected(row)}>Details</button></td>
          </tr>)}</tbody></table></div> : <p className="p-4 text-sm">No imported rows for this period.</p>;
      })()}
    </Card>
    <Modal open={!!selected} title="Imported order details" description="Values from the uploaded report." onClose={() => setSelected(null)}>
      {selected ? <div className="space-y-2 text-sm">{Object.entries(selected).map(([key, value]) => <div key={key} className="market-line"><span>{key}</span><strong>{String(value ?? "—")}</strong></div>)}
        <div className="flex flex-wrap gap-2"><Link href="/imports" className={secondaryButtonClass}>Review imported reports</Link><Link href="/products" className={secondaryButtonClass}>Review stock and returns</Link></div>
      </div> : null}
    </Modal>
  </section>;
}

function MarketMetric({ label, value, detail, icon, action, disabled }: { label: string; value: string; detail: string; icon: React.ReactNode; action?: () => void; disabled?: boolean }) {
  return <Card className="market-metric"><div><span>{label}</span><i aria-hidden>{icon}</i></div><strong>{action ? <button type="button" disabled={disabled} className="market-calculate" onClick={action}>{disabled ? "Calculating…" : value}</button> : value}</strong><p>{detail}</p></Card>;
}
