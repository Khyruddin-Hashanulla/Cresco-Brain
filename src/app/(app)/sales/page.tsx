"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Clipboard,
  Plus,
  Search,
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
  getStockForProduct,
  isValidIsoDate,
  round2,
  splitInclusive,
} from "@/lib/accounting";
import { buildOrderSalesReport, getDueMarketplaceOrders } from "@/lib/order-sales-report";
import { assumedDeliveryDate, expectedPayoutDate, canRecordUnbilledOrderRefund, canUndoLifecycleOrder } from "@/lib/order-lifecycle";
import { filterSalesDocuments, filterSalesOrders, toggleVisibleOrders } from "@/lib/sales-filters";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";
import type { LifecycleOrder, LifecycleOrderStatus, Platform, Product, SaleDocument, StockReturnStatus, TaxType } from "@/lib/types";
import { cn } from "@/lib/cn";
import { OrderRegisterDetail } from "@/components/order-register-detail";
import { orderRegisterDetails, summarizeOrderSelection } from "@/lib/order-register-details";
import { toCsv, type CsvCell } from "@/lib/csv";
import { MeeshoSalesSummary } from "@/components/meesho-sales-summary";
import { todayLocalDate } from "@/lib/returns";
import { hasRecordedPayment, isMarketplacePlatform, matchingOrder, ordersAwaitingInvoice, type NewSaleInput } from "@/lib/sale-invoices";
import { INDIA_STATES, nextSaleAction, type SaleOrderInput, type SaleStage } from "@/lib/sale-workflow";

type Filter = "all" | "invoice" | "credit_note";
type SalesTab = "orders" | "documents" | "invoices" | "credit_notes" | "reports";
const REPORT_DATE_BASIS = "order_date" as const;

function orderHasReturnEvent(order: LifecycleOrder) {
  return order.events.some((event) => event.status === "return_customer" || event.status === "return_rto");
}

function safeDays(value: unknown, fallback: number) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : fallback;
}

export default function SalesPage() {
  const { state, hydrated, recordSale, recordSaleOrders, recordCreditNote, recordCreditRefund, recordOrderRefund, setStockReturnStatus, transitionLifecycleOrder, transitionLifecycleOrders, undoLifecycleOrder, savePayoutCheck } = useDemo();
  const [filter, setFilter] = useState<Filter>("all");
  const [salesTab, setSalesTab] = useState<SalesTab>("orders");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(null);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [bulkOrderMode, setBulkOrderMode] = useState(false);
  const [statusAction, setStatusAction] = useState<{ ids: string[]; status: LifecycleOrderStatus } | null>(null);
  const [creditNoteFor, setCreditNoteFor] = useState<SaleDocument | null>(null);
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [payoutCheckOpen, setPayoutCheckOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [selectedOrders,setSelectedOrders]=useState<string[]>([]);
  const [orderSearch,setOrderSearch]=useState("");
  const [orderStatusFilter,setOrderStatusFilter]=useState("all");
  const [platformFilter,setPlatformFilter]=useState("all");
  const [registerMonth, setRegisterMonth] = useState("");
  const [orderPage, setOrderPage] = useState(0);
  const [today,setToday]=useState("");
  const [fromMonth,setFromMonth]=useState("");
  const [toMonth,setToMonth]=useState("");

  /* eslint-disable react-hooks/set-state-in-effect -- Current date/month are read once on mount so prerender never evaluates new Date(). */
  useEffect(()=>{
    const localDate=todayLocalDate();
    const month=localDate.slice(0,7);
    setToday(localDate);
    setFromMonth(month);
    setToMonth(month);
  },[]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!hydrated) return;
    const openSale = () => {
      if (can(state.role, "manage:sales")) {
        setBulkOrderMode(false);
        setOrderModalOpen(true);
      }
    };
    const handleHash = () => {
      if (window.location.hash !== "#record-sale") return;
      openSale();
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    };
    handleHash();
    window.addEventListener("cresco:record-sale", openSale);
    window.addEventListener("hashchange", handleHash);
    return () => {
      window.removeEventListener("cresco:record-sale", openSale);
      window.removeEventListener("hashchange", handleHash);
    };
  }, [hydrated, state.role]);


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
    .filter((document) => {
      if (hasRecordedPayment(document, state)) return false;
      const order = matchingOrder(state, document.platform, document.orderId);
      return !order || (!orderHasReturnEvent(order) && order.status !== "cancelled" &&
        !["return_customer", "return_rto", "return_received", "resellable", "not_resellable"].includes(order.status));
    })
    .reduce((total, document) => total + documentTotals(document).total, 0);
  const settledSettlement = invoices
    .filter((document) => hasRecordedPayment(document, state))
    .reduce((total, document) => total + documentTotals(document).total, 0);

  const canManage = can(state.role, "manage:sales");
  const preferred = state.workspace.sellingPlatform ?? state.workspace.settings?.pricing_defaults?.platform ?? "Meesho";
  const initialPlatform: Platform = preferred === "Shopify" || preferred === "Own website" ? "Website" : preferred === "Other" ? "Offline" : preferred;
  const periodOrders = state.orders.filter(order => !registerMonth || order.orderDate.startsWith(registerMonth));
  const visibleOrders = filterSalesOrders(periodOrders, (order) => {
    const product = state.products.find(p => p.id === order.productId);
    return `${product?.name ?? ""} ${product?.sku ?? ""}`;
  }, orderSearch, orderStatusFilter, platformFilter);
  const pageSize = 10;
  const lastPage = Math.max(0, Math.ceil(visibleOrders.length / pageSize) - 1);
  const currentPage = Math.min(orderPage, lastPage);
  const pageOrders = visibleOrders.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const periodSummary = summarizeOrderSelection(state, periodOrders);
  const returnCount = periodOrders.filter(order => orderHasReturnEvent(order) || ["return_customer", "return_rto"].includes(order.status)).length;
  const selectedRows = state.orders.filter(order => selectedOrders.includes(order.id));
  const selection = summarizeOrderSelection(state, selectedRows);
  const allVisibleSelected = visibleOrders.length > 0 && visibleOrders.every(order => selectedOrders.includes(order.id));
  const orderedSelection = selectedRows.filter(order => order.status === "ordered").map(order => order.id);
  const shippedSelection = selectedRows.filter(order => order.status === "shipped").map(order => order.id);

  function downloadCsv() {
    let rows: CsvCell[][];
    if (salesTab === "orders") {
      rows = [
        ["Order ID", "Order date", "Product", "Platform", "Quantity", "Unit price", "Discount", "Order value", "Status", "Paid date", "Recorded payout"],
        ...visibleOrders.map(order => [
          order.orderReference, order.orderDate, state.products.find(product => product.id === order.productId)?.name ?? "",
          order.platform, order.quantity, order.grossUnitPrice, order.discount,
          round2(Math.max(0, order.grossUnitPrice * order.quantity - order.discount)), order.status,
          order.paidDate ?? "", order.receivedAmount ?? null,
        ]),
      ];
    } else {
      const exportDocuments = salesTab === "invoices" ? invoices : salesTab === "credit_notes" ? creditNotes : documents;
      rows = [
        ["Document", "Type", "Date", "Order", "Platform", "State", "Taxable", "CGST", "SGST", "IGST", "Total", "Status"],
        ...exportDocuments.map(document => {
          const total = documentTotals(document);
          return [document.documentNumber, document.type, document.documentDate, document.orderId, document.platform,
            document.customerState, total.taxable, total.cgst, total.sgst, total.igst, total.total, document.settlementStatus];
        }),
      ];
    }
    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = salesTab === "orders" ? "cresco-orders.csv" : "cresco-sales-documents.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="sales-workspace w-full min-w-0 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#192b39]">Daily orders & sales</h1>
          <p className="mt-1 text-sm text-[#526578]">Track invoices, marketplace payouts, returns and RTOs across channels.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage ? <>
            <button type="button" className={secondaryButtonClass} onClick={() => { setBulkOrderMode(true); setOrderModalOpen(true); }}><Clipboard className="size-4" /> Paste order IDs</button>
            <button type="button" className={primaryButtonClass} onClick={() => { setBulkOrderMode(false); setOrderModalOpen(true); }}><Plus className="size-4" /> Add sale or order</button>
            <button type="button" className={secondaryButtonClass} onClick={() => { setInvoiceOrderId(null); setModalOpen(true); }}>Record existing invoice</button>
          </> : null}
          <button type="button" className={secondaryButtonClass} onClick={downloadCsv}><Download className="size-4" /> Export {salesTab === "orders" ? "orders" : "documents"}</button>
        </div>
      </div>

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

      <div className="sales-period-controls flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-[#526578]">Order month
          <input type="month" value={registerMonth} onChange={e => { setRegisterMonth(e.target.value); setOrderPage(0); }} className="rounded-lg border border-[#dce3e9] bg-white px-3 py-2" />
        </label>
        {registerMonth ? <button type="button" className="text-sm font-semibold text-[#087c76] underline" onClick={() => { setRegisterMonth(""); setOrderPage(0); }}>All dates</button> : <span className="text-xs text-[#526578]">All order dates</span>}
      </div>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total orders", String(periodOrders.length), "Orders in selected period"],
          ["Gross order value", formatINR(periodSummary.value), "Before payouts and returns"],
          ["Payouts received", formatINR(periodSummary.received), periodSummary.missingPayout ? "Some paid orders lack amounts" : "Recorded order payouts"],
          ["Returns & RTO", `${returnCount} orders`, "Orders with return events"],
        ].map(([label, value, detail], i) => <div key={label} className="sales-focus-card rounded-xl border border-[#dce3e9] bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-[#526578]">{label}</p>
          <p className={cn("mt-2 font-display text-2xl font-extrabold", i === 2 ? "text-[#147342]" : i === 3 ? "text-[#a34c21]" : "text-[#192b39]")}>{value}</p>
          <p className="mt-1 text-xs text-[#526578]">{detail}</p>
        </div>)}
      </section>

      <section className="sales-summary grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Issued-document net sales" value={formatINR(netTotal)} detail={`${invoices.length} invoices less ${creditNotes.length} credit notes · all dates`} icon={ReceiptIndianRupee} tone="primary" />
        <StatCard label="Net GST" value={formatINR(netTax)} detail={`Taxable value ${formatINR(round2(invoiceTotals.taxable - creditTotals.taxable))}`} icon={FileText} tone="neutral" />
        <StatCard label="Credit notes" value={formatINR(creditTotals.total)} detail="All recorded credit notes" icon={FileMinus2} tone="warning" />
        <StatCard label="Awaiting payment / payout" value={formatINR(pendingSettlement)} detail="Invoice face value without recorded payment" icon={RotateCcw} tone="warning" />
        <StatCard label="Payment / payout recorded" value={formatINR(settledSettlement)} detail="Invoice face value · actual payout may differ" icon={ReceiptIndianRupee} tone="success" />
      </section>


      <nav aria-label="Sales sections" className="sales-tabs">
        {([
          ["orders", "Orders", state.orders.length],
          ["documents", "All documents", documents.length],
          ["invoices", "Invoices", invoices.length],
          ["credit_notes", "Credit notes", creditNotes.length],
          ["reports", "Reports", null],
        ] as const).map(([tab, label, count]) => <button key={tab} type="button"
          aria-pressed={salesTab === tab} onClick={() => {
            setSalesTab(tab);
            if (tab === "documents") setFilter("all");
            if (tab === "invoices") setFilter("invoice");
            if (tab === "credit_notes") setFilter("credit_note");
          }}>{label}{count !== null ? <span>{count}</span> : null}</button>)}
      </nav>

      <div hidden={salesTab !== "orders"} className="sales-section space-y-4">
      <Card className="w-full min-w-0 overflow-hidden">
        <div className="grid gap-3 border-b border-[#dce3e9] bg-white p-4 lg:grid-cols-[minmax(220px,1fr)_180px_180px] lg:items-end">
          <label className="grid gap-1 text-xs font-semibold text-[#526578]">Search orders
            <span className="relative"><Search className="absolute left-3 top-3 size-4 text-[#526578]" />
              <input className={inputClass + " w-full pl-9"} value={orderSearch} onChange={e=>{setOrderSearch(e.target.value);setOrderPage(0)}} placeholder="Order ID, product or SKU" />
            </span>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#526578]">Status<select className={inputClass} value={orderStatusFilter} onChange={e=>{setOrderStatusFilter(e.target.value);setOrderPage(0)}}><option value="all">All statuses</option>{["ordered","shipped","delivered","paid","cancelled","return_customer","return_rto","return_received","resellable","not_resellable"].map(st=><option key={st} value={st}>{st.replaceAll("_"," ").replace(/^./, character => character.toUpperCase())}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-semibold text-[#526578]">Platform<select className={inputClass} value={platformFilter} onChange={e=>{setPlatformFilter(e.target.value);setOrderPage(0)}}>
            <option value="all">All platforms</option>{[...new Set(state.orders.map(order => order.platform))].sort().map(platform => <option key={platform} value={platform}>{platform}</option>)}
          </select></label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant px-4 py-2 text-xs text-on-surface-variant">
          <span>Showing {visibleOrders.length} of {periodOrders.length} orders</span>
          {orderSearch || orderStatusFilter !== "all" || platformFilter !== "all" || registerMonth ? <button type="button" className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-xs font-semibold text-on-surface-variant transition-colors hover:border-primary hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" onClick={()=>{setOrderSearch("");setOrderStatusFilter("all");setPlatformFilter("all");setRegisterMonth("");setOrderPage(0)}}><RotateCcw className="size-3.5" aria-hidden /> Clear filters</button> : null}
        </div>
        {canManage && selectedOrders.length > 0 ? <div className="flex flex-wrap items-center gap-2 border-b border-[#294c61] bg-[#143449] p-4 text-white">
          <span className="w-full text-sm font-semibold">{selectedRows.length} selected · {formatINR(selection.value)} order value</span>
          <span className="w-full text-xs text-[#c3d6e1]">Recorded payouts {formatINR(selection.received)} · Unpaid order value {formatINR(selection.unpaidValue)}
            {selection.missingPayout ? ` · ${selection.missingPayout} paid orders missing payout amounts` : ""}</span>
          {orderedSelection.length ? <>
            <button className={secondaryButtonClass} onClick={() => setStatusAction({ ids: orderedSelection, status: "shipped" })}>Mark shipped ({orderedSelection.length})</button>
            <button className={secondaryButtonClass} onClick={() => setStatusAction({ ids: orderedSelection, status: "cancelled" })}>Cancel orders ({orderedSelection.length})</button>
          </> : null}
          {shippedSelection.length ? <button className={secondaryButtonClass} onClick={() => setStatusAction({ ids: shippedSelection, status: "delivered" })}>Mark delivered ({shippedSelection.length})</button> : null}
          <span className="text-xs text-[#c3d6e1]">Actions apply to the eligible selected orders shown in each count. Record payments and returns individually.</span>
          <button type="button" className={secondaryButtonClass} onClick={() => setSelectedOrders([])}>Clear selection</button>
        </div> : null}
        {visibleOrders.length === 0 ? <div className="m-4 rounded-xl border border-dashed border-outline-variant bg-surface-container-low/40 px-5 py-8 text-center">
          <p className="font-semibold text-on-surface">{state.orders.length === 0 ? "No sales or orders yet" : "No orders match these filters"}</p>
          <p className="mt-1 text-sm text-on-surface-variant">{state.orders.length === 0
            ? "Add a sale or paste order IDs to track delivery, payment, returns and stock."
            : "Try another order reference or choose All statuses."}</p>
        </div> : <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead><tr>{["Select", "Order ID", "Product", "Value", "Status", "Payout", "Actions"].map(heading =>
              <th key={heading}>{heading === "Select" && canManage ? <input type="checkbox" aria-label="Select all filtered orders" title="Select all filtered orders"
                checked={allVisibleSelected} onChange={() => setSelectedOrders(current => toggleVisibleOrders(current, visibleOrders.map(order => order.id)))} /> : heading === "Select" ? "Select" : heading}</th>)}</tr></thead>
            <tbody>{pageOrders.map(order => {
              const product = state.products.find(p => p.id === order.productId);
              const detail = orderRegisterDetails(state, order);
              const delivered = order.deliveredDate || (order.shippedDate && isValidIsoDate(order.shippedDate)
                ? assumedDeliveryDate(order.shippedDate, safeDays(state.workspace.settings?.assumed_delivery_days, 5)) : undefined);
              const due = delivered && isValidIsoDate(delivered)
                ? expectedPayoutDate(delivered, safeDays(state.workspace.settings?.payment_days_after_delivery, 7)) : undefined;
              const next = nextSaleAction(order.status);
              const statusTone = ["paid", "delivered", "resellable"].includes(order.status) ? "sales-status-success"
                : order.status === "return_rto" || order.status === "cancelled" || order.status === "not_resellable" ? "sales-status-error"
                : order.status === "return_customer" || order.status === "return_received" ? "sales-status-warning" : "sales-status-info";
              return <Fragment key={order.id}><tr className={cn("border-t border-[#dce3e9]", selectedOrders.includes(order.id) && "bg-[#edf5f7]")}>
                <td>{canManage ? <input type="checkbox" aria-label={`Select order ${order.orderReference}`} checked={selectedOrders.includes(order.id)}
                  onChange={event => setSelectedOrders(current => event.target.checked ? [...new Set([...current, order.id])] : current.filter(id => id !== order.id))} /> : "—"}</td>
                <td><button type="button" className="sales-order-id block w-full max-w-full appearance-none border-0 bg-transparent p-0 text-left font-mono font-semibold text-[#b9f06a] hover:underline" aria-expanded={expandedOrder === order.id}
                  onClick={() => setExpandedOrder(current => current === order.id ? null : order.id)}>{order.orderReference}</button>
                  <span className="sales-cell-detail">{formatDate(order.orderDate)}</span></td>
                <td><span className="font-semibold">{product?.name ?? "Product unavailable"}</span>
                  <span className="sales-cell-detail">{order.platform} · Qty {order.quantity}{product?.sku ? ` · ${product.sku}` : ""}</span></td>
                <td className="whitespace-nowrap"><strong>{formatINR(detail.value)}</strong>
                  <span className="sales-cell-detail">{order.returnFee != null ? `Return fee ${formatINR(order.returnFee)}` :
                    detail.tax !== null ? `${detail.invoice ? "GST" : "Est. GST"} ${formatINR(detail.tax)}${can(state.role, "view:ca") && detail.margin !== null ? ` · Est. margin ${formatINR(detail.margin)}` : ""}` : "GST not recorded"}</span></td>
                <td><span className={cn("sales-status", statusTone)}>{order.status.replaceAll("_", " ")}</span>
                  <span className="sales-cell-detail">{detail.documents.some(d => d.type === "credit_note") ? "Credit note issued" : detail.invoice ? "Invoiced" : "No issued invoice"}</span></td>
                <td className="whitespace-nowrap">{detail.received !== null ? <>
                  <strong className="text-[#147342]">{formatINR(detail.received)} received</strong>
                  <span className="sales-cell-detail">{formatDate(order.paidDate!)}</span>
                </> : order.paidDate ? <><span>Paid · amount missing</span><span className="sales-cell-detail">{formatDate(order.paidDate)}</span></> : detail.returned ? <><span>{order.returnFee != null ? `Fee ${formatINR(order.returnFee)}` : "No payout recorded"}</span>
                  <span className="sales-cell-detail">Return / cancelled</span></> : <>
                  <span>{due ? "Awaiting payout" : "Not recorded"}</span><span className="sales-cell-detail">{due ? `Expected ${formatDate(due)}` : "No payout date"}</span>
                </>}</td>
                <td><button type="button" className={`${secondaryButtonClass} sales-order-action !bg-[#b9f06a] !text-black`} aria-expanded={expandedOrder === order.id}
                  onClick={() => setExpandedOrder(current => current === order.id ? null : order.id)}>{expandedOrder === order.id ? "Close" : "Details"}</button></td>
              </tr>{expandedOrder === order.id ? <tr><td colSpan={7} className="p-0">
                <OrderRegisterDetail state={state} order={order} />
                {canManage ? <div className="sales-order-actions flex flex-wrap items-center justify-start gap-2 p-4">
                  {next ? <button type="button" className={secondaryButtonClass} onClick={() => setStatusAction({ ids: [order.id], status: next.status })}>{next.label}</button> : null}
                  {order.status !== "cancelled" && product?.status === "active" && !detail.invoice ?
                    <button type="button" className={secondaryButtonClass} onClick={() => { setInvoiceOrderId(order.id); setModalOpen(true); }}>Record invoice</button> : null}
                  <OrderActionsMenu order={order} onStatus={status => setStatusAction({ ids: [order.id], status })}
                    onRefund={canRecordUnbilledOrderRefund(order, state.saleDocuments) ? () => setRefundOrderId(order.id) : undefined}
                    onUndo={() => { const undone = undoLifecycleOrder(order.id); if (undone) setNotice(`Last update undone for order ${order.orderReference}.`); return undone; }} />
                </div> : null}
              </td></tr> : null}</Fragment>;
            })}</tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#dce3e9] bg-[#f2f5f8] px-4 py-3 text-sm text-[#526578]">
            <span>Showing {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, visibleOrders.length)} of {visibleOrders.length} orders</span>
            <div className="sales-order-pagination flex gap-2">
              <button type="button" className={secondaryButtonClass} disabled={currentPage === 0} onClick={() => setOrderPage(currentPage - 1)}>Previous</button>
              <button type="button" className={secondaryButtonClass} disabled={currentPage >= lastPage} onClick={() => setOrderPage(currentPage + 1)}>Next</button>
            </div>
          </div>
        </div>}
      </Card>


      {can(state.role, "manage:sales") && ordersAwaitingInvoice(state).length > 0 ? (
        <Card>
          <CardHeader title="Orders awaiting invoice records" description="These shipped, delivered or paid orders have no linked issued invoice. Enter the details from the actual invoice to include it in GST reports." />
          <div className="divide-y divide-outline-variant">
            {ordersAwaitingInvoice(state).map(order => (
              <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <span>{order.orderReference} · {order.platform} · {order.status}</span>
                <button type="button" className={secondaryButtonClass} onClick={() => { setInvoiceOrderId(order.id); setModalOpen(true); }}>Record invoice</button>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      </div>
      <div hidden={!["documents", "invoices", "credit_notes"].includes(salesTab)} className="sales-section space-y-4">
      <Card className="w-full min-w-0 overflow-hidden">
        <CardHeader
          title="Sales documents"
          description="Every row is a document. A credit note is not a negative invoice hidden inside October."
          action={
            <div className="sales-document-filters flex max-w-full flex-wrap gap-1 overflow-x-auto scrollbar-none rounded-lg border border-outline-variant bg-surface-container-low p-1">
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
                  aria-pressed={filter === value}
                  onClick={() => {
                      setFilter(value);
                      setSalesTab(value === "invoice" ? "invoices" : value === "credit_note" ? "credit_notes" : "documents");
                    }}
                  className={cn(
                    "rounded-md px-3 py-2 text-[12px] font-bold transition-colors",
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

      </div>
      <div hidden={salesTab !== "reports"} className="sales-section space-y-4">
      {salesTab === "reports" && state.role === "owner" && !state.workspace.isDemo ? <MeeshoSalesSummary /> : null}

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
            <button className={secondaryButtonClass} onClick={() => { const m = todayLocalDate().slice(0, 7); setFromMonth(m); setToMonth(m); }}>This month</button>
          </div>
          {fromMonth > toMonth ? <p role="alert" className="mt-4 text-sm text-error">Choose a start month that is on or before the end month.</p> : null}
          <div className="mt-5 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(([label, value, detail]) => <div key={label} className="sales-report-metric rounded border p-3"><small className="block min-h-8 text-xs leading-4 text-on-surface-variant">{label}<span className="block text-[10px]">{detail}</span></small><div className="mt-2 break-words text-base font-semibold tabular-nums">{value}</div></div>)}</div>
          {report.rto > 0 ? <p className="mt-3 text-xs leading-5 text-on-surface-variant">RTO product value remains in gross Orders placed for tracking. The RTO card shows the order count and recorded shipping fees.</p> : null}
          <div className="mt-4 flex flex-col gap-3 border-t border-outline-variant pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 flex-1 text-xs leading-5">Breakdown: paid {report.paid} · awaiting payout {report.awaitingPayout} · overdue {report.overdue} · returned {report.customerReturns} · RTO {report.rto} · in progress {report.inProgress}. Report dates use order date ({REPORT_DATE_BASIS}); cash received uses paid date.</p>
            <button className={primaryButtonClass} onClick={() => {
              const dueOrders = getDueMarketplaceOrders(state, today);
              if (!dueOrders.length) { setNotice("No due marketplace orders for payout check."); return; }
              setPayoutCheckOpen(true);
            }}>Check marketplace payouts</button>
          </div>
          {report.missingCostCount > 0 ? <p className="mt-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">
            Profit estimate is incomplete for {report.missingCostCount} orders with no recorded positive product cost. Review <Link href="/purchases" className="font-semibold underline">purchases</Link> and product costs.
          </p> : null}
          {report.overdue > 0 ? <div className="mt-4 space-y-2 border-t border-outline-variant pt-4">
            <h3 className="font-semibold">Overdue marketplace payouts</h3>
            {getDueMarketplaceOrders(state, today).filter(order => {
              const delivered = order.deliveredDate ?? (order.shippedDate ? assumedDeliveryDate(order.shippedDate, safeDays(state.workspace.settings?.assumed_delivery_days, 5)) : undefined);
              return delivered && expectedPayoutDate(delivered, safeDays(state.workspace.settings?.payment_days_after_delivery, 7)) < today &&
                order.orderDate.slice(0, 7) >= fromMonth && order.orderDate.slice(0, 7) <= toMonth;
            }).map(order => <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{order.orderReference} · {order.platform} · {formatINR(round2(order.grossUnitPrice * order.quantity - order.discount))}</span>
              <button className={secondaryButtonClass} onClick={() => setPayoutCheckOpen(true)}>Review payout</button>
            </div>)}
          </div> : null}
        </Card>;
      })()}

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

      </div>

      {orderModalOpen ? <SaleWorkflowModal
        onClose={() => setOrderModalOpen(false)}
        products={state.products.filter((product) => product.status === "active")}
        initialDate={today || todayLocalDate()}
        initialBulk={bulkOrderMode}
        initialPlatform={initialPlatform}
        stockForProduct={(id) => getStockForProduct(state, id)}
        onSave={(inputs) => {
          const error = recordSaleOrders(inputs);
          if (error) return error;
          setOrderModalOpen(false);
          setNotice("Sale / order saved. Stock, cash and reports update from the recorded details.");
          return null;
        }}
      /> : null}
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
            setSelectedOrders(current => current.filter(id => !statusAction.ids.includes(id)));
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
      {payoutCheckOpen ? (() => {
        const dueOrders = getDueMarketplaceOrders(state, today);
        if (!dueOrders.length) return null;
        return <PayoutCheckModal
          orders={dueOrders}
          initialDate={today || todayLocalDate()}
          onClose={() => setPayoutCheckOpen(false)}
          onSave={(date, platform, allocations) => {
            const selected = dueOrders.filter(order => allocations.some(a => a.id === order.id));
            const expected = round2(selected.reduce((sum, order) => sum + order.grossUnitPrice * order.quantity - order.discount, 0));
            const actual = round2(allocations.reduce((sum, a) => sum + a.amount, 0));
            const saved = savePayoutCheck({
              platform, periodStart: date, periodEnd: date, expectedTotal: expected,
              actualTotal: actual, difference: round2(actual - expected), orderIds: allocations.map(a => a.id),
            }, date, allocations);
            if (saved) {
              setPayoutCheckOpen(false);
              setNotice(`Payout recorded. Difference ${formatINR(round2(actual - expected))} is included in cash reconciliation.`);
            }
            return saved;
          }}
        />;
      })() : null}

      {modalOpen ? <SaleModal
        onClose={() => setModalOpen(false)}
        isDemo={state.workspace.isDemo}
        businessStateCode={state.workspace.stateCode}
        initialOrder={state.orders.find((order) => order.id === invoiceOrderId)}
        initialDate={today || todayLocalDate()}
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
            className="sales-document-toggle flex size-6 items-center justify-center rounded-md text-on-surface-variant"
            aria-expanded={open}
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

function SaleWorkflowModal({ onClose, onSave, products, initialDate, initialBulk, initialPlatform, stockForProduct }: {
  onClose: () => void;
  onSave: (inputs: SaleOrderInput[]) => string | null;
  products: Product[];
  initialDate: string;
  initialBulk: boolean;
  initialPlatform: Platform;
  stockForProduct: (id: string) => number;
}) {
  const [bulk, setBulk] = useState(initialBulk);
  const [reference, setReference] = useState("");
  const [platform, setPlatform] = useState<Platform>(initialPlatform);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [discount, setDiscount] = useState("0");
  const [orderDate, setOrderDate] = useState(initialDate);
  const [stage, setStage] = useState<SaleStage>("ordered");
  const [stageDate, setStageDate] = useState(initialDate);
  const [received, setReceived] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [withInvoice, setWithInvoice] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(initialDate);
  const [hsn, setHsn] = useState("");
  const [gst, setGst] = useState("");
  const [error, setError] = useState("");
  const product = products.find((item) => item.id === productId);
  const orderCount = bulk ? reference.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean).length : 1;
  const total = round2(Math.max(0, (Number(price) || 0) * (bulk ? 1 : Number(quantity) || 0) - (Number(discount) || 0)));
  useEffect(() => {
    if (stage === "paid" && !bulk) setReceived(String(total));
  }, [bulk, stage, total]);
  const stateName = INDIA_STATES.find(([code]) => code === stateCode)?.[1] ?? "";
  const previewRate = withInvoice && gst !== "" ? Number(gst) / 100 : product?.gstRate;
  const preview = previewRate != null && Number.isFinite(previewRate) && previewRate >= 0 && previewRate <= 1
    ? splitInclusive(total, 0, previewRate, "igst") : null;

  function selectProduct(id: string) {
    const next = products.find((item) => item.id === id);
    setProductId(id);
    setPrice(next ? String(next.sellingPrice) : "");
    setHsn(next?.hsn ?? "");
    setGst(next ? String(Number((next.gstRate * 100).toFixed(4))) : "");
  }

  return <Modal open onClose={onClose} title="Record sale / order"
    description="Enter the details once. Cresco updates the linked stock, payment and reporting views." wide panelClassName="sales-app-modal">
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      const references = bulk ? reference.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean) : [reference];
      if (new Set(references.map((item) => item.trim().toLowerCase())).size !== references.length) {
        setError("The pasted list contains duplicate order IDs.");
        return;
      }
      if (bulk && Number(quantity) !== references.length) {
        setError(`Total quantity must equal the number of order IDs (${references.length}). Each order ID gets 1 unit.`);
        return;
      }
      if (bulk && product && references.length > stockForProduct(product.id)) {
        setError(`These orders need ${references.length} units, but only ${stockForProduct(product.id)} are available.`);
        return;
      }
      const result = onSave(references.map((orderReference) => ({
        orderReference, platform, productId, quantity: bulk ? 1 : Number(quantity), grossUnitPrice: Number(price),
        discount: Number(discount), orderDate, customerState: stateName, placeOfSupplyCode: stateCode,
        stage, stageDate, ...(stage === "paid" ? { receivedAmount: received === "" ? undefined : Number(received) } : {}),
        ...(withInvoice && !bulk ? { invoice: { number: invoiceNumber, date: invoiceDate, hsn, taxRate: Number(gst) / 100 } } : {}),
      })));
      if (result) setError(result);
    }}>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={bulk} onChange={(event) => { setBulk(event.target.checked); setWithInvoice(false); setReference(""); setError(""); if (event.target.checked && stage === "paid") setStage("ordered"); }} />
        Enter multiple orders with the same product and details
      </label>
      {!products.length ? <p className="rounded-lg bg-surface-container-low p-3 text-sm">Add an active product in <Link href="/products" onClick={onClose} className="font-semibold text-primary underline">Products &amp; Stock</Link> before recording a sale.</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Where did you sell?
          <select className={inputClass} value={platform} onChange={(event) => setPlatform(event.target.value as Platform)}>
            {(["Meesho", "Amazon", "Flipkart", "Website", "Offline"] as Platform[]).map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">{bulk ? "Order IDs" : isMarketplacePlatform(platform) ? "Order ID / reference" : "Reference (optional)"}
          {bulk ? <textarea className={inputClass} required rows={4} value={reference} onChange={(event) => setReference(event.target.value)}
            placeholder="One order ID per line" /> : <input className={inputClass} required={isMarketplacePlatform(platform)} maxLength={160} value={reference} onChange={(event) => setReference(event.target.value)}
            placeholder="Enter order ID or your own reference" />}
        </label>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">Product
          <select className={inputClass} required value={productId} onChange={(event) => selectProduct(event.target.value)}>
            <option value="">Choose a product</option>
            {products.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sku}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">{bulk ? "Total quantity (must match order IDs)" : "Quantity"}
          <input className={inputClass} type="number" min="1" step="1" required value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Price per item (₹, including GST)
          <input className={inputClass} type="number" min="0" step="0.01" required value={price} onChange={(event) => setPrice(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Order date
          <input className={inputClass} type="date" required max={initialDate} value={orderDate} onChange={(event) => {
            const nextOrderDate = event.target.value;
            setOrderDate(nextOrderDate);
            if (withInvoice) setInvoiceDate(nextOrderDate);
          }} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Current stage
          <select className={inputClass} value={stage} onChange={(event) => setStage(event.target.value as SaleStage)}>
            <option value="ordered">Ordered · not shipped</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            {!bulk ? <option value="paid">Payment received</option> : null}
          </select>
        </label>
        {stage !== "ordered" ? <label className="grid gap-1 text-sm font-semibold">Stage date
          <input className={inputClass} type="date" required min={orderDate} max={initialDate} value={stageDate}
            onChange={(event) => setStageDate(event.target.value)} />
        </label> : null}
        {stage === "paid" ? <label className="grid gap-1 text-sm font-semibold">Amount actually received (₹)
          <input className={inputClass} type="number" min="0" step="0.01" required value={received}
            onChange={(event) => setReceived(event.target.value)} placeholder="Enter actual payment" />
          <span className="text-xs font-normal text-on-surface-variant">Defaults to the order total; adjust it if the actual payment differs.</span>
        </label> : null}
      </div>
      <div className="rounded-lg bg-surface-container-low p-3">
        <div className="flex justify-between gap-3 text-sm"><span>{bulk ? `Total across ${orderCount} orders` : "Order total"}</span><strong>{formatINR(round2(total * orderCount))}</strong></div>
        {bulk ? <p className="mt-1 text-xs text-on-surface-variant">Enter one unit per order ID: {orderCount} IDs require quantity {orderCount}. Each order will be saved with quantity 1.</p> : null}
        {product ? <p className="mt-1 text-xs text-on-surface-variant">Product GST {formatPercent(product.gstRate)} · HSN {product.hsn}</p> : null}
        {product ? <p className="mt-1 text-xs text-on-surface-variant">Available stock {stockForProduct(product.id)} units</p> : null}
        {product && (bulk ? orderCount : Number(quantity)) > stockForProduct(product.id) ? <p className="mt-1 text-xs text-error">Requested quantity exceeds available stock. Check your purchase and stock records.</p> : null}
        {product && preview ? <p className="mt-1 text-xs text-on-surface-variant">Estimated taxable value {formatINR(preview.taxable)} · GST {formatINR(preview.tax)}. GST reports use issued invoices.</p> : null}
      </div>
      <details className="rounded-lg border border-outline-variant p-3">
        <summary className="cursor-pointer text-sm font-semibold">Discount and customer state</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Order discount (₹)
            <input className={inputClass} type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Place of supply
            <select className={inputClass} value={stateCode} onChange={(event) => setStateCode(event.target.value)}>
              <option value="">Choose if known</option>
              {INDIA_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
        </div>
      </details>
      {bulk ? <p className="text-xs text-on-surface-variant">Each pasted ID becomes a separate one-unit order. Total quantity must match the number of IDs. Product, price, discount, date and stage are shared. Record payments individually.</p> : null}
      {!bulk ? <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={withInvoice} onChange={(event) => {
          const checked = event.target.checked;
          setWithInvoice(checked);
          if (checked) setInvoiceDate(orderDate);
        }} />
        I have an issued invoice to record
      </label> : null}
      {withInvoice && !bulk ? <div className="grid gap-3 rounded-lg border border-outline-variant p-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Invoice number
          <input className={inputClass} required maxLength={160} value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Invoice date
          <input className={inputClass} type="date" required min={orderDate} max={initialDate} value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Invoice HSN
          <input className={inputClass} required maxLength={32} value={hsn} onChange={(event) => setHsn(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Invoice GST rate (%)
          <input className={inputClass} type="number" min="0" max="100" step="0.0001" required value={gst} onChange={(event) => setGst(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">Place of supply
          <select className={inputClass} required value={stateCode} onChange={(event) => setStateCode(event.target.value)}>
            <option value="">Choose the state on the invoice</option>
            {INDIA_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      </div> : null}
      {error ? <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p> : null}
      <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryButtonClass} disabled={!products.length}>{bulk ? "Save orders" : "Save sale / order"}</button>
      </div>
    </form>
  </Modal>;
}

function PayoutCheckModal({ orders, initialDate, onClose, onSave }: {
  orders: LifecycleOrder[];
  initialDate: string;
  onClose: () => void;
  onSave: (date: string, platform: Platform, allocations: { id: string; amount: number }[]) => boolean;
}) {
  const platforms = [...new Set(orders.map(order => order.platform))];
  const [platform, setPlatform] = useState<Platform>(platforms[0]);
  const [date, setDate] = useState(initialDate);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const visible = orders.filter(order => order.platform === platform);
  return <Modal open onClose={onClose} title="Record marketplace payout" description="Select only orders included in the bank payment and enter the actual amount for each.">
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      const allocations = visible.filter(order => order.id in selected).map(order => ({ id: order.id, amount: Number(selected[order.id]) }));
      if (!isValidIsoDate(date) || !allocations.length || allocations.some(a => !Number.isFinite(a.amount) || a.amount <= 0) ||
          visible.some(order => order.id in selected && order.orderDate > date)) {
        setError("Select orders and enter a positive received amount for each, with a valid payment date.");
        return;
      }
      if (!onSave(date, platform, allocations)) setError("The payout could not be saved. Refresh and check the orders.");
    }}>
      <label className="grid gap-1 text-sm font-semibold">Marketplace
        <select className={inputClass} value={platform} onChange={event => { setPlatform(event.target.value as Platform); setSelected({}); }}>
          {platforms.map(p => <option key={p}>{p}</option>)}
        </select>
      </label>
      <div className="max-h-72 space-y-2 overflow-auto">
        {visible.map(order => <div key={order.id} className="rounded-lg border border-outline-variant p-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={order.id in selected} onChange={event => {
              const checked = event.target.checked;
              setSelected(current => {
              const next = { ...current };
              if (checked) next[order.id] = "";
              else delete next[order.id];
              return next;
              });
            }} />
            {order.orderReference} · {formatINR(round2(order.grossUnitPrice * order.quantity - order.discount))}
          </label>
          {order.id in selected ? <label className="mt-2 grid gap-1 text-xs">Actual received (₹)
            <input className={inputClass} type="number" min="0.01" step="0.01" required value={selected[order.id]}
              onChange={event => { const value = event.target.value; setSelected(current => ({ ...current, [order.id]: value })); }} />
          </label> : null}
        </div>)}
      </div>
      <label className="grid gap-1 text-sm font-semibold">Date received
        <input className={inputClass} type="date" required max={initialDate} value={date} onChange={event => setDate(event.target.value)} />
      </label>
      <p className="text-xs text-on-surface-variant">Unchecked orders remain unpaid. Differences from order values are recorded for reconciliation.</p>
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryButtonClass}>Save payout</button>
      </div>
    </form>
  </Modal>;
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
  return <Modal open onClose={onClose} title="Record order refund" description={`Order ${order?.orderReference ?? ""} · enter the amount actually refunded.`} panelClassName="sales-app-modal">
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
  const defaultAmount = status === "paid"
    ? order ? String(round2(Math.max(0, order.grossUnitPrice * order.quantity - order.discount))) : ""
    : status === "return_customer" ? String(defaultReturnFee) : "0";
  const [date, setDate] = useState(initialDate);
  const [amount, setAmount] = useState(defaultAmount);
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
    setAmount(defaultAmount);
    setError("");
  }, [open, status, initialDate, defaultAmount]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Record ${labels[status].toLowerCase()}`}
      description={orderCount > 1 ? `Apply this date to ${orderCount} selected orders.` : `Update order ${order?.orderReference ?? ""} and record the event date.`}
      panelClassName="sales-app-modal"
    >
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        setError("");
        const saved = onSave(date, needsAmount ? Number(amount) : undefined);
        if (!saved) setError("This status could not be saved. Check that the order is at the correct stage and review the entered details.");
      }}>
        <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">{labels[status]} date
          <input className={inputClass} type="date" min={order?.events.reduce((latest, event) => event.eventDate > latest ? event.eventDate : latest, order.orderDate)} max={initialDate || undefined} value={date} onChange={(event) => setDate(event.target.value)} required />
        </label>
        {needsAmount ? <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">{status === "paid" ? "Amount received (₹)" : status === "return_rto" ? "RTO shipping fee (₹)" : "Return shipping fee (₹)"}
          <input className={inputClass} type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          <span className="text-[11px] font-normal">{status === "paid" ? "Prefilled from the order total. Adjust it if the amount actually received was different." : "Enter the return charge (use 0 if there was no charge). It is automatically recorded as a cash expense. If the marketplace already deducted it from a payout, change the expense to Settlement to avoid counting it twice."}</span>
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
    ordered: "shipped",
    shipped: "delivered",
    delivered: "paid",
    return_customer: "return_received",
    return_rto: "return_received",
  };
  const actions: { status: LifecycleOrderStatus; label: string }[] = [];
  if (order.status === "ordered") actions.push({ status: "cancelled", label: "Cancel order" });
  if (nextStatus[order.status]) {
    const status = nextStatus[order.status]!;
    actions.push({ status, label: status === "shipped" ? "Mark shipped" : status === "delivered" ? "Mark delivered" : status === "paid" ? "Record payment" : status.replaceAll("_", " ") });
  }
  if (order.status === "shipped" || order.status === "delivered") {
    actions.push({ status: "return_customer", label: "Customer return" });
    actions.push({ status: "return_rto", label: "RTO" });
  }
  if (order.status === "return_received") {
    actions.push({ status: "resellable", label: "Resellable" });
    actions.push({ status: "not_resellable", label: "Not resellable" });
  }
  if (actions.length === 0 && !onRefund && !canUndoLifecycleOrder(order)) return null;

  return <>
    <button type="button" className={`${secondaryButtonClass} sales-order-action !bg-[#b9f06a] !text-black`} onClick={() => setOpen(true)}>Actions</button>
    <Modal open={open} onClose={() => setOpen(false)} title={`Order ${order.orderReference}`} description={`${order.status.replaceAll("_", " ")} · ${order.platform}`} panelClassName="sales-actions-modal">
      <div className="grid gap-2">
        {actions.map((action) => <button key={action.status} type="button" className={secondaryButtonClass} onClick={() => { setOpen(false); onStatus(action.status); }}>{action.label}</button>)}
        {order.status === "paid" ? <p className="text-sm text-on-surface-variant">Returns and RTO are closed after payout is recorded. Record any later refund or credit note separately.</p> : null}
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
  initialOrder,
  initialDate,
}: {
  onClose: () => void;
  onSave: (input: NewSaleInput) => string | null;
  products: Product[];
  orders: LifecycleOrder[];
  documents: SaleDocument[];
  isDemo: boolean;
  businessStateCode: string;
  initialOrder?: LifecycleOrder;
  initialDate: string;
}) {
  const initialProduct = products.find((product) => product.id === initialOrder?.productId) ?? products[0];
  const [productId, setProductId] = useState(initialProduct?.id || "");
  const [qty, setQty] = useState(String(initialOrder?.quantity ?? 1));
  const [gross, setGross] = useState(String(initialOrder?.grossUnitPrice ?? initialProduct?.sellingPrice ?? 0));
  const [discount, setDiscount] = useState(String(initialOrder?.discount ?? 0));
  const [hsn, setHsn] = useState(initialProduct?.hsn || "");
  const [taxPercent, setTaxPercent] = useState(String(Number(((initialProduct?.gstRate || 0) * 100).toFixed(4))));
  const [platform, setPlatform] = useState<Platform>(initialOrder?.platform ?? "Meesho");
  const [customerState, setCustomerState] = useState(initialOrder?.customerState ?? "");
  const [buyerType, setBuyerType] = useState<import("@/lib/types").BuyerType>("unknown");
  const [buyerGstin, setBuyerGstin] = useState("");
  const [placeCode, setPlaceCode] = useState(() => {
    const savedCode = initialOrder?.placeOfSupplyCode?.trim().padStart(2, "0") ?? "";
    return INDIA_STATES.find(([code, name]) => code === savedCode || name.toLowerCase() === initialOrder?.customerState.trim().toLowerCase())?.[0] ?? "";
  });
  const [documentDate, setDocumentDate] = useState(initialDate);
  const [documentNumber, setDocumentNumber] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<"pending" | "paid">(initialOrder?.paidDate ? "paid" : "pending");
  const [orderId, setOrderId] = useState(initialOrder?.orderReference ?? "");
  const [linkedOrderId, setLinkedOrderId] = useState(initialOrder?.id ?? "");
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
    const savedCode = order.placeOfSupplyCode.trim().padStart(2, "0");
    const customerPlace = INDIA_STATES.find(([code, name]) => code === savedCode || name.toLowerCase() === order.customerState.trim().toLowerCase());
    setCustomerState(customerPlace?.[1] ?? order.customerState);
    setPlaceCode(customerPlace?.[0] ?? "");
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
      panelClassName="sales-app-modal"
    >
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const result = onSave({
          orderId, productId, qty: Number(qty), gross: Number(gross), discount: Number(discount),
          hsn, taxRate: Number(taxPercent) / 100, platform, customerState, buyerType, buyerGstin, placeOfSupplyCode: placeCode, taxType, documentDate, documentNumber, paymentStatus,
        });
        if (result) setError(result);
      }}>
        <div>
          <label className={labelClass} htmlFor="sale-link-order">Link existing order (optional)</label>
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
          <select id="sale-product" className={inputClass} disabled={Boolean(linkedOrderId)} value={productId} onChange={(event) => {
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
            <input id="sale-qty" type="number" min="1" step="1" required readOnly={Boolean(linkedOrderId)} className={inputClass} value={qty}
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
            <select id="sale-state" className={inputClass} required value={placeCode} onChange={(event) => {
              const code = event.target.value;
              const selectedState = INDIA_STATES.find(([stateCode]) => stateCode === code);
              setPlaceCode(code);
              setCustomerState(selectedState?.[1] ?? "");
            }}>
              <option value="">Choose customer state</option>
              {INDIA_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-code">Place-of-supply code</label>
            <input id="sale-code" className={inputClass} required value={placeCode} readOnly placeholder="Selected from state" />
            <p className="mt-1 text-xs text-on-surface-variant">Filled automatically from the selected state.</p>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={labelClass} htmlFor="sale-buyer-type">Buyer classification</label>
            <select id="sale-buyer-type" className={inputClass} value={buyerType} onChange={event => { setBuyerType(event.target.value as typeof buyerType); setBuyerGstin(""); }}>
              <option value="unknown">Not yet classified</option><option value="b2c">B2C</option><option value="b2b">B2B</option>
            </select>
          </div>
          {buyerType === "b2b" ? <div><label className={labelClass} htmlFor="sale-buyer-gstin">Buyer GSTIN</label>
            <input id="sale-buyer-gstin" className={inputClass} value={buyerGstin} required maxLength={15}
              onChange={event => setBuyerGstin(event.target.value.toUpperCase())} />
          </div> : null}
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
      panelClassName="sales-app-modal"
    >
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const result = onSave(documentNumber, documentDate, reason);
        if (result) setError(result);
      }}>
        <div className="sales-modal-summary rounded-lg bg-surface-container-low p-3 text-[12px] leading-5 text-on-surface-variant">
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
