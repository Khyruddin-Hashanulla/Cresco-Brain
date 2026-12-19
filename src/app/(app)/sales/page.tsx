"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  Download,
  FileMinus2,
  FileText,
  ReceiptIndianRupee,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import { Modal } from "@/components/modal";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  StatCard,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import {
  documentTotals,
  formatDate,
  formatINR,
  formatPercent,
  isValidIsoDate,
  round2,
  splitInclusive,
} from "@/lib/accounting";
import { buildOrderSalesReport, getDueMeeshoOrders } from "@/lib/order-sales-report";
import { canRecordUnbilledOrderRefund, canUndoLifecycleOrder } from "@/lib/order-lifecycle";
import { filterMarketplaceOrders, filterSalesDocuments } from "@/lib/sales-filters";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";
import type { LifecycleOrder, LifecycleOrderStatus, Platform, Product, SaleDocument, StockReturnStatus, TaxType } from "@/lib/types";
import { cn } from "@/lib/cn";
import { MeeshoSalesSummary } from "@/components/meesho-sales-summary";
import { todayLocalDate } from "@/lib/returns";
import { hasRecordedPayment, isMarketplacePlatform, matchingOrder, type NewSaleInput } from "@/lib/sale-invoices";

type Filter = "all" | "invoice" | "credit_note";
const REPORT_DATE_BASIS = "order_date" as const;

function orderHasReturnEvent(order: LifecycleOrder) {
  return order.events.some((event) => event.status === "return_customer" || event.status === "return_rto");
}

export default function SalesPage() {
  const { state, recordSale, recordCreditNote, recordCreditRefund, recordOrderRefund, setStockReturnStatus, createLifecycleOrder, createLifecycleOrders, transitionLifecycleOrder, transitionLifecycleOrders, undoLifecycleOrder, savePayoutCheck } = useDemo();
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [statusAction, setStatusAction] = useState<{ ids: string[]; status: LifecycleOrderStatus } | null>(null);
  const [creditNoteFor, setCreditNoteFor] = useState<SaleDocument | null>(null);
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [selectedOrders,setSelectedOrders]=useState<string[]>([]);
  const [orderSearch,setOrderSearch]=useState("");
  const [orderStatusFilter,setOrderStatusFilter]=useState("all");
  const [today,setToday]=useState("");
  const [fromMonth,setFromMonth]=useState("");
  const [toMonth,setToMonth]=useState("");

  /* eslint-disable react-hooks/set-state-in-effect -- Current date/month are read once on mount so prerender never evaluates new Date(). */
  useEffect(()=>{
    const now=new Date();
    const localDate=now.toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
    const month=localDate.slice(0,7);
    setToday(localDate);
    setFromMonth(month);
    setToMonth(month);
  },[]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const documents = [...state.saleDocuments]
    .filter((document) => document.status === "issued")
    .sort((a, b) => b.documentDate.localeCompare(a.documentDate));

  if (!can(state.role, "view:sales")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }
  const filtered = filterSalesDocuments(documents, filter);

  const invoices = documents.filter((document) => document.type === "invoice");
  const creditNotes = documents.filter((document) => document.type === "credit_note");
  const invoiceTotals = invoices.reduce(
    (total, document) => {
      const value = documentTotals(document);
      return {
        total: total.total + value.total,
        taxable: total.taxable + value.taxable,
        tax: total.tax + value.tax,
      };
    },
    { total: 0, taxable: 0, tax: 0 },
  );
  const creditTotals = creditNotes.reduce(
    (total, document) => {
      const value = documentTotals(document);
      return {
        total: total.total + value.total,
        taxable: total.taxable + value.taxable,
        tax: total.tax + value.tax,
      };
    },
    { total: 0, taxable: 0, tax: 0 },
  );
  const netTotal = round2(invoiceTotals.total - creditTotals.total);
  const netTax = round2(invoiceTotals.tax - creditTotals.tax);
  const pendingSettlement = invoices
    .filter((document) => !hasRecordedPayment(document, state))
    .reduce((total, document) => total + documentTotals(document).total, 0);
  const settledSettlement = invoices
    .filter((document) => hasRecordedPayment(document, state))
    .reduce((total, document) => total + documentTotals(document).total, 0);

  const canManage = can(state.role, "manage:sales");
  const visibleOrders=filterMarketplaceOrders(state.orders,orderSearch,orderStatusFilter);

  function downloadCsv() {
    const headers = [
      "Document",
      "Type",
      "Date",
      "Order",
      "Platform",
      "State",
      "Taxable",
      "CGST",
      "SGST",
      "IGST",
      "Total",
      "Status",
    ];
    const rows = filtered.map((document) => {
      const total = documentTotals(document);
      return [
        document.documentNumber,
        document.type,
        document.documentDate,
        document.orderId,
        document.platform,
        document.customerState,
        total.taxable,
        total.cgst,
        total.sgst,
        total.igst,
        total.total,
        document.settlementStatus,
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cresco-sales.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="w-full min-w-0 space-y-6">
      <PageHeader
        eyebrow="Document register"
        title="Sales, credit notes & GST"
        description="Meesho and offline documents. Prices are GST-inclusive; the ledger extracts taxable value and keeps credit notes linked to their original invoice."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={primaryButtonClass} onClick={() => setModalOpen(true)}>
              <ReceiptIndianRupee className="size-4" aria-hidden />
              Record sale / invoice
            </button>
            <button type="button" className={secondaryButtonClass} onClick={downloadCsv}>
              <Download className="size-4" aria-hidden />
              Export CSV
            </button>
          </div>
        }
      />

      {isReadOnly(state.role) ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#cfe3ff] bg-[#edf6ff] px-4 py-3 text-[12px] leading-5 text-[#003352]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Read-only role. You can review documents and export the register; posting
          and editing are disabled.
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-start gap-2 rounded-xl border border-success-container bg-success-container px-4 py-3 text-[12px] leading-5 text-on-success-container">
          <ReceiptIndianRupee className="mt-0.5 size-4 shrink-0" aria-hidden />
          {notice}
        </div>
      ) : null}

      {state.role === "owner" && !state.workspace.isDemo ? <MeeshoSalesSummary /> : null}

      {state.orders.some(o=>o.status==="shipped"&&!o.paidDate&&!o.status.startsWith("return_")&&o.shippedDate&&((new Date(today+"T12:00:00").getTime()-new Date(o.shippedDate).getTime())/86400000>Number(state.workspace.settings?.assumed_delivery_days??5)+Number(state.workspace.settings?.payment_days_after_delivery??7)+7))?<Card className="border-amber-300 bg-amber-50"><p className="p-4 text-sm font-semibold text-amber-900">Needs attention · {state.orders.filter(o=>o.status==="shipped"&&!o.paidDate&&o.shippedDate&&((new Date(today+"T12:00:00").getTime()-new Date(o.shippedDate).getTime())/86400000>Number(state.workspace.settings?.assumed_delivery_days??5)+Number(state.workspace.settings?.payment_days_after_delivery??7)+7)).length} orders shipped past the expected payment window. Record the missing return or RTO.</p></Card>:null}

      {(() => {
        const report = buildOrderSalesReport(state, fromMonth, toMonth, today);
        const metrics: [string, string, string][] = [
          ["Orders placed", `${report.placed} · ${formatINR(report.placedValue)}`, "Gross order value · includes cancelled and returned"],
          ["Cancelled", String(report.cancelled), "Before dispatch"],
          ["Delivered", `${report.delivered} (${report.assumedDelivered} assumed)`, "Confirmed + assumed · through today"],
          ["Cash received", formatINR(report.cashReceived), "Paid-date receipts less recorded refunds"],
          ["Refunds", formatINR(report.refunds), `Issued refund credit notes${report.refundsMissingRecord ? ` · ${report.refundsMissingRecord} missing` : ""}`],
          ["Awaiting payout", String(report.awaitingPayout), "Expected today or later"],
          ["Overdue", String(report.overdue), "As of today"],
          ["Customer returns", `${report.customerReturns} · ${formatINR(report.customerReturnValue)}`, `Product value · fees ${formatINR(report.recordedCustomerReturnFees)}${report.customerReturnsMissingFee ? ` · ${report.customerReturnsMissingFee} fee missing` : ""}`],
          ["RTO orders", String(report.rto), report.rto === 0 ? "No RTO orders" : [
            ...(report.rto > report.rtoMissingFee ? [`Recorded shipping fees ${formatINR(report.recordedRtoFees)}`] : []),
            ...(report.rtoMissingFee ? [`Fee not recorded for ${report.rtoMissingFee} order${report.rtoMissingFee === 1 ? "" : "s"}`] : []),
          ].join(" · ")],
          ["In progress", String(report.inProgress), "By order date"],
          ["Estimated net profit", formatINR(report.estimatedProfit), "Management estimate · order date"],
        ];
        return <Card className="w-full min-w-0 overflow-hidden p-4 sm:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <strong className="mr-auto text-base">Order month report</strong>
            <label className="grid gap-1 text-xs font-medium text-on-surface-variant">From month <input className={inputClass} type="month" value={fromMonth} onChange={e => setFromMonth(e.target.value)} /></label>
            <label className="grid gap-1 text-xs font-medium text-on-surface-variant">To month <input className={inputClass} type="month" value={toMonth} onChange={e => setToMonth(e.target.value)} /></label>
            <button className={secondaryButtonClass} onClick={() => { const m = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7); setFromMonth(m); setToMonth(m); }}>This month</button>
          </div>
          {fromMonth > toMonth ? <p role="alert" className="mt-4 text-sm text-error">Choose a start month that is on or before the end month.</p> : null}
          <div className="mt-5 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(([label, value, detail]) => <div key={label} className="rounded border p-3"><small className="block min-h-8 text-xs leading-4 text-on-surface-variant">{label}<span className="block text-[10px]">{detail}</span></small><div className="mt-2 break-words text-base font-semibold tabular-nums">{value}</div></div>)}</div>
          {report.rto > 0 ? <p className="mt-3 text-xs leading-5 text-on-surface-variant">RTO product value remains in gross Orders placed for tracking. The RTO card shows the order count and recorded shipping fees.</p> : null}
          <div className="mt-4 flex flex-col gap-3 border-t border-outline-variant pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 flex-1 text-xs leading-5">Breakdown: paid {report.paid} · awaiting payout {report.awaitingPayout} · overdue {report.overdue} · returned {report.customerReturns} · RTO {report.rto} · in progress {report.inProgress}. Report dates use order date ({REPORT_DATE_BASIS}); cash received uses paid date.</p>
            <button className={primaryButtonClass} onClick={() => {
              const dueOrders = getDueMeeshoOrders(state, today);
              if (!dueOrders.length) { setNotice("No due Meesho orders for payout check."); return; }
              const expected = dueOrders.reduce((sum, order) => sum + order.grossUnitPrice * order.quantity - order.discount, 0);
              const actualText = window.prompt(`Expected order value ${formatINR(expected)} before marketplace adjustments. Total actually received?`, String(expected));
              if (actualText === null) return;
              const actual = Number(actualText);
              if (!Number.isFinite(actual) || actual < 0) { setNotice("Enter a valid, non-negative payout amount."); return; }
              const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
              savePayoutCheck({ platform: "Meesho", periodStart: state.payoutChecks[0]?.periodEnd ?? date, periodEnd: date, expectedTotal: expected, actualTotal: actual, difference: actual - expected, orderIds: dueOrders.map(order => order.id) }, date);
              setNotice(`Payout saved. Difference ${formatINR(actual - expected)} remains visible in cash reconciliation.`);
            }}>Payout check (Meesho due orders)</button>
          </div>
        </Card>;
      })()}

      <Card className="w-full min-w-0 overflow-hidden">
        <CardHeader title="Marketplace orders" description="Track fulfillment separately from issued tax documents. RTO credit notes on issued invoices are flagged for CA review." />
        <div className="flex flex-wrap items-center justify-end gap-2 border-b border-outline-variant px-5 py-3">
          {canManage && state.products.some(p=>p.status==="active") ? <button type="button" className={primaryButtonClass} onClick={()=>setOrderModalOpen(true)}>Add order</button>:null}
          <div className="flex justify-end"><button className={secondaryButtonClass} onClick={()=>{
          const text=window.prompt("Paste Order IDs separated by spaces, commas or new lines"); if(!text)return;
          const ids=[...new Set(text.split(/[\s,]+/).map(x=>x.trim()).filter(Boolean))];
          const product=state.products.find(p=>p.status==="active"); if(!product)return;
          const today=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
          const known=new Set(state.orders.filter(o=>o.platform==="Meesho").map(o=>o.orderReference.toLowerCase())); const fresh=ids.filter(id=>!known.has(id.toLowerCase()));
          if(!window.confirm(`Preview: ${ids.length} IDs\n${ids.map(id=>`${known.has(id.toLowerCase())?"DUPLICATE · ":""}${id}`).join("\n")}\n\nSave ${fresh.length} unique orders?`))return;
          const ok=createLifecycleOrders(fresh.map(orderReference=>({orderReference,platform:"Meesho" as Platform,productId:product.id,quantity:1,grossUnitPrice:product.sellingPrice,discount:0,orderDate:today,customerState:state.workspace.state,placeOfSupplyCode:state.workspace.stateCode})));
          setNotice(ok?`${fresh.length} orders created in one save.`:"Nothing saved: a duplicate or invalid row was found.");
        }}>Paste IDs</button></div>
        </div>
        <div className="grid gap-3 border-b border-outline-variant bg-surface-container-low/40 p-4 sm:grid-cols-[minmax(220px,1fr)_220px]">
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Search Order ID<input className={inputClass} value={orderSearch} onChange={e=>{setOrderSearch(e.target.value);setSelectedOrders([])}} placeholder="Enter an order reference" /></label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Filter by status<select className={inputClass} value={orderStatusFilter} onChange={e=>{setOrderStatusFilter(e.target.value);setSelectedOrders([])}}><option value="all">All statuses</option>{["ordered","shipped","delivered","paid","cancelled","return_customer","return_rto","return_received","resellable","not_resellable"].map(st=><option key={st} value={st}>{st.replaceAll("_"," ")}</option>)}</select></label>
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant px-4 py-2 text-xs text-on-surface-variant">
          <span>Showing {visibleOrders.length} of {state.orders.length} orders</span>
          {orderSearch || orderStatusFilter !== "all" ? <button type="button" className="font-semibold text-primary underline" onClick={()=>{setOrderSearch("");setOrderStatusFilter("all");setSelectedOrders([])}}>Clear filters</button> : null}
        </div>
        {selectedOrders.length>0?<div className="flex max-w-full flex-wrap items-center gap-2 border-b border-outline-variant bg-surface-container-low/50 p-4"><span className="w-full text-sm font-semibold">{selectedOrders.length} selected</span>{selectedOrders.every(id=>state.orders.find(o=>o.id===id)?.status==="shipped")?<button className={secondaryButtonClass} onClick={()=>setStatusAction({ids:selectedOrders,status:"delivered"})}>Delivered</button>:null}<span className="text-xs text-on-surface-variant">Use each order’s Actions menu to cancel an unshipped order, record payment, or manage returns.</span></div>:null}{visibleOrders.length===0?<div className="m-4 rounded-xl border border-dashed border-outline-variant bg-surface-container-low/40 px-5 py-8 text-center"><p className="font-semibold text-on-surface">{state.orders.length===0?"No marketplace orders yet":"No orders match these filters"}</p><p className="mt-1 text-sm text-on-surface-variant">{state.orders.length===0?"Add an order or paste a list of Order IDs to start tracking delivery, payout, returns and stock.":"Try another Order ID or choose All statuses."}</p></div>:<div className="max-w-full overflow-x-auto scrollbar-none"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr><th className="p-2">Select</th><th className="p-2">Order ID</th><th className="p-2">Order date</th><th className="p-2">Product</th><th className="p-2">Platform</th><th className="p-2">Status</th><th className="p-2">Payout date</th><th className="p-2">Action</th></tr></thead><tbody>{visibleOrders.map(o=>{const shipped=o.shippedDate;const delivered=o.deliveredDate|| (shipped?new Date(new Date(shipped+"T12:00:00").getTime()+Number(state.workspace.settings?.assumed_delivery_days??5)*86400000).toISOString().slice(0,10):undefined);const due=delivered?new Date(new Date(delivered+"T12:00:00").getTime()+Number(state.workspace.settings?.payment_days_after_delivery??7)*86400000).toISOString().slice(0,10):"—";return <tr key={o.id} className="border-t border-outline-variant"><td className="p-2"><input type="checkbox" checked={selectedOrders.includes(o.id)} onChange={e=>setSelectedOrders(e.target.checked?[...selectedOrders,o.id]:selectedOrders.filter(id=>id!==o.id))}/></td><td className="p-2 font-semibold">{o.orderReference}</td><td className="p-2 whitespace-nowrap">{formatDate(o.orderDate)}</td><td className="p-2">{state.products.find(p=>p.id===o.productId)?.name||"—"}</td><td className="p-2">{o.platform}</td><td className="p-2">{o.status.replaceAll("_"," ")}{o.status==="shipped"&&!o.deliveredDate?<> · assumed <button className="underline" onClick={()=>setStatusAction({ids:[o.id],status:"delivered"})}>Confirm date</button></>:""}</td><td className="p-2 whitespace-nowrap">{o.paidDate?`Paid ${formatDate(o.paidDate)}`:orderHasReturnEvent(o)?"—":due}</td><td className="p-2">{canManage?<OrderActionsMenu order={o} onStatus={(status)=>setStatusAction({ids:[o.id],status})} onRefund={canRecordUnbilledOrderRefund(o,state.saleDocuments)?()=>setRefundOrderId(o.id):undefined} onUndo={()=>{const undone=undoLifecycleOrder(o.id);if(undone)setNotice(`Last update undone for order ${o.orderReference}.`);return undone}}/>:"—"}</td></tr>})}</tbody></table></div>}
      </Card>

      <LifecycleOrderModal
        open={orderModalOpen}
        onClose={() => setOrderModalOpen(false)}
        products={state.products.filter((product) => product.status === "active")}
        businessState={state.workspace.state}
        businessStateCode={state.workspace.stateCode}
        initialDate={today}
        onSave={(input, initialStatus) => {
          const ok = createLifecycleOrder(input, initialStatus);
          if (ok) {
            setOrderModalOpen(false);
            setNotice(`Marketplace order saved as ${initialStatus}. Record an issued sales invoice separately when required; orders alone do not add Output GST to CA Pack.`);
          }
          return ok;
        }}
      />
      {statusAction ? <LifecycleStatusModal
        open
        status={statusAction.status}
        order={statusAction.ids.length === 1 ? state.orders.find((order) => order.id === statusAction.ids[0]) : undefined}
        orderCount={statusAction.ids.length}
        initialDate={today}
        defaultReturnFee={Number(state.workspace.settings?.default_return_fee ?? 157)}
        onClose={() => setStatusAction(null)}
        onSave={(date, amount) => {
          const saved = statusAction.ids.length > 1
            ? transitionLifecycleOrders(statusAction.ids, statusAction.status, date) === statusAction.ids.length
            : transitionLifecycleOrder(statusAction.ids[0], statusAction.status, date, amount);
          if (saved) {
            setNotice(`${statusAction.ids.length} order${statusAction.ids.length === 1 ? "" : "s"} updated to ${statusAction.status.replaceAll("_", " ")}.`);
            if (statusAction.ids.length > 1) setSelectedOrders([]);
            setStatusAction(null);
          }
          return saved;
        }}
      /> : null}
      {refundOrderId ? <OrderRefundModal
        order={state.orders.find((order) => order.id === refundOrderId)!}
        initialDate={today}
        onClose={() => setRefundOrderId(null)}
        onSave={(date, amount) => {
          const saved = recordOrderRefund(refundOrderId, date, amount);
          if (saved) { setRefundOrderId(null); setNotice("Order refund recorded."); }
          return saved;
        }}
      /> : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Issued-document net sales"
          value={formatINR(netTotal)}
          detail={`${invoices.length} invoices less ${creditNotes.length} credit notes`}
          icon={ReceiptIndianRupee}
          tone="primary"
        />
        <StatCard
          label="Net GST"
          value={formatINR(netTax)}
          detail={`Taxable value ${formatINR(round2(invoiceTotals.taxable - creditTotals.taxable))}`}
          icon={FileText}
          tone="neutral"
        />
        <StatCard
          label="Credit notes"
          value={formatINR(creditTotals.total)}
          detail="Deducted in the credit-note month"
          icon={FileMinus2}
          tone={creditTotals.total > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Awaiting payment / payout"
          value={formatINR(pendingSettlement)}
          detail="Invoice face value without a recorded payment or payout"
          icon={RotateCcw}
          tone={pendingSettlement > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Payment / payout recorded"
          value={formatINR(settledSettlement)}
          detail="Invoice face value · actual payout may differ"
          icon={ReceiptIndianRupee}
          tone={settledSettlement > 0 ? "success" : "neutral"}
        />
      </section>

      <Card className="w-full min-w-0 overflow-hidden">
        <CardHeader
          title="Sales documents"
          description="Every row is a document. A credit note is not a negative invoice hidden inside October."
          action={
            <div className="flex max-w-full flex-wrap overflow-x-auto scrollbar-none rounded-lg border border-outline-variant bg-surface-container-low p-0.5">
              {(
                [
                  ["all", "All"],
                  ["invoice", "Invoices"],
                  ["credit_note", "Credit notes"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors",
                    filter === value
                      ? "bg-surface-container-lowest text-on-surface shadow-sm"
                      : "text-on-surface-variant hover:text-on-surface",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />
        <div className="overflow-x-auto scrollbar-none">
          <table className="w-full min-w-[940px] text-left text-[13px]">
            <thead className="bg-surface-container-low text-[11px] uppercase tracking-[0.3px] text-on-surface-variant">
              <tr>
                <th className="w-8 px-3 py-2.5" />
                <th className="px-3 py-2.5 font-bold">Document</th>
                <th className="px-3 py-2.5 font-bold">Date</th>
                <th className="px-3 py-2.5 font-bold">Platform</th>
                <th className="px-3 py-2.5 font-bold">Place of supply</th>
                <th className="px-3 py-2.5 text-right font-bold">Taxable</th>
                <th className="px-3 py-2.5 text-right font-bold">Tax</th>
                <th className="px-3 py-2.5 text-right font-bold">Total</th>
                <th className="px-5 py-2.5 font-bold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {filtered.map((document) => {
                const totals = documentTotals(document);
                const open = expanded === document.id;
                return (
                  <DocumentRows
                    key={document.id}
                    document={document}
                    open={open}
                    onToggle={() => setExpanded(open ? null : document.id)}
                    totals={totals}
                    canManage={canManage}
                    hasCreditNote={documents.some((item) => item.type === "credit_note" && item.status === "issued" && item.originalDocumentId === document.id)}
                    paymentRecorded={document.type === "invoice" && hasRecordedPayment(document, state)}
                    returnReview={Boolean(matchingOrder(state, document.platform, document.orderId)?.events.some(
                      (event) => event.status === "return_customer" || event.status === "return_rto",
                    ))}
                    stockReturnLocked={document.stockReturnStatus === "not_applicable" ||
                      Boolean(matchingOrder(state, document.platform, document.orderId))}
                    onCreditNote={() => setCreditNoteFor(document)}
                    onRecordRefund={(date) => { recordCreditRefund(document.id, date); setNotice("Refund date recorded."); }}
                    onSetReturnStatus={(status, receivedDate) => {
                      setStockReturnStatus(document.id, status, receivedDate);
                      setNotice(
                        status === "received"
                          ? "Physical return received. Stock has been added back."
                          : "Return status updated. Stock is unchanged until it is received.",
                      );
                    }}
                  />
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-on-surface-variant">
              {documents.length === 0
                ? "No sales documents have been recorded in this workspace yet."
                : "No documents match this filter."}
            </p>
          ) : null}
        </div>
      </Card>

      <Card className="border-[#cfe3ff] bg-[#f5faff]">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#003352]">
              GST treatment rules used by this register
            </h2>
            <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-[#24526f]">
              <li>· Selling prices are inclusive of GST; taxable value is extracted, not added.</li>
              <li>· Intra-state {state.workspace.state} documents use CGST + SGST; inter-state documents use IGST.</li>
              <li>· Credit notes reduce the month of the credit note, not the original invoice month.</li>
              <li>· Financial credit notes and physical stock returns are separate states.</li>
              {state.workspace.isDemo ? (
                <li>· Issued HSN 761510 is preserved; product master uses 850940 following CA direction.</li>
              ) : (
                <li>· HSN and GST rates come from the selected product master; review classifications with your CA.</li>
              )}
            </ul>
          </div>
          <Badge tone="primary">Draft for CA review</Badge>
        </div>
      </Card>

      {modalOpen ? <SaleModal
        onClose={() => setModalOpen(false)}
        isDemo={state.workspace.isDemo}
        businessStateCode={state.workspace.stateCode}
        orders={state.orders}
        documents={state.saleDocuments}
        products={state.products.filter((product) => product.status === "active")}
        onSave={(input) => {
          const error = recordSale(input);
          if (error) return error;
          setModalOpen(false);
          setNotice(state.workspace.isDemo
            ? "Demo invoice recorded in Sales documents."
            : "Invoice recorded in Sales documents.");
          return null;
        }}
      /> : null}

      {creditNoteFor ? <CreditNoteModal
        document={creditNoteFor}
        onClose={() => setCreditNoteFor(null)}
        onSave={(documentNumber, documentDate, reason) => {
          const error = recordCreditNote({
            originalDocumentId: creditNoteFor.id, documentNumber, documentDate, reason,
          });
          if (error) return error;
          setCreditNoteFor(null);
          setNotice("Credit note recorded against the original invoice. Physical stock is handled separately.");
          return null;
        }}
      /> : null}
    </div>
  );
}

function DocumentRows({
  document,
  open,
  onToggle,
  totals,
  canManage,
  hasCreditNote,
  paymentRecorded,
  returnReview,
  stockReturnLocked,
  onCreditNote,
  onRecordRefund,
  onSetReturnStatus,
}: {
  document: SaleDocument;
  open: boolean;
  onToggle: () => void;
  totals: ReturnType<typeof documentTotals>;
  canManage: boolean;
  hasCreditNote: boolean;
  paymentRecorded: boolean;
  returnReview: boolean;
  stockReturnLocked: boolean;
  onCreditNote: () => void;
  onRecordRefund: (date: string) => void;
  onSetReturnStatus: (status: StockReturnStatus, receivedDate?: string) => void;
}) {
  const [receiptDate, setReceiptDate] = useState("");
  const [editingReceiptDate, setEditingReceiptDate] = useState(false);
  const [editingRefundDate, setEditingRefundDate] = useState(false);
  const [refundDate, setRefundDate] = useState("");
  return (
    <>
      <tr className="align-top hover:bg-surface-container-low/60">
        <td className="px-3 py-3">
          <button
            type="button"
            onClick={onToggle}
            className="flex size-6 items-center justify-center rounded-md text-on-surface-variant hover:bg-surface-container-low"
            aria-label={open ? "Collapse document" : "Expand document"}
          >
            <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
          </button>
        </td>
        <td className="px-3 py-3">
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
          <span className="text-on-surface">{document.customerState}</span>
          <span className="mt-0.5 block text-[11px] text-on-surface-variant">
            {document.taxType === "igst" ? "IGST" : "CGST + SGST"} · {document.placeOfSupplyCode}
          </span>
        </td>
        <td className="px-3 py-3 text-right tabular-nums">{formatINR(totals.taxable)}</td>
        <td className="px-3 py-3 text-right tabular-nums">{formatINR(totals.tax)}</td>
        <td className="px-3 py-3 text-right font-bold tabular-nums">
          {document.type === "credit_note" ? "− " : ""}
          {formatINR(totals.total)}
        </td>
        <td className="px-5 py-3">
          <Badge
            tone={
              document.type === "credit_note"
                ? "warning"
                : paymentRecorded
                  ? "success"
                  : "neutral"
            }
          >
            {document.type === "credit_note" ? "Credit" : paymentRecorded
              ? (isMarketplacePlatform(document.platform) ? "Payout recorded" : "Payment recorded")
              : (isMarketplacePlatform(document.platform) ? "Payout pending" : "Payment pending")}
          </Badge>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={9} className="bg-surface-container-low/50 px-5 py-4">
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
                  Lines
                </p>
                <div className="space-y-2">
                  {document.lines.map((line) => (
                    <div
                      key={line.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2"
                    >
                      <div>
                        <p className="text-[12px] font-bold text-on-surface">
                          {line.description}
                        </p>
                        <p className="font-mono text-[10px] text-on-surface-variant">
                          HSN {line.hsn} · {line.qty} × {formatINR(line.gross / line.qty)} ·{" "}
                          {formatPercent(line.taxRate)} GST
                        </p>
                      </div>
                      <p className="text-right text-[12px] font-bold tabular-nums">
                        {formatINR(line.total)}
                      </p>
                    </div>
                  ))}
                  {document.charges.map((charge) => (
                    <div
                      key={charge.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-dashed border-outline-variant px-3 py-2"
                    >
                      <div>
                        <p className="text-[12px] font-bold text-on-surface">{charge.label}</p>
                        <p className="font-mono text-[10px] text-on-surface-variant">
                          HSN {charge.hsn} · {formatPercent(charge.taxRate)} GST
                        </p>
                      </div>
                      <p className="text-right text-[12px] font-bold tabular-nums">
                        {formatINR(charge.total)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-3">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
                  Document detail
                </p>
                <DetailLine label="Order ID" value={document.orderId} mono />
                <DetailLine label="Order date" value={formatDate(document.orderDate)} />
                {document.type === "invoice" && isMarketplacePlatform(document.platform)
                  ? <DetailLine label="Marketplace payout" value={paymentRecorded ? "Recorded" : "Not recorded"} />
                  : <>
                    <DetailLine label="Payment" value={document.paymentStatus} />
                    <DetailLine label="Settlement" value={document.settlementStatus} />
                  </>}
                <DetailLine
                  label="Stock return"
                  value={document.stockReturnStatus.replaceAll("_", " ")}
                />
                {document.notes ? (
                  <p className="mt-2 border-t border-outline-variant pt-2 text-[11px] leading-4 text-on-surface-variant">
                    {document.notes}
                  </p>
                ) : null}
                {document.type === "invoice" && returnReview && !hasCreditNote ? (
                  <p className="mt-3 text-xs text-amber-700">This order has a return. Review whether a credit note is needed.</p>
                ) : null}
                {document.type === "invoice" && canManage && !hasCreditNote ? (
                  <button
                    type="button"
                    className={`${secondaryButtonClass} mt-3 w-full`}
                    onClick={onCreditNote}
                  >
                    <FileMinus2 className="size-4" aria-hidden />
                    Record credit note
                  </button>
                ) : null}
                {document.type === "credit_note" ? <div className="mt-3 space-y-2 border-t border-outline-variant pt-3">
                  <p className="text-[11px] text-on-surface-variant">{document.paymentStatus === "refunded"
                    ? `Refund recorded ${formatDate(document.refundDate ?? document.documentDate)}`
                    : "Refund not recorded. Confirm only after the full amount has been refunded."}</p>
                  {editingRefundDate ? <div className="grid gap-2">
                    <label className="text-[11px] font-bold text-on-surface-variant">Actual refund date
                      <input className={inputClass} type="date" value={refundDate} onChange={(event) => setRefundDate(event.target.value)} />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={secondaryButtonClass} disabled={!isValidIsoDate(refundDate)} onClick={() => { onRecordRefund(refundDate); setEditingRefundDate(false); }}>Confirm full refund</button>
                      <button type="button" className={secondaryButtonClass} onClick={() => setEditingRefundDate(false)}>Cancel</button>
                    </div>
                  </div> : canManage ? <button type="button" className={secondaryButtonClass} onClick={() => { setRefundDate(document.refundDate ?? todayLocalDate()); setEditingRefundDate(true); }}>
                    {document.paymentStatus === "refunded" ? "Update refund date" : "Record full refund"}
                  </button> : null}
                </div> : null}
                {document.type === "credit_note" ? (
                  <div className="mt-3">
                    <label
                      className="text-[11px] font-bold text-on-surface-variant"
                      htmlFor={`return-${document.id}`}
                    >
                      Physical return
                    </label>
                    <select
                      id={`return-${document.id}`}
                      className={inputClass}
                      value={editingReceiptDate ? "received" : document.stockReturnStatus}
                      disabled={!canManage || stockReturnLocked}
                      onChange={(event) => {
                        const status = event.target.value as StockReturnStatus;
                        if (status === "received") { setReceiptDate(document.stockReturnDate ?? todayLocalDate()); setEditingReceiptDate(true); }
                        else { setEditingReceiptDate(false); onSetReturnStatus(status); }
                      }}
                    >
                      <option value="pending">Pending — not received</option>
                      <option value="received">Received — stock added</option>
                      <option value="not_returned">Not returned</option>
                      <option value="not_applicable">Handled separately</option>
                    </select>
                    {stockReturnLocked ? <p className="mt-1 text-xs text-on-surface-variant">Use the linked order to record physical returns and inspection.</p> : null}
                    {editingReceiptDate ? <div className="mt-2 grid gap-2">
                      <label className="text-[11px] font-bold text-on-surface-variant">Physical receipt date
                        <input className={inputClass} type="date" value={receiptDate} onChange={(event) => setReceiptDate(event.target.value)} />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={secondaryButtonClass} disabled={!isValidIsoDate(receiptDate)} onClick={() => {
                          onSetReturnStatus("received", receiptDate); setEditingReceiptDate(false);
                        }}>Confirm receipt</button>
                        <button type="button" className={secondaryButtonClass} onClick={() => setEditingReceiptDate(false)}>Cancel</button>
                      </div>
                    </div> : document.stockReturnStatus === "received" ? <div className="mt-2 text-[11px] text-on-surface-variant">
                      {document.stockReturnDate ? `Received ${formatDate(document.stockReturnDate)}` : "Receipt date not recorded"}
                      {canManage ? <button type="button" className="ml-2 text-primary underline" onClick={() => { setReceiptDate(document.stockReturnDate ?? todayLocalDate()); setEditingReceiptDate(true); }}>Set date</button> : null}
                    </div> : null}
                    <p className="mt-1 text-[10px] leading-4 text-on-surface-variant">
                      A credit note alone never moves stock; only a received return does.
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function DetailLine({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-outline-variant py-1.5 last:border-0">
      <span className="text-[11px] text-on-surface-variant">{label}</span>
      <span className={cn("text-right text-[11px] font-bold text-on-surface", mono && "font-mono")}>
        {value || "—"}
      </span>
    </div>
  );
}

function LifecycleOrderModal({
  open,
  onClose,
  onSave,
  products,
  businessState,
  businessStateCode,
  initialDate,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (input: Omit<LifecycleOrder, "id" | "status" | "events" | "platformAdjustment">, initialStatus: "ordered" | "shipped") => boolean;
  products: Product[];
  businessState: string;
  businessStateCode: string;
  initialDate: string;
}) {
  const [orderReference, setOrderReference] = useState("");
  const [platform, setPlatform] = useState<Platform>("Meesho");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");
  const [grossUnitPrice, setGrossUnitPrice] = useState(String(products[0]?.sellingPrice ?? 0));
  const [discount, setDiscount] = useState("0");
  const [orderDate, setOrderDate] = useState(initialDate);
  const [initialStatus, setInitialStatus] = useState<"ordered" | "shipped">("shipped");
  const [shippedDate, setShippedDate] = useState(initialDate);
  const [customerState, setCustomerState] = useState(businessState);
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(businessStateCode);
  const [error, setError] = useState("");
  const defaultProductId = products[0]?.id ?? "";
  const defaultProductPrice = products[0]?.sellingPrice ?? 0;

  /* eslint-disable react-hooks/set-state-in-effect -- Reset controlled fields whenever this modal opens for a fresh order. */
  useEffect(() => {
    if (!open) return;
    setOrderReference("");
    setPlatform("Meesho");
    setProductId(defaultProductId);
    setQuantity("1");
    setGrossUnitPrice(String(defaultProductPrice));
    setDiscount("0");
    setOrderDate(initialDate);
    setInitialStatus("shipped");
    setShippedDate(initialDate);
    setCustomerState(businessState);
    setPlaceOfSupplyCode(businessStateCode);
    setError("");
  }, [open, defaultProductId, defaultProductPrice, initialDate, businessState, businessStateCode]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const total = Math.max(0, (Number(grossUnitPrice) || 0) * (Number(quantity) || 0) - (Number(discount) || 0));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add marketplace order"
      description="Record the order details for delivery, payout, returns and stock tracking. This does not issue a tax invoice."
      wide
    >
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        setError("");
        const saved = onSave({
          orderReference: orderReference.trim(),
          platform,
          productId,
          quantity: Number(quantity),
          grossUnitPrice: Number(grossUnitPrice),
          discount: Number(discount),
          orderDate,
          customerState: customerState.trim(),
          placeOfSupplyCode: placeOfSupplyCode.trim(),
            shippedDate: initialStatus === "shipped" ? shippedDate : undefined,
        }, initialStatus);
        if (!saved) setError("Could not save this order. Check the details and make sure this Order ID is not already recorded for this platform.");
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Marketplace Order ID
            <input className={inputClass} value={orderReference} onChange={(e) => setOrderReference(e.target.value)} required maxLength={160} placeholder="Enter the Order ID" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Platform
            <select className={inputClass} value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
              {(["Meesho", "Amazon", "Flipkart", "Website", "Offline"] as Platform[]).map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Order stage
            <select className={inputClass} value={initialStatus} onChange={(e) => setInitialStatus(e.target.value as "ordered" | "shipped")}>
              <option value="shipped">Already shipped</option>
              <option value="ordered">Not shipped yet</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant sm:col-span-2">Product
            <select className={inputClass} value={productId} onChange={(e) => {
              const next = products.find((product) => product.id === e.target.value);
              setProductId(e.target.value);
              if (next) setGrossUnitPrice(String(next.sellingPrice));
            }} required>
              {products.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Order date
            <input className={inputClass} type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} required />
          </label>
          {initialStatus === "shipped" ? <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Shipped date
            <input className={inputClass} type="date" value={shippedDate} onChange={(e) => setShippedDate(e.target.value)} required />
          </label> : null}
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Customer state
            <input className={inputClass} value={customerState} onChange={(e) => setCustomerState(e.target.value)} required maxLength={100} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Place of supply state code
            <input className={inputClass} value={placeOfSupplyCode} onChange={(e) => setPlaceOfSupplyCode(e.target.value)} required inputMode="numeric" maxLength={2} pattern="[0-9]{1,2}" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Quantity
            <input className={inputClass} type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Selling price per unit (₹, GST inclusive)
            <input className={inputClass} type="number" min="0" step="0.01" value={grossUnitPrice} onChange={(e) => setGrossUnitPrice(e.target.value)} required />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Order discount (₹)
            <input className={inputClass} type="number" min="0" max={Math.max(0, (Number(grossUnitPrice) || 0) * (Number(quantity) || 0))} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} required />
          </label>
          <div className="flex items-end rounded-lg bg-surface-container-low px-4 py-3 sm:col-span-2 sm:justify-between">
            <span className="text-sm text-on-surface-variant">Expected gross order value</span>
            <strong className="ml-auto text-base tabular-nums text-on-surface">{formatINR(total)}</strong>
          </div>
        </div>
        {error ? <p role="alert" className="rounded-lg border border-error/30 bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p> : null}
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryButtonClass}>Save order</button>
        </div>
      </form>
    </Modal>
  );
}

function OrderRefundModal({ order, initialDate, onClose, onSave }: {
  order?: LifecycleOrder;
  initialDate: string;
  onClose: () => void;
  onSave: (date: string, amount: number) => boolean;
}) {
  const total = Math.max(0, (order?.grossUnitPrice ?? 0) * (order?.quantity ?? 0) - (order?.discount ?? 0));
  const [date, setDate] = useState(order?.refundDate ?? initialDate);
  const [amount, setAmount] = useState(String(order?.refundAmount ?? round2(total)));
  const [error, setError] = useState("");
  return <Modal open onClose={onClose} title="Record order refund" description={`Order ${order?.orderReference ?? ""} · enter the amount actually refunded.`}>
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!onSave(date, Number(amount))) setError("Check the refund date and amount. The amount must be positive and within the order value.");
    }}>
      <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Refund date
        <input className={inputClass} type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Refund amount (₹)
        <input className={inputClass} type="number" min="0.01" max={round2(total)} step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} />
      </label>
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryButtonClass}>Save refund</button>
      </div>
    </form>
  </Modal>;
}

function LifecycleStatusModal({
  open,
  status,
  order,
  orderCount,
  initialDate,
  defaultReturnFee,
  onClose,
  onSave,
}: {
  open: boolean;
  status: LifecycleOrderStatus;
  order?: LifecycleOrder;
  orderCount: number;
  initialDate: string;
  defaultReturnFee: number;
  onClose: () => void;
  onSave: (date: string, amount?: number) => boolean;
}) {
  const needsAmount = status === "paid" || status === "return_customer" || status === "return_rto";
  const defaultAmount = status === "paid" && order
    ? Math.max(0, order.grossUnitPrice * order.quantity - order.discount + order.platformAdjustment)
    : status === "return_customer" ? defaultReturnFee : 0;
  const [date, setDate] = useState(initialDate);
  const [amount, setAmount] = useState(String(defaultAmount));
  const [error, setError] = useState("");
  const labels: Record<LifecycleOrderStatus, string> = {
    ordered: "Ordered",
    shipped: "Shipped",
    delivered: "Delivered",
    paid: "Paid",
    cancelled: "Cancelled",
    return_customer: "Customer return",
    return_rto: "Return to origin (RTO)",
    return_received: "Return received",
    resellable: "Resellable",
    not_resellable: "Not resellable",
  };

  /* eslint-disable react-hooks/set-state-in-effect -- Reset controlled fields for the selected status action. */
  useEffect(() => {
    if (!open) return;
    setDate(initialDate);
    setAmount(String(defaultAmount));
    setError("");
  }, [open, status, initialDate, defaultAmount]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Record ${labels[status].toLowerCase()}`}
      description={orderCount > 1 ? `Apply this date to ${orderCount} selected orders.` : `Update order ${order?.orderReference ?? ""} and record the event date.`}
    >
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        setError("");
        const saved = onSave(date, needsAmount ? Number(amount) : undefined);
        if (!saved) setError("This status could not be saved. Check that the order is at the correct stage and review the entered details.");
      }}>
        <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">{labels[status]} date
          <input className={inputClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </label>
        {needsAmount ? <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">{status === "paid" ? "Amount received (₹)" : status === "return_rto" ? "RTO shipping fee (₹)" : "Return shipping fee (₹)"}
          <input className={inputClass} type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          <span className="text-[11px] font-normal">{status === "paid" ? "Enter the amount actually received for this order." : "Enter the marketplace return charge (use 0 if there was no charge). This does not record a customer refund."}</span>
        </label> : null}
        {error ? <p role="alert" className="rounded-lg border border-error/30 bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p> : null}
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryButtonClass}>Save status</button>
        </div>
      </form>
    </Modal>
  );
}

function OrderActionsMenu({
  order,
  onStatus,
  onRefund,
  onUndo,
}: {
  order: LifecycleOrder;
  onStatus: (status: LifecycleOrderStatus) => void;
  onRefund?: () => void;
  onUndo: () => boolean;
}) {
  const [open, setOpen] = useState(false);
  const nextStatus: Partial<Record<LifecycleOrderStatus, LifecycleOrderStatus>> = {
    shipped: "delivered",
    delivered: "paid",
    return_customer: "return_received",
    return_rto: "return_received",
  };
  const actions: { status: LifecycleOrderStatus; label: string }[] = [];
  if (order.status === "ordered") actions.push({ status: "cancelled", label: "Cancel order" });
  if (nextStatus[order.status]) {
    const status = nextStatus[order.status]!;
    actions.push({ status, label: status.replaceAll("_", " ") });
  }
  if (order.status === "shipped" || order.status === "delivered") {
    actions.push({ status: "return_customer", label: "Customer return" });
    actions.push({ status: "return_rto", label: "RTO" });
  }
  if (order.status === "paid") {
    actions.push({ status: "return_customer", label: "Customer return" });
  }
  if (order.status === "return_received") {
    actions.push({ status: "resellable", label: "Resellable" });
    actions.push({ status: "not_resellable", label: "Not resellable" });
  }

  return <>
    <button type="button" className="rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-semibold hover:bg-surface-container-low" onClick={() => setOpen(true)}>Actions</button>
    <Modal open={open} onClose={() => setOpen(false)} title={`Order ${order.orderReference}`} description={`${order.status.replaceAll("_", " ")} · ${order.platform}`}>
      <div className="grid gap-2">
        {actions.map((action) => <button key={action.status} type="button" className={secondaryButtonClass} onClick={() => { setOpen(false); onStatus(action.status); }}>{action.label}</button>)}
        {onRefund ? <button type="button" className={secondaryButtonClass} onClick={() => { setOpen(false); onRefund(); }}>{order.refundDate ? "Update recorded refund" : "Record refund"}</button> : null}
        {canUndoLifecycleOrder(order) ? <button type="button" className={secondaryButtonClass} onClick={() => { if (onUndo()) setOpen(false); }}>Undo last change</button> : null}
        {actions.length === 0 && !onRefund && !canUndoLifecycleOrder(order) ? <p className="text-sm text-on-surface-variant">No status actions are available at this stage.</p> : null}
      </div>
    </Modal>
  </>;
}

function SaleModal({
  onClose,
  onSave,
  products,
  orders,
  documents,
  isDemo,
  businessStateCode,
}: {
  onClose: () => void;
  onSave: (input: NewSaleInput) => string | null;
  products: Product[];
  orders: LifecycleOrder[];
  documents: SaleDocument[];
  isDemo: boolean;
  businessStateCode: string;
}) {
  const [productId, setProductId] = useState(products[0]?.id || "");
  const [qty, setQty] = useState("1");
  const [gross, setGross] = useState(String(products[0]?.sellingPrice || 0));
  const [discount, setDiscount] = useState("0");
  const [hsn, setHsn] = useState(products[0]?.hsn || "");
  const [taxPercent, setTaxPercent] = useState(String((products[0]?.gstRate || 0) * 100));
  const [platform, setPlatform] = useState<Platform>("Meesho");
  const [customerState, setCustomerState] = useState("");
  const [placeCode, setPlaceCode] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<"pending" | "paid">("pending");
  const [orderId, setOrderId] = useState("");
  const [linkedOrderId, setLinkedOrderId] = useState("");
  const [error, setError] = useState("");

  const selected = products.find((product) => product.id === productId);
  const linkedOrder = orders.find((order) => order.id === linkedOrderId);
  const matching = matchingOrder({ orders }, platform, orderId);
  const taxType: TaxType = placeCode.trim() && placeCode.trim().padStart(2, "0") === businessStateCode.trim().padStart(2, "0")
    ? "cgst_sgst" : "igst";
  const grossTotal = Number(qty) * Number(gross);
  const preview = selected && Number.isInteger(Number(qty)) && Number(qty) > 0 &&
    Number.isFinite(grossTotal) && grossTotal >= 0 && Number(discount) >= 0 && Number(discount) <= grossTotal
    && taxPercent.trim() !== "" && Number.isFinite(Number(taxPercent)) && Number(taxPercent) >= 0 && Number(taxPercent) <= 100
    ? splitInclusive(grossTotal, Number(discount), Number(taxPercent) / 100, taxType) : null;
  const availableOrders = orders.filter((order) => order.status !== "cancelled" &&
    products.some((product) => product.id === order.productId) &&
    !documents.some((document) => document.type === "invoice" && document.status === "issued" &&
      document.platform === order.platform && document.orderId.trim().toLowerCase() === order.orderReference.trim().toLowerCase()));

  function linkOrder(id: string) {
    setLinkedOrderId(id);
    setError("");
    const order = orders.find((item) => item.id === id);
    if (!order) return;
    setOrderId(order.orderReference);
    setPlatform(order.platform);
    setProductId(order.productId);
    const product = products.find((item) => item.id === order.productId);
    setHsn(product?.hsn || "");
    setTaxPercent(String(Number(((product?.gstRate || 0) * 100).toFixed(4))));
    setQty(String(order.quantity));
    setGross(String(order.grossUnitPrice));
    setDiscount(String(order.discount));
    setCustomerState(order.customerState);
    setPlaceCode(order.placeOfSupplyCode);
    setPaymentStatus(order.paidDate ? "paid" : "pending");
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Record an existing invoice"
      description={isDemo ? "Demo only. Record invoice details to preview the ledger entry." :
        "Record the number and date from the actual invoice. This adds an issued document to the ledger."}
      wide
    >
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const result = onSave({
          orderId, productId, qty: Number(qty), gross: Number(gross), discount: Number(discount),
          hsn, taxRate: Number(taxPercent) / 100, platform, customerState, placeOfSupplyCode: placeCode, taxType, documentDate, documentNumber, paymentStatus,
        });
        if (result) setError(result);
      }}>
        <div>
          <label className={labelClass} htmlFor="sale-link-order">Link existing marketplace order (optional)</label>
          <select id="sale-link-order" className={inputClass} value={linkedOrderId} onChange={(event) => linkOrder(event.target.value)}>
            <option value="">Enter details manually</option>
            {availableOrders.map((order) => <option key={order.id} value={order.id}>
              {order.platform} · {order.orderReference} · {order.status.replaceAll("_", " ")}
            </option>)}
          </select>
          <p className="mt-1 text-xs text-on-surface-variant">Linking fills the order details. Product and quantity must match the linked order.</p>
          {linkedOrder && ["return_customer", "return_rto", "return_received", "resellable", "not_resellable"].includes(linkedOrder.status) ?
            <p className="mt-1 text-xs text-amber-700">This order has a return. Record only an invoice that was actually issued, then review any required credit note.</p> : null}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="sale-number">Invoice number</label>
            <input id="sale-number" className={inputClass} value={documentNumber} required maxLength={160}
              onChange={(event) => setDocumentNumber(event.target.value)} placeholder="Number on the invoice" />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-date">Invoice date</label>
            <input id="sale-date" type="date" className={inputClass} value={documentDate} required
              onChange={(event) => setDocumentDate(event.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-order-id">Order ID / reference</label>
            <input id="sale-order-id" className={inputClass} value={orderId} required maxLength={160}
              readOnly={Boolean(linkedOrderId)} onChange={(event) => setOrderId(event.target.value)}
              placeholder="Marketplace or offline reference" />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-platform">Platform</label>
            <select id="sale-platform" className={inputClass} value={platform} disabled={Boolean(linkedOrderId)}
              onChange={(event) => setPlatform(event.target.value as Platform)}>
              {["Meesho", "Offline", "Website", "Amazon", "Flipkart"].map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="sale-product">Product</label>
          <select id="sale-product" className={inputClass} value={productId} onChange={(event) => {
            setProductId(event.target.value);
            const product = products.find((item) => item.id === event.target.value);
            if (product) {
              setGross(String(product.sellingPrice));
              setHsn(product.hsn);
              setTaxPercent(String(Number((product.gstRate * 100).toFixed(4))));
            }
          }}>
            {products.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="sale-hsn">Invoice HSN</label>
            <input id="sale-hsn" className={inputClass} value={hsn} required maxLength={32}
              onChange={(event) => setHsn(event.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-gst">Invoice GST rate (%)</label>
            <input id="sale-gst" type="number" min="0" max="100" step="0.0001" required className={inputClass}
              value={taxPercent} onChange={(event) => setTaxPercent(event.target.value)} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="sale-qty">Quantity</label>
            <input id="sale-qty" type="number" min="1" step="1" required className={inputClass} value={qty}
              onChange={(event) => setQty(event.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-gross">Gross per unit (₹)</label>
            <input id="sale-gross" type="number" min="0" step="0.01" required className={inputClass} value={gross}
              onChange={(event) => setGross(event.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-discount">Line discount (₹)</label>
            <input id="sale-discount" type="number" min="0" step="0.01" required className={inputClass} value={discount}
              onChange={(event) => setDiscount(event.target.value)} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="sale-state">Customer state</label>
            <input id="sale-state" className={inputClass} required value={customerState}
              onChange={(event) => setCustomerState(event.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-code">Place-of-supply code</label>
            <input id="sale-code" className={inputClass} required pattern="[0-9]{2}" maxLength={2} value={placeCode}
              onChange={(event) => setPlaceCode(event.target.value)} placeholder="e.g. 19" />
          </div>
          <div>
            {isMarketplacePlatform(platform) ? <>
              <span className={labelClass}>Marketplace payout</span>
              <p className={`${inputClass} flex items-center`}>{matching?.paidDate && matching.receivedAmount != null ? "Recorded on order" : "Not recorded"}</p>
            </> : <>
              <label className={labelClass} htmlFor="sale-payment">Invoice payment status</label>
              <select id="sale-payment" className={inputClass} value={paymentStatus}
                onChange={(event) => setPaymentStatus(event.target.value as "pending" | "paid")}>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
              </select>
            </>}
          </div>
        </div>
        {isMarketplacePlatform(platform) ? <p className="text-xs text-on-surface-variant">Record actual marketplace payouts in Marketplace orders. Linking an invoice does not record a payout.</p> : null}
        {selected && preview && /^\d{2}$/.test(placeCode.trim()) ? <div className="rounded-lg border border-outline-variant bg-surface-container-low p-3 text-sm">
          <p className="font-semibold">Invoice preview · HSN {hsn} · {formatPercent(Number(taxPercent) / 100)} GST</p>
          <div className="mt-2 grid gap-1 sm:grid-cols-2">
            <DetailLine label="Taxable value" value={formatINR(preview.taxable)} />
            {taxType === "igst" ? <DetailLine label="IGST" value={formatINR(preview.igst)} /> : <>
              <DetailLine label="CGST" value={formatINR(preview.cgst)} />
              <DetailLine label="SGST" value={formatINR(preview.sgst)} />
            </>}
            <DetailLine label="Total including GST" value={formatINR(preview.total)} />
          </div>
          <p className="mt-1 text-xs text-on-surface-variant">HSN and GST default to the product master. Enter the values shown on the actual invoice.</p>
        </div> : null}
        {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
          <button type="submit" disabled={!products.length} className={primaryButtonClass}>
            {isDemo ? "Record demo invoice" : "Record invoice"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function CreditNoteModal({
  document,
  onClose,
  onSave,
}: {
  document: SaleDocument;
  onClose: () => void;
  onSave: (documentNumber: string, documentDate: string, reason: string) => string | null;
}) {
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  return (
    <Modal
      open
      onClose={onClose}
      title="Record a credit note"
      description="Record the full-value credit note against its original invoice. Physical stock returns are handled separately."
    >
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const result = onSave(documentNumber, documentDate, reason);
        if (result) setError(result);
      }}>
        <div className="rounded-lg bg-surface-container-low p-3 text-[12px] leading-5 text-on-surface-variant">
          Correcting <span className="font-mono text-on-surface">{document.documentNumber}</span>
          {" · "}{document.platform}{" · "}{formatINR(documentTotals(document).total)}
        </div>
        <div>
          <label className={labelClass} htmlFor="cn-number">Credit note number</label>
          <input id="cn-number" className={inputClass} value={documentNumber} required maxLength={160}
            onChange={(event) => setDocumentNumber(event.target.value)} placeholder="Number on the credit note" />
        </div>
        <div>
          <label className={labelClass} htmlFor="cn-date">Credit note date</label>
          <input id="cn-date" type="date" className={inputClass} value={documentDate} required min={document.documentDate}
            onChange={(event) => setDocumentDate(event.target.value)} />
          <p className="mt-1 text-xs text-on-surface-variant">The credit note belongs to the period of this date.</p>
        </div>
        <div>
          <label className={labelClass} htmlFor="cn-reason">Reason (optional)</label>
          <input id="cn-reason" className={inputClass} value={reason}
            onChange={(event) => setReason(event.target.value)} placeholder="e.g. Customer return" />
        </div>
        {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryButtonClass}>Record credit note</button>
        </div>
      </form>
    </Modal>
  );
}
