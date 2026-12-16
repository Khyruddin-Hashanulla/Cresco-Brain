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
  round2,
} from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";
import type { Platform, SaleDocument, StockReturnStatus, TaxType } from "@/lib/types";
import { cn } from "@/lib/cn";
import { MeeshoSalesSummary } from "@/components/meesho-sales-summary";

type Filter = "all" | "invoice" | "credit_note";
const REPORT_DATE_BASIS = "order_date" as const;

export default function SalesPage() {
  const { state, recordSale, recordCreditNote, setStockReturnStatus, createLifecycleOrder, createLifecycleOrders, transitionLifecycleOrder, transitionLifecycleOrders, undoLifecycleOrder, savePayoutCheck } = useDemo();
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [creditNoteFor, setCreditNoteFor] = useState<SaleDocument | null>(null);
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
    const month=now.toISOString().slice(0,7);
    setToday(now.toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));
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
  const filtered = documents.filter((document) =>
    filter === "all" ? true : document.type === filter,
  );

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
    .filter((document) => document.settlementStatus !== "settled")
    .reduce((total, document) => total + documentTotals(document).total, 0);
  const settledSettlement = invoices
    .filter((document) => document.settlementStatus === "settled")
    .reduce((total, document) => total + documentTotals(document).total, 0);

  const canManage = can(state.role, "manage:sales");
  const visibleOrders=state.orders.filter(o=>(orderStatusFilter==="all"||o.status===orderStatusFilter)&&(!orderSearch||o.orderReference.toLowerCase().includes(orderSearch.trim().toLowerCase())));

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

      {(()=>{const start=`${fromMonth}-01`,end=`${toMonth}-31`;const inRange=state.orders.filter(o=>o.orderDate>=start&&o.orderDate<=end);const now=today;const days=Number(state.workspace.settings?.assumed_delivery_days??5),payDays=Number(state.workspace.settings?.payment_days_after_delivery??7);const effective=(o:typeof inRange[number])=>o.deliveredDate||(o.shippedDate?new Date(new Date(o.shippedDate+"T12:00:00").getTime()+days*86400000).toISOString().slice(0,10):undefined);const due=(o:typeof inRange[number])=>{const d=effective(o);return d?new Date(new Date(d+"T12:00:00").getTime()+payDays*86400000).toISOString().slice(0,10):undefined};const dateRange=inRange;const placed=dateRange.length;const gross=dateRange.reduce((a,o)=>a+o.grossUnitPrice*o.quantity-o.discount,0);const activeDue=dateRange.filter(o=>!o.paidDate&&!o.status.startsWith("return_")&&due(o));const overdue=activeDue.filter(o=>(due(o)||"")<now);const returned=dateRange.filter(o=>o.status==="return_customer");const rto=dateRange.filter(o=>o.status==="return_rto");const inProgress=dateRange.filter(o=>["ordered","shipped"].includes(o.status));const paid=state.orders.filter(o=>o.paidDate&&o.paidDate>=start&&o.paidDate<=end);const cash=paid.reduce((a,o)=>a+(o.receivedAmount??0),0)+state.payoutChecks.filter(c=>c.periodEnd>=start&&c.periodEnd<=end).reduce((a,c)=>a+c.difference,0);const profit=dateRange.reduce((a,o)=>{const product=state.products.find(p=>p.id===o.productId);if(!product)return a;const cost=product.purchasePrice*o.quantity;if(o.status==="return_customer")return a-(o.returnFee??0)-(o.returnResellable===false?cost:0);if(o.status==="return_rto")return a-(o.returnResellable===false?cost:0);if(["ordered","shipped"].includes(o.status))return a;const taxable=(o.grossUnitPrice*o.quantity-o.discount)/(1+product.gstRate);return a+taxable-cost-o.platformAdjustment-((o.grossUnitPrice*o.quantity-o.discount)*Number(state.workspace.settings?.platform_deduction_percent??0)/100)-Number(state.workspace.settings?.platform_deduction_flat??0)},0);return <Card className="w-full min-w-0 overflow-hidden p-4 sm:p-5"><div className="flex flex-wrap items-end gap-3"><strong className="mr-auto text-base">Order month report</strong><label className="grid gap-1 text-xs font-medium text-on-surface-variant">From month <input className={inputClass} type="month" value={fromMonth} onChange={e=>setFromMonth(e.target.value)}/></label><label className="grid gap-1 text-xs font-medium text-on-surface-variant">To month <input className={inputClass} type="month" value={toMonth} onChange={e=>setToMonth(e.target.value)}/></label><button className={secondaryButtonClass} onClick={()=>{const m=new Date().toISOString().slice(0,7);setFromMonth(m);setToMonth(m)}}>This month</button></div><div className="mt-5 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{[["Orders placed",`${placed} · ${formatINR(gross)}`,"By order date"],["Delivered",`${dateRange.filter(o=>o.deliveredDate||o.shippedDate).length} (${dateRange.filter(o=>!o.deliveredDate&&o.shippedDate).length} assumed)`,"Confirmed + assumed"],["Cash received",formatINR(cash),"By paid date"],["Due",String(activeDue.length-overdue.length),"As of today"],["Overdue",String(overdue.length),"As of today"],["Customer returns",`${returned.length} · ${formatINR(returned.reduce((a,o)=>a+(o.returnFee??157),0))}`,"By order date"],["RTO",String(rto.length),"By order date"],["In progress",String(inProgress.length),"By order date"],["Estimated net profit",formatINR(profit),"Estimated until payments are received"]].map(([l,v,d])=><div key={l} className="rounded border p-3"><small className="block min-h-8 text-xs leading-4 text-on-surface-variant">{l}<span className="block text-[10px]">{d}</span></small><div className="mt-2 break-words text-base font-semibold tabular-nums">{v}</div></div>)}</div><div className="mt-4 flex flex-col gap-3 border-t border-outline-variant pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="min-w-0 flex-1 text-xs leading-5">Breakdown: paid {dateRange.filter(o=>o.status==="paid").length} · due {activeDue.length-overdue.length} · overdue {overdue.length} · returned {returned.length} · RTO {rto.length} · in progress {inProgress.length}. Profit date basis: order date ({REPORT_DATE_BASIS}).</p><button className={primaryButtonClass} onClick={()=>{const dueOrders=state.orders.filter(o=>o.platform==="Meesho"&&!o.paidDate&&!o.status.startsWith("return_")&&due(o)&&due(o)!>now);if(!dueOrders.length){setNotice("No due Meesho orders for payout check.");return}const expected=dueOrders.reduce((a,o)=>a+o.grossUnitPrice*o.quantity-o.discount,0);const actual=Number(window.prompt(`Expected ${formatINR(expected)}. Total actually received?`,String(expected))||0);const d=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});savePayoutCheck({platform:"Meesho",periodStart:state.payoutChecks[0]?.periodEnd??d,periodEnd:d,expectedTotal:expected,actualTotal:actual,difference:actual-expected,orderIds:dueOrders.map(o=>o.id)},d);setNotice(`Payout saved. Difference ${formatINR(actual-expected)} remains visible in cash reconciliation.`)}}>Payout check (Meesho due orders)</button></div></Card>})()}

      <Card className="w-full min-w-0 overflow-hidden">
        <CardHeader title="Marketplace orders" description="Track fulfillment separately from issued tax documents. RTO invoices are cancelled under a rule flagged for CA review." />
        <div className="flex flex-wrap items-center justify-end gap-2 border-b border-outline-variant px-5 py-3">
          {canManage && state.products.length ? <button className={primaryButtonClass} onClick={()=>{
          const orderReference=window.prompt("Marketplace Order ID"); if(!orderReference)return;
          const product=state.products.find(p=>p.status==="active"); if(!product)return;
          const qty=Number(window.prompt("Quantity", "1")||1); const price=Number(window.prompt("Gross selling price per unit", String(product.sellingPrice))||product.sellingPrice);
          const customerState=window.prompt("Customer state", state.workspace.state)||state.workspace.state;
          const placeOfSupplyCode=window.prompt("Customer state code",state.workspace.stateCode)||state.workspace.stateCode;
          const platform=window.prompt("Platform (Meesho, Amazon, Flipkart)","Meesho") as Platform||"Meesho";
          const today=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
          const ok=createLifecycleOrder({orderReference,platform,productId:product.id,quantity:qty,grossUnitPrice:price,discount:0,orderDate:today,customerState,placeOfSupplyCode});
          setNotice(ok?"Order recorded.":"Order could not be saved. Check required values or duplicate Order ID.");
        }}>Add order</button>:null}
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
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Search Order ID<input className={inputClass} value={orderSearch} onChange={e=>setOrderSearch(e.target.value)} placeholder="Enter an order reference" /></label>
          <label className="grid gap-1 text-xs font-semibold text-on-surface-variant">Filter by status<select className={inputClass} value={orderStatusFilter} onChange={e=>setOrderStatusFilter(e.target.value)}><option value="all">All statuses</option>{["ordered","shipped","delivered","paid","return_customer","return_rto","return_received","resellable","not_resellable"].map(st=><option key={st} value={st}>{st.replaceAll("_"," ")}</option>)}</select></label>
        </div>
        {selectedOrders.length>0?<div className="flex max-w-full flex-wrap gap-2 border-b border-outline-variant bg-surface-container-low/50 p-4"><span className="w-full text-sm font-semibold">{selectedOrders.length} selected</span>{["shipped","delivered","paid","return_customer","return_rto","return_received","resellable","not_resellable"].map(st=><button key={st} className={secondaryButtonClass} onClick={()=>{const d=window.prompt(`${st.replaceAll("_"," ")} date`,new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));if(d){const n=transitionLifecycleOrders(selectedOrders,st as never,d);setNotice(`${n} orders updated.`);setSelectedOrders([])}}}>{st.replaceAll("_"," ")}</button>)}</div>:null}{visibleOrders.length===0?<div className="m-4 rounded-xl border border-dashed border-outline-variant bg-surface-container-low/40 px-5 py-8 text-center"><p className="font-semibold text-on-surface">{state.orders.length===0?"No marketplace orders yet":"No orders match these filters"}</p><p className="mt-1 text-sm text-on-surface-variant">{state.orders.length===0?"Add an order or paste a list of Order IDs to start tracking delivery, payout, returns and stock.":"Try another Order ID or choose All statuses."}</p></div>:<div className="max-w-full overflow-x-auto scrollbar-none"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr><th className="p-2">Select</th><th className="p-2">Order ID</th><th className="p-2">Product</th><th className="p-2">Platform</th><th className="p-2">Status</th><th className="p-2">Expected payout</th><th className="p-2">Action</th></tr></thead><tbody>{visibleOrders.map(o=>{const shipped=o.shippedDate;const delivered=o.deliveredDate|| (shipped?new Date(new Date(shipped+"T12:00:00").getTime()+Number(state.workspace.settings?.assumed_delivery_days??5)*86400000).toISOString().slice(0,10):undefined);const due=delivered?new Date(new Date(delivered+"T12:00:00").getTime()+Number(state.workspace.settings?.payment_days_after_delivery??7)*86400000).toISOString().slice(0,10):"—";const next:Record<string,string>={ordered:"shipped",shipped:"delivered",delivered:"paid",return_customer:"return_received",return_rto:"return_received",return_received:"resellable"};return <tr key={o.id} className="border-t border-outline-variant"><td className="p-2"><input type="checkbox" checked={selectedOrders.includes(o.id)} onChange={e=>setSelectedOrders(e.target.checked?[...selectedOrders,o.id]:selectedOrders.filter(id=>id!==o.id))}/></td><td className="p-2 font-semibold">{o.orderReference}</td><td className="p-2">{state.products.find(p=>p.id===o.productId)?.name||"—"}</td><td className="p-2">{o.platform}</td><td className="p-2">{o.status.replaceAll("_"," ")}{o.status==="shipped"&&!o.deliveredDate?<> · assumed <button className="underline" onClick={()=>{const d=window.prompt("Confirmed delivery date",delivered);if(d)transitionLifecycleOrder(o.id,"delivered",d)}}>Confirm date</button></>:""}</td><td className="p-2">{due}</td><td className="p-2">{canManage?<details className="relative"><summary className="cursor-pointer list-none rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-semibold hover:bg-surface-container-low">Actions</summary><div className="absolute right-0 z-20 flex min-w-44 flex-col gap-1 rounded-lg border border-outline-variant bg-surface-container-lowest p-2 shadow-lg">{o.status==="return_received"?<><button className={secondaryButtonClass} onClick={()=>{const d=window.prompt("Return received date",new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));if(d)transitionLifecycleOrder(o.id,"resellable",d)}}>Resellable</button><button className={secondaryButtonClass} onClick={()=>{const d=window.prompt("Return received date",new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));if(d)transitionLifecycleOrder(o.id,"not_resellable",d)}}>Not resellable</button></>:null}{next[o.status]?<button className={secondaryButtonClass} onClick={()=>{const date=window.prompt("Event date (YYYY-MM-DD)",new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));if(date){const amt=next[o.status]==="paid"?Number(window.prompt("Amount received",String(o.grossUnitPrice*o.quantity-o.discount))||0):undefined;transitionLifecycleOrder(o.id,next[o.status] as never,date,amt)}}}>{next[o.status].replaceAll("_"," ")}</button>:null}{["shipped","delivered"].includes(o.status)?<><button className={secondaryButtonClass} onClick={()=>{const d=window.prompt("Customer return date (YYYY-MM-DD)",new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));if(d)transitionLifecycleOrder(o.id,"return_customer",d)}}>Customer return</button><button className={secondaryButtonClass} onClick={()=>{const d=window.prompt("RTO date (YYYY-MM-DD)",new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}));if(d)transitionLifecycleOrder(o.id,"return_rto",d)}}>RTO</button></>:null}<button className={secondaryButtonClass} onClick={()=>undoLifecycleOrder(o.id)}>Undo last change</button></div></details>:"—"}</td></tr>})}</tbody></table></div>}
      </Card>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Net invoiced"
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
          label="Awaiting settlement"
          value={formatINR(pendingSettlement)}
          detail="Not counted as cash until remitted"
          icon={RotateCcw}
          tone={pendingSettlement > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Settled"
          value={formatINR(settledSettlement)}
          detail="Cash already remitted"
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
                    onCreditNote={() => setCreditNoteFor(document)}
                    onSetReturnStatus={(status) => {
                      setStockReturnStatus(document.id, status);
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

      <SaleModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        isDemo={state.workspace.isDemo}
        businessState={state.workspace.state}
        businessStateCode={state.workspace.stateCode}
        onSave={(input) => {
          recordSale(input);
          setModalOpen(false);
          setNotice(
            state.workspace.isDemo
              ? "Demo invoice added. It is GST-inclusive and will appear in the document register."
              : "Invoice saved to Supabase and added to the document register.",
          );
        }}
        products={state.products.filter((product) => product.status === "active")}
      />

      <CreditNoteModal
        document={creditNoteFor}
        onClose={() => setCreditNoteFor(null)}
        onSave={(documentDate, reason) => {
          if (creditNoteFor) {
            recordCreditNote({
              originalDocumentId: creditNoteFor.id,
              documentDate,
              reason,
            });
          }
          setCreditNoteFor(null);
          setNotice(
            "Credit note issued. It is dated in its own period and does not change stock until the return is physically received.",
          );
        }}
      />
    </div>
  );
}

function DocumentRows({
  document,
  open,
  onToggle,
  totals,
  canManage,
  onCreditNote,
  onSetReturnStatus,
}: {
  document: SaleDocument;
  open: boolean;
  onToggle: () => void;
  totals: ReturnType<typeof documentTotals>;
  canManage: boolean;
  onCreditNote: () => void;
  onSetReturnStatus: (status: StockReturnStatus) => void;
}) {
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
                : document.settlementStatus === "settled"
                  ? "success"
                  : "neutral"
            }
          >
            {document.type === "credit_note" ? "Credit" : document.settlementStatus}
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
                <DetailLine label="Payment" value={document.paymentStatus} />
                <DetailLine label="Settlement" value={document.settlementStatus} />
                <DetailLine
                  label="Stock return"
                  value={document.stockReturnStatus.replaceAll("_", " ")}
                />
                {document.notes ? (
                  <p className="mt-2 border-t border-outline-variant pt-2 text-[11px] leading-4 text-on-surface-variant">
                    {document.notes}
                  </p>
                ) : null}
                {document.type === "invoice" && canManage ? (
                  <button
                    type="button"
                    className={`${secondaryButtonClass} mt-3 w-full`}
                    onClick={onCreditNote}
                  >
                    <FileMinus2 className="size-4" aria-hidden />
                    Issue credit note
                  </button>
                ) : null}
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
                      value={document.stockReturnStatus}
                      disabled={!canManage}
                      onChange={(event) =>
                        onSetReturnStatus(event.target.value as StockReturnStatus)
                      }
                    >
                      <option value="pending">Pending — not received</option>
                      <option value="received">Received — stock added</option>
                      <option value="not_returned">Not returned</option>
                    </select>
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

function SaleModal({
  open,
  onClose,
  onSave,
  products,
  isDemo,
  businessState,
  businessStateCode,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (input: {
    orderId: string;
    productId: string;
    qty: number;
    gross: number;
    discount: number;
    platform: Platform;
    customerState: string;
    placeOfSupplyCode: string;
    taxType: TaxType;
    documentDate: string;
    paymentStatus: "pending" | "paid";
  }) => void;
  products: { id: string; name: string; sku: string; hsn: string; gstRate: number; sellingPrice: number }[];
  isDemo: boolean;
  businessState: string;
  businessStateCode: string;
}) {
  const [productId, setProductId] = useState(products[0]?.id || "");
  const [qty, setQty] = useState("1");
  const [gross, setGross] = useState(String(products[0]?.sellingPrice || 0));
  const [discount, setDiscount] = useState("0");
  const [platform, setPlatform] = useState<Platform>("Meesho");
  const [customerState, setCustomerState] = useState(isDemo ? "Tamil Nadu" : businessState);
  const [placeCode, setPlaceCode] = useState(isDemo ? "33" : businessStateCode);
  const [documentDate, setDocumentDate] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<"pending" | "paid">("pending");
  const [orderId, setOrderId] = useState("");

  const selected = products.find((product) => product.id === productId);
  const taxType: TaxType = placeCode.trim().padStart(2, "0") === businessStateCode.trim().padStart(2, "0")
    ? "cgst_sgst"
    : "igst";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isDemo ? "Record a demo sale" : "Record a sale"}
      description={isDemo ? "GST-inclusive selling price. The ledger extracts taxable value and tax. Demo only; no real invoice is issued." : "Record a GST-inclusive sale in your Supabase workspace. Confirm tax details before filing."}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSave({
            orderId: orderId.trim(),
            productId,
            qty: Math.max(1, Number(qty) || 1),
            gross: Math.max(0, Number(gross) || 0),
            discount: Math.max(0, Number(discount) || 0),
            platform,
            customerState,
            placeOfSupplyCode: placeCode,
            taxType,
            documentDate,
            paymentStatus,
          });
        }}
      >
        <div>
          <label className={labelClass} htmlFor="sale-order-id">Order ID / reference</label>
          <input id="sale-order-id" className={inputClass} value={orderId} required maxLength={160} onChange={event=>setOrderId(event.target.value)} placeholder="Marketplace or offline order reference" />
          <p className="mt-1 text-[11px] text-on-surface-variant">Required to match this sale with marketplace reports.</p>
        </div>
        <div>
          <label className={labelClass} htmlFor="sale-product">
            Product
          </label>
          <select
            id="sale-product"
            className={inputClass}
            value={productId}
            onChange={(event) => {
              const next = products.find((product) => product.id === event.target.value);
              setProductId(event.target.value);
              if (next) setGross(String(next.sellingPrice));
            }}
          >
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.sku} · {product.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="sale-qty">
              Quantity
            </label>
            <input
              id="sale-qty"
              type="number"
              min="1"
              className={inputClass}
              value={qty}
              onChange={(event) => setQty(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-gross">
              Gross per unit (₹)
            </label>
            <input
              id="sale-gross"
              type="number"
              min="0"
              step="0.01"
              className={inputClass}
              value={gross}
              onChange={(event) => setGross(event.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="sale-discount">
              Discount (₹)
            </label>
            <input
              id="sale-discount"
              type="number"
              min="0"
              step="0.01"
              className={inputClass}
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-date">
              Document date
            </label>
            <input
              id="sale-date"
              type="date"
              className={inputClass}
              value={documentDate}
              required
              onChange={(event) => setDocumentDate(event.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="sale-platform">
              Platform
            </label>
            <select
              id="sale-platform"
              className={inputClass}
              value={platform}
              onChange={(event) => setPlatform(event.target.value as Platform)}
            >
              {["Meesho", "Offline", "Website", "Amazon", "Flipkart"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-payment">
              Payment
            </label>
            <select
              id="sale-payment"
              className={inputClass}
              value={paymentStatus}
              onChange={(event) => setPaymentStatus(event.target.value as "pending" | "paid")}
            >
              <option value="pending">Pending</option>
              <option value="paid">Paid / settled</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="sale-state">
              Customer state
            </label>
            <input
              id="sale-state"
              className={inputClass}
              value={customerState}
              onChange={(event) => setCustomerState(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-code">
              State code
            </label>
            <input
              id="sale-code"
              className={inputClass}
              value={placeCode}
              onChange={(event) => setPlaceCode(event.target.value)}
            />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="sale-tax">
            Tax treatment
          </label>
          <div id="sale-tax" className={`${inputClass} flex items-center`} aria-live="polite">
            {taxType === "igst" ? "Inter-state · IGST" : "Intra-state · CGST + SGST"}
          </div>
          <p className="mt-1 text-[11px] text-on-surface-variant">
            Determined from place of supply code and your registered state code.
          </p>
        </div>
        <div className="rounded-lg bg-surface-container-low p-3 text-[12px] leading-5 text-on-surface-variant">
          {selected ? (
            <>
              Selected product <span className="font-mono text-on-surface">{selected.sku}</span>{" "}
              · HSN {selected.hsn} · {(selected.gstRate * 100).toFixed(0)}% GST from
              product master. {isDemo ? "Demo only." : "This invoice will be saved to Supabase."}
            </>
          ) : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={!products.length} className={primaryButtonClass}>
            {isDemo ? "Add demo invoice" : "Save invoice"}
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
  document: SaleDocument | null;
  onClose: () => void;
  onSave: (documentDate: string, reason: string) => void;
}) {
  const [documentDate, setDocumentDate] = useState("");
  const [reason, setReason] = useState("");

  return (
    <Modal
      open={document !== null}
      onClose={onClose}
      title="Issue a credit note"
      description="A credit note corrects the original invoice. It is dated in its own GST period and does not restock items until the physical return is received."
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!document) return;
          onSave(documentDate, reason);
          setReason("");
        }}
      >
        <div className="rounded-lg bg-surface-container-low p-3 text-[12px] leading-5 text-on-surface-variant">
          {document ? (
            <>
              Correcting <span className="font-mono text-on-surface">{document.documentNumber}</span>{" "}
              · {document.platform} · {formatINR(documentTotals(document).total)}
            </>
          ) : null}
        </div>
        <div>
          <label className={labelClass} htmlFor="cn-date">
            Credit note date
          </label>
          <input
            id="cn-date"
            type="date"
            className={inputClass}
            value={documentDate}
            required
            onChange={(event) => setDocumentDate(event.target.value)}
          />
          <p className="mt-1 text-[10px] leading-4 text-on-surface-variant">
            The credit note belongs to the period of this date, not the invoice date.
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="cn-reason">
            Reason (optional)
          </label>
          <input
            id="cn-reason"
            className={inputClass}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Customer return, damaged item"
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButtonClass} disabled={!document}>
            Issue credit note
          </button>
        </div>
      </form>
    </Modal>
  );
}
