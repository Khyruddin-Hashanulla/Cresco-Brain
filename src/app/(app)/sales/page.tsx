"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Download,
  FileMinus2,
  FileText,
  Plus,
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

type Filter = "all" | "invoice" | "credit_note";

export default function SalesPage() {
  const { state, recordSale, recordCreditNote, setStockReturnStatus } = useDemo();
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [creditNoteFor, setCreditNoteFor] = useState<SaleDocument | null>(null);
  const [notice, setNotice] = useState("");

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
    <div className="space-y-5">
      <PageHeader
        eyebrow="Document register"
        title="Sales, credit notes & GST"
        description="Meesho and offline documents. Prices are GST-inclusive; the ledger extracts taxable value and keeps credit notes linked to their original invoice."
        actions={
          <>
            <button type="button" className={secondaryButtonClass} onClick={downloadCsv}>
              <Download className="size-4" aria-hidden />
              Export CSV
            </button>
            {canManage ? (
              state.products.length > 0 ? (
                <button
                  type="button"
                  className={primaryButtonClass}
                  onClick={() => setModalOpen(true)}
                >
                  <Plus className="size-4" aria-hidden />
                  Record sale
                </button>
              ) : (
                <Link href="/products" className={primaryButtonClass}>
                  <Plus className="size-4" aria-hidden />
                  Add a product first
                </Link>
              )
            ) : null}
          </>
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

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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

      <Card>
        <CardHeader
          title="Sales documents"
          description="Every row is a document. A credit note is not a negative invoice hidden inside October."
          action={
            <div className="flex rounded-lg border border-outline-variant bg-surface-container-low p-0.5">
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
        <div className="overflow-x-auto">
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
    <div className="flex items-start justify-between gap-3 border-b border-outline-variant py-1.5 last:border-0">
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
