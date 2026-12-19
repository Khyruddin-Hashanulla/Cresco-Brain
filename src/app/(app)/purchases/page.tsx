"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Boxes,
  Package,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import { Modal } from "@/components/modal";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import {
  formatDate,
  formatINR,
  formatMonth,
  getProduct,
  getSupplier,
  purchaseGst,
  purchaseTaxable,
  purchaseOutstanding,
  purchasePaid,
  purchaseBillStatus,
  purchaseTotal,
  round2,
  isValidIsoDate,
  calculatePurchaseLine,
} from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";
import { todayLocalDate } from "@/lib/returns";
import { isProvisionalPurchaseReference } from "@/lib/purchase-reference";
import type {
  NewPurchaseInput,
  NewPurchaseLineInput,
  NewPurchasePaymentInput,
  PurchasePaymentMethod,
} from "@/lib/types";

type SupplierForm = {
  name: string;
  area: string;
  contact: string;
  supplyType: "Product" | "Packaging" | "Other";
};

const EMPTY_SUPPLIER_FORM: SupplierForm = {
  name: "",
  area: "",
  contact: "",
  supplyType: "Product",
};

function purchaseBillStatusLabel(state: Parameters<typeof purchaseBillStatus>[0], purchase: Parameters<typeof purchaseBillStatus>[1]) {
  const status = purchaseBillStatus(state, purchase);
  return status === "pending" ? "Unpaid / Pending" : status === "partial" ? "Part Paid" : "Paid in Full";
}

export default function PurchasesPage() {
  const {
    state,
    recordPurchase,
    createSupplier,
    updateSupplier,
    setSupplierStatus,
    recordPurchasePayment,
    updatePurchaseReference,
    reversePurchasePayment,
  } = useDemo();
  const [modalOpen, setModalOpen] = useState(false);
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState<SupplierForm>(EMPTY_SUPPLIER_FORM);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierError, setSupplierError] = useState("");
  const [notice, setNotice] = useState("");
  const [detailsPurchaseId, setDetailsPurchaseId] = useState<string | null>(null);
  const [paymentPurchaseId, setPaymentPurchaseId] = useState<string | null>(null);
  const [referencePurchaseId, setReferencePurchaseId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "partial" | "paid">("all");
  const [fromMonth, setFromMonth] = useState("all");
  const [toMonth, setToMonth] = useState("all");

  if (!can(state.role, "view:purchases")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const allPurchases = state.purchases;
  const purchaseMonths = [...new Set(allPurchases.map((purchase) => purchase.date.slice(0, 7)).filter((month) => isValidIsoDate(`${month}-01`)))].sort((a, b) => b.localeCompare(a));
  const purchases = [...allPurchases]
    .filter((purchase) => (statusFilter === "all" || purchaseBillStatus(state, purchase) === statusFilter)
      && (fromMonth === "all" || purchase.date.slice(0, 7) >= fromMonth)
      && (toMonth === "all" || purchase.date.slice(0, 7) <= toMonth))
    .sort((a, b) => b.date.localeCompare(a.date));
  const activeProducts = state.products.filter((product) => product.status === "active");
  const activeSuppliers = state.suppliers.filter((supplier) => supplier.status === "active");
  const totalPurchases = allPurchases.reduce((total, purchase) => total + purchaseTotal(purchase), 0);
  const totalGst = allPurchases.reduce((total, purchase) => total + purchaseGst(purchase), 0);
  const paid = allPurchases.reduce((total, purchase) => total + purchasePaid(state, purchase), 0);
  const outstanding = allPurchases.reduce(
    (total, purchase) => total + purchaseOutstanding(state, purchase),
    0,
  );
  const canManage = can(state.role, "manage:purchases");
  const billsMissingReference = allPurchases.filter(p => isProvisionalPurchaseReference(p.invoiceNo)).length;
  const referenceCorrectionAvailable = state.workspace.isDemo || state.inventoryAdjustmentsAvailable !== false;
  const filteredPurchaseTotal = purchases.reduce((total, purchase) => total + purchaseTotal(purchase), 0);
  const filteredUnits = purchases.reduce((total, purchase) => total + purchase.lines.reduce((lineTotal, line) => lineTotal + line.qty, 0), 0);
  const hasMonthRange = fromMonth !== "all" || toMonth !== "all";
  const monthRangeLabel = fromMonth !== "all" && toMonth !== "all"
    ? fromMonth === toMonth ? formatMonth(fromMonth) : `${formatMonth(fromMonth)} – ${formatMonth(toMonth)}`
    : fromMonth !== "all" ? `From ${formatMonth(fromMonth)} onward` : `Through ${formatMonth(toMonth)}`;

  const openSupplierForm = (supplierId?: string) => {
    setSupplierError("");
    if (supplierId) {
      const supplier = state.suppliers.find((item) => item.id === supplierId);
      if (!supplier) return;
      setEditingSupplierId(supplierId);
      setSupplierForm({
        name: supplier.name,
        area: supplier.area,
        contact: supplier.contact,
        supplyType: supplier.supplyType,
      });
    } else {
      setEditingSupplierId(null);
      setSupplierForm(EMPTY_SUPPLIER_FORM);
    }
    setSupplierFormOpen(true);
  };

  const resetSupplierForm = () => {
    setEditingSupplierId(null);
    setSupplierForm(EMPTY_SUPPLIER_FORM);
    setSupplierError("");
    setSupplierFormOpen(false);
  };

  const saveSupplier = () => {
    const name = supplierForm.name.trim();
    if (!name) {
      setSupplierError("Enter a supplier name.");
      return;
    }
    const saved = editingSupplierId
      ? updateSupplier(editingSupplierId, supplierForm)
      : createSupplier(supplierForm);
    if (!saved) {
      setSupplierError("A supplier with this name already exists.");
      return;
    }
    setNotice(editingSupplierId ? `Supplier ${name} updated.` : `Supplier ${name} added.`);
    resetSupplierForm();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Stock-in register"
        title="Purchases & suppliers"
        description="Record supplier bills and physical stock-in. A purchase is a stock event and a cash/payable event; the two are visible separately."
        actions={
          canManage ? (
            activeProducts.length === 0 ? (
              <Link href="/products?add=1" className={primaryButtonClass}>
                <Plus className="size-4" aria-hidden />
                Add a Product First
              </Link>
            ) : (
              <button type="button" className={primaryButtonClass} onClick={() => setModalOpen(true)}>
                <Plus className="size-4" aria-hidden />
                Add purchase
              </button>
            )
          ) : null
        }
      />

      {isReadOnly(state.role) ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#cfe3ff] bg-[#edf6ff] px-4 py-3 text-[12px] leading-5 text-[#003352]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Read-only role. Purchases can be reviewed, but new stock-in entries are
          disabled.
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-xl border border-success-container bg-success-container px-4 py-3 text-[12px] leading-5 text-on-success-container">
          {notice}
        </div>
      ) : null}
      {!referenceCorrectionAvailable && state.purchases.some((purchase) => isProvisionalPurchaseReference(purchase.invoiceNo)) ? (
        <div className="rounded-xl border border-warning-container bg-warning-container/40 px-4 py-3 text-[12px] leading-5 text-on-warning-container">Bill reference corrections are temporarily disabled until the required database migrations are applied. Existing bills remain unchanged.</div>
      ) : null}

      {activeProducts.length === 0 ? (
        <Card>
          <EmptyState
            icon={Package}
            title="Add a product before recording a purchase"
            description="Purchases need a product to receive stock into. Add your first product to the master, then come back and record the supplier bill."
            action={
              canManage ? (
                <Link href="/products?add=1" className={primaryButtonClass}>
                  <Plus className="size-4" aria-hidden />
                  Add a Product First
                </Link>
              ) : null
            }
          />
        </Card>
      ) : activeSuppliers.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-warning-container bg-warning-container/40 px-4 py-3 text-[12px] leading-5 text-on-warning-container sm:flex-row sm:items-center sm:justify-between">
          <p>
            Add a supplier in the directory below before recording a purchase. Supplier
            details are required so bills are never left unattributed.
          </p>
          {canManage ? (
            <button type="button" className={secondaryButtonClass} onClick={() => openSupplierForm()}>
              <Plus className="size-4" aria-hidden />
              Add supplier
            </button>
          ) : null}
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Purchases recorded"
          value={formatINR(totalPurchases)}
          detail={`${allPurchases.length} supplier bills · GST ${formatINR(totalGst)}`}
          icon={Truck}
          tone="primary"
        />
        <StatCard
          label="Unpaid bills"
          value={`${allPurchases.filter((purchase) => purchaseBillStatus(state, purchase) === "pending").length}`}
          detail="Across all supplier bills"
          icon={Boxes}
          tone="warning"
        />
        <StatCard
          label="Paid to suppliers"
          value={formatINR(paid)}
          detail="Actual payments recorded"
          icon={ReceiptText}
          tone="success"
        />
        <StatCard
          label="Outstanding payables"
          value={formatINR(outstanding)}
          detail="Invoice value not yet paid"
          icon={Wallet}
          tone={outstanding > 0 ? "warning" : "neutral"}
        />
      </section>

      <Card>
        <CardHeader
          title="Supplier Bills"
          description={state.workspace.isDemo
            ? "October opening stock and purchase bills are still a known gap; the demo starts with one stock-in batch."
            : "Supplier bills recorded in this workspace, with payment history and outstanding balances calculated from the ledger."}
          action={state.workspace.isDemo ? <Badge tone="warning">Opening stock Pending</Badge> : null}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant px-5 py-3">
          <div className="space-y-1">
            <p className="text-[12px] text-on-surface-variant">Showing {purchases.length} of {allPurchases.length} bill{allPurchases.length === 1 ? "" : "s"}</p>
            {hasMonthRange ? <p className="text-[11px] font-semibold text-primary">{monthRangeLabel} · {purchases.length} bills · {filteredUnits} units · {formatINR(filteredPurchaseTotal)}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[12px] text-on-surface-variant" htmlFor="purchase-from-month">
              From month
              <select id="purchase-from-month" className={inputClass} value={fromMonth} onChange={(event) => {
                const nextMonth = event.target.value;
                setFromMonth(nextMonth);
                if (nextMonth !== "all" && toMonth !== "all" && nextMonth > toMonth) setToMonth(nextMonth);
              }}>
                <option value="all">Any</option>
                {[...purchaseMonths].reverse().map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[12px] text-on-surface-variant" htmlFor="purchase-to-month">
              To month
              <select id="purchase-to-month" className={inputClass} value={toMonth} onChange={(event) => {
                const nextMonth = event.target.value;
                setToMonth(nextMonth);
                if (nextMonth !== "all" && fromMonth !== "all" && nextMonth < fromMonth) setFromMonth(nextMonth);
              }}>
                <option value="all">Any</option>
                {purchaseMonths.map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[12px] text-on-surface-variant" htmlFor="purchase-status-filter">
              Payment status
              <select id="purchase-status-filter" className={inputClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
                <option value="all">All statuses</option><option value="pending">Unpaid / pending</option><option value="partial">Part paid</option><option value="paid">Paid in full</option>
              </select>
            </label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-[13px]">
            <thead className="bg-surface-container-low text-[11px] uppercase tracking-[0.3px] text-on-surface-variant">
              <tr>
                <th className="whitespace-nowrap px-5 py-2.5 font-bold">Date</th>
                <th className="min-w-[160px] px-3 py-2.5 font-bold">Supplier</th>
                <th className="px-3 py-2.5 font-bold">Bill</th>
                <th className="px-3 py-2.5 font-bold">Items</th>
                <th className="px-3 py-2.5 text-right font-bold">Units</th>
                <th className="px-3 py-2.5 text-right font-bold">Value</th>
                <th className="px-5 py-2.5 font-bold">Payment</th>
                <th className="min-w-[120px] px-3 py-2.5 text-right font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-[13px] text-on-surface-variant">
                    {hasMonthRange || statusFilter !== "all" ? "No purchase bills match these filters." : "No purchases recorded in this workspace yet."}
                  </td>
                </tr>
              ) : null}
              {purchases.map((purchase) => {
                const supplier = getSupplier(state, purchase.supplierId);
                const units = purchase.lines.reduce((total, line) => total + line.qty, 0);
                const due = purchaseOutstanding(state, purchase);
                return (
                  <tr key={purchase.id} className="hover:bg-surface-container-low/60">
                    <td className="whitespace-nowrap px-5 py-3 text-on-surface-variant">
                      {formatDate(purchase.date)}
                    </td>
                    <td className="min-w-[160px] px-3 py-3">
                      <p className="max-w-[180px] truncate font-bold text-on-surface">
                        {supplier?.name || "No supplier"}
                      </p>
                      <p className="max-w-[180px] truncate text-[11px] text-on-surface-variant">
                        {supplier?.area || "—"}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-on-surface-variant">
                      {purchase.invoiceNo}
                    </td>
                    <td className="px-3 py-3">
                      <div className="space-y-0.5">
                        {purchase.lines.map((line) => {
                          const product = getProduct(state, line.productId);
                          return (
                            <p key={line.id} className="text-[12px] text-on-surface">
                              <span className="font-mono text-[10px] text-on-surface-variant">
                                {product?.sku}
                              </span>{" "}
                              {line.description}{" "}
                              <span className="text-on-surface-variant">× {line.qty}</span>
                            </p>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{units}</td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums">
                      {formatINR(purchaseTotal(purchase))}
                      <p className="mt-1 text-[10px] font-normal text-on-surface-variant">
                        Taxable {formatINR(purchaseTaxable(purchase))} · GST {formatINR(purchaseGst(purchase))}
                      </p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={due === 0 ? "success" : "warning"}>
                        {purchaseBillStatusLabel(state, purchase)}
                      </Badge>
                      <p className="mt-1 text-[11px] text-on-surface-variant">
                        Paid {formatINR(purchasePaid(state, purchase))} · Due {formatINR(due)}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right">
                      {canManage && due > 0 ? <button type="button" className={secondaryButtonClass} onClick={() => setPaymentPurchaseId(purchase.id)}>Record payment</button> : null}
                      <details className="relative inline-block text-left">
                        <summary className="cursor-pointer list-none whitespace-nowrap rounded-lg border border-outline-variant px-3 py-2 text-xs font-semibold hover:bg-surface-container-low">Actions</summary>
                        <div className="absolute right-0 z-20 flex min-w-48 flex-col gap-1 rounded-lg border border-outline-variant bg-surface-container-lowest p-2 shadow-lg">
                          {canManage && referenceCorrectionAvailable && (isProvisionalPurchaseReference(purchase.invoiceNo)) ? <button type="button" className={`${secondaryButtonClass} whitespace-nowrap`} onClick={() => setReferencePurchaseId(purchase.id)}>Fix bill reference</button> : null}
                          <button type="button" className={`${secondaryButtonClass} whitespace-nowrap`} onClick={() => setDetailsPurchaseId(purchase.id)}>
                            Payment history
                          </button>
                          {canManage && due > 0 ? (
                            <button type="button" className={`${primaryButtonClass} whitespace-nowrap`} onClick={() => setPaymentPurchaseId(purchase.id)}>
                              Record payment
                            </button>
                          ) : null}
                        </div>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Supplier directory"
            description="Add, edit, retire and reuse suppliers. Only active suppliers can be linked to a new purchase."
            action={canManage ? (
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => (supplierFormOpen ? resetSupplierForm() : openSupplierForm())}
              >
                {supplierFormOpen ? "Close form" : "Add supplier"}
              </button>
            ) : null}
          />
          {supplierFormOpen ? (
            <form
              className="grid gap-3 border-b border-outline-variant p-5 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                saveSupplier();
              }}
            >
              {supplierError ? (
                <p className="sm:col-span-2 rounded-lg bg-red-500/10 p-3 text-[12px] text-red-600" role="alert">
                  {supplierError}
                </p>
              ) : null}
              <div>
                <label className={labelClass} htmlFor="supplier-name">Supplier name</label>
                <input
                  id="supplier-name"
                  className={inputClass}
                  value={supplierForm.name}
                  onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })}
                  required
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="supplier-type">Supply type</label>
                <select
                  id="supplier-type"
                  className={inputClass}
                  value={supplierForm.supplyType}
                  onChange={(event) =>
                    setSupplierForm({
                      ...supplierForm,
                      supplyType: event.target.value as SupplierForm["supplyType"],
                    })
                  }
                >
                  <option>Product</option>
                  <option>Packaging</option>
                  <option>Other</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="supplier-area">Area (optional)</label>
                <input
                  id="supplier-area"
                  className={inputClass}
                  value={supplierForm.area}
                  onChange={(event) => setSupplierForm({ ...supplierForm, area: event.target.value })}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="supplier-contact">Contact (optional)</label>
                <input
                  id="supplier-contact"
                  className={inputClass}
                  value={supplierForm.contact}
                  onChange={(event) => setSupplierForm({ ...supplierForm, contact: event.target.value })}
                />
              </div>
              <div className="sm:col-span-2 flex gap-2">
                <button type="submit" className={primaryButtonClass}>
                  {editingSupplierId ? "Save changes" : "Save supplier"}
                </button>
                <button type="button" className={secondaryButtonClass} onClick={resetSupplierForm}>
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
          <div className="divide-y divide-outline-variant">
            {state.suppliers.length === 0 ? (
              <p className="p-5 text-[12px] text-on-surface-variant">
                No suppliers recorded yet. Add one so each purchase bill has an owner.
              </p>
            ) : null}
            {state.suppliers.map((supplier) => (
              <div key={supplier.id} className="flex items-start justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-on-surface">{supplier.name}</p>
                  <p className="text-[11px] text-on-surface-variant">
                    {supplier.area || "No area"} · {supplier.contact || "No contact"}
                  </p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-[0.3px] text-on-surface-variant">
                    {supplier.supplyType}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <Badge tone={supplier.status === "active" ? "success" : "neutral"}>
                    {supplier.status}
                  </Badge>
                  {canManage ? (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        onClick={() => openSupplierForm(supplier.id)}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                        Edit
                      </button>
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        onClick={() =>
                          setSupplierStatus(
                            supplier.id,
                            supplier.status === "active" ? "inactive" : "active",
                          )
                        }
                      >
                        {supplier.status === "active" ? "Retire" : "Reactivate"}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {state.workspace.isDemo ? (
          <Card className="border-warning-container bg-warning-container/40">
            <div className="p-5">
              <h2 className="font-display text-[16px] font-semibold text-on-warning-container">
                What the CA pack still needs
              </h2>
              <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-on-warning-container">
                <li>· October opening stock or purchase bills for the 22 October Meesho sales.</li>
                <li>· November supplier bills, if any, beyond the demo batch.</li>
                <li>· Purchase GST invoices if input tax credit is to be reviewed.</li>
                <li>· Payment proof where a bill is marked paid but has no bank/UPI reference.</li>
              </ul>
            </div>
          </Card>
        ) : (
          <Card className="h-full">
            <CardHeader title="CA handoff" description="Purchase records and payment references for input tax credit review." />
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <div className="rounded-lg border border-outline-variant bg-surface-container-low/50 p-4">
                <p className="text-xs font-semibold text-on-surface-variant">Supplier bills in this register</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-on-surface">{allPurchases.length}</p>
              </div>
              <div className={`rounded-lg border p-4 ${billsMissingReference ? "border-warning-container bg-warning-container/40" : "border-outline-variant bg-surface-container-low/50"}`}>
                <p className="text-xs font-semibold text-on-surface-variant">Bills needing reference</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-on-surface">{billsMissingReference}</p>
              </div>
            </div>
            <p className="px-5 pb-5 text-xs leading-5 text-on-surface-variant">{billsMissingReference ? "Add the supplier invoice reference on flagged bills before sharing this register with your CA." : "No missing bill references. Keep supplier invoices and payment references with your books for review."}</p>
          </Card>
        )}
      </section>

      {modalOpen ? <PurchaseModal
        open
        initialDate={todayLocalDate()}
        onCreateSupplier={(name) => createSupplier({ name, area: "", contact: "", supplyType: "Product" })}
        onClose={() => setModalOpen(false)}
        suppliers={activeSuppliers.map((supplier) => ({ id: supplier.id, name: supplier.name }))}
        products={activeProducts.map((product) => ({
          id: product.id,
          sku: product.sku,
          name: product.name,
          purchasePrice: product.purchasePrice,
          gstRate: product.gstRate,
        }))}
        isDemo={state.workspace.isDemo}
        onSave={(input) => {
          if (!recordPurchase(input)) {
            setNotice("Purchase was not added. Check the supplier, product, quantity, cost, GST and date, then try again.");
            return false;
          }
          setModalOpen(false);
          setNotice(
            state.workspace.isDemo
              ? "Purchase added to the demo ledger."
              : "Purchase saved to Supabase. Stock-in is reflected in Product & Stock.",
          );
          return true;
        }}
      /> : null}
      {detailsPurchaseId ? (() => {
        const purchase = state.purchases.find((item) => item.id === detailsPurchaseId);
        if (!purchase) return null;
        const supplier = getSupplier(state, purchase.supplierId);
        const history = state.purchasePayments
          .filter((payment) => payment.purchaseId === purchase.id)
          .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
        const due = purchaseOutstanding(state, purchase);
        return (
          <Modal open title={`Payment history · ${purchase.invoiceNo}`} description={`${supplier?.name ?? "Supplier"} · Bill dated ${formatDate(purchase.date)}`} onClose={() => setDetailsPurchaseId(null)} wide>
            <div className="grid gap-3 sm:grid-cols-4">
              <PaymentMetric label="Bill total" value={formatINR(purchaseTotal(purchase))} />
              <PaymentMetric label="Total paid" value={formatINR(purchasePaid(state, purchase))} />
              <PaymentMetric label="Outstanding" value={formatINR(due)} />
              <div><p className="text-[11px] text-on-surface-variant">Status</p><Badge tone={due === 0 ? "success" : "warning"}>{purchaseBillStatusLabel(state, purchase)}</Badge></div>
            </div>
            <div className="mt-5 overflow-x-auto rounded-lg border border-outline-variant">
              <table className="w-full min-w-[680px] text-left text-[12px]">
                <thead className="bg-surface-container-low text-[10px] uppercase text-on-surface-variant"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Method</th><th className="px-3 py-2">Reference</th><th className="px-3 py-2">Notes</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Action</th></tr></thead>
                <tbody className="divide-y divide-outline-variant">
                  {history.length ? history.map((payment) => <tr key={payment.id} className={payment.status === "reversed" ? "opacity-60" : ""}>
                    <td className="px-3 py-2.5">{formatDate(payment.paymentDate)}</td><td className="px-3 py-2.5 text-right font-semibold">{formatINR(payment.amount)}</td><td className="px-3 py-2.5">{payment.method}</td><td className="px-3 py-2.5">{payment.reference || "—"}</td><td className="px-3 py-2.5">{payment.notes || "—"}</td><td className="px-3 py-2.5">{payment.status === "reversed" ? `Reversed · ${payment.reversalReason ?? ""}` : "Posted"}</td><td className="px-3 py-2.5">{canManage && payment.status === "posted" ? <button type="button" className={secondaryButtonClass} onClick={() => { const reason = window.prompt("Reason for reversing this payment?"); if (reason === null) return; if (reversePurchasePayment(payment.id, reason)) setNotice("Payment reversed and payment balances updated."); }}><RotateCcw className="size-3.5" aria-hidden /> Reverse</button> : "—"}</td>
                  </tr>) : <tr><td colSpan={7} className="px-3 py-8 text-center text-on-surface-variant">No payments recorded yet. The bill is currently unpaid.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              {canManage && due > 0 ? <button type="button" className={primaryButtonClass} onClick={() => { setDetailsPurchaseId(null); setPaymentPurchaseId(purchase.id); }}>Record payment</button> : null}
              <button type="button" className={secondaryButtonClass} onClick={() => setDetailsPurchaseId(null)}>Close</button>
            </div>
          </Modal>
        );
      })() : null}
      {paymentPurchaseId ? (() => {
        const purchase = state.purchases.find((item) => item.id === paymentPurchaseId);
        if (!purchase) return null;
        const due = purchaseOutstanding(state, purchase);
        return <RecordPaymentModal open purchaseId={purchase.id} billNumber={purchase.invoiceNo} outstanding={due} onClose={() => setPaymentPurchaseId(null)} onSave={(input) => {
          const saved = recordPurchasePayment(input);
          if (saved) {
            setPaymentPurchaseId(null);
            setNotice("Supplier payment recorded. Bill balance and status updated.");
          }
          return saved;
        }} />;
      })() : null}
      {referencePurchaseId ? (() => {
        const purchase = state.purchases.find((item) => item.id === referencePurchaseId);
        if (!purchase) return null;
        return <PurchaseReferenceModal
          key={purchase.id}
          open
          purchaseLabel={`${getSupplier(state, purchase.supplierId)?.name ?? "Supplier"} · ${formatDate(purchase.date)}`}
          onClose={() => setReferencePurchaseId(null)}
          onSave={(invoiceNo) => {
            const saved = updatePurchaseReference(purchase.id, invoiceNo);
            if (saved) {
              setReferencePurchaseId(null);
              setNotice("Supplier bill reference updated. The original bill totals and payments were not changed.");
            }
            return saved;
          }}
        />;
      })() : null}
    </div>
  );
}

type ProductOption = {
  id: string;
  sku: string;
  name: string;
  purchasePrice: number;
  gstRate: number;
};

type LineDraft = {
  key: string;
  productId: string;
  qty: string;
  unitCost: string;
  gstRate: string;
  gstTreatment: "added" | "included" | "none";
};

function lineKey() {
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeLine(products: ProductOption[], key = lineKey()): LineDraft {
  const product = products.length === 1 ? products[0] : undefined;
  return {
    key,
    productId: product?.id ?? "",
    qty: "1",
    unitCost: product ? String(product.purchasePrice) : "",
    gstRate: String(round2((product?.gstRate ?? 0) * 100)),
    gstTreatment: "added",
  };
}

function PurchaseModal({
  open,
  onClose,
  onSave,
  suppliers,
  products,
  isDemo,
  initialDate,
  onCreateSupplier,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (input: NewPurchaseInput) => boolean;
  initialDate: string;
  onCreateSupplier: (name: string) => string | null;
  suppliers: { id: string; name: string }[];
  products: ProductOption[];
  isDemo: boolean;
}) {
  const [supplierId, setSupplierId] = useState(suppliers.length === 1 ? suppliers[0].id : "");
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [supplierError, setSupplierError] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [noBillNumber, setNoBillNumber] = useState(false);
  const [date, setDate] = useState(initialDate);
  const [payInFull, setPayInFull] = useState(false);
  const [initialPayment, setInitialPayment] = useState<{
    amount: number;
    paymentDate: string;
    method: PurchasePaymentMethod;
    reference?: string;
    notes?: string;
  } | undefined>(undefined);
  const [lines, setLines] = useState<LineDraft[]>(() => [makeLine(products, "line-1")]);
  const [formError, setFormError] = useState("");

  const updateLine = (key: string, patch: Partial<LineDraft>) => {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  };

  const lineNumbers = lines.map((line) => {
    const qty = Number(line.qty) || 0;
    const unitCost = Number(line.unitCost) || 0;
    const gstRate = Number(line.gstRate) || 0;
    const calculated = calculatePurchaseLine({ qty, unitPrice: unitCost, gstRate: gstRate / 100, gstTreatment: line.gstTreatment });
    return { qty, gstRate, ...calculated };
  });
  const taxableTotal = round2(lineNumbers.reduce((total, line) => total + line.taxable, 0));
  const gstTotal = round2(lineNumbers.reduce((total, line) => total + line.gstAmount, 0));
  const invoiceTotal = round2(taxableTotal + gstTotal);
  const paidNow = initialPayment ? (payInFull ? invoiceTotal : initialPayment.amount) : 0;

  return (
    <Modal
      open={open}
      wide
      onClose={onClose}
      title={isDemo ? "Add a demo purchase" : "Record a purchase"}
      description={
        isDemo
          ? "Record the supplier bill, products received, and any initial payment."
          : "Record the supplier bill, products received, input GST, and an optional initial payment."
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setFormError("");
          if (!supplierId) {
            setFormError("Select a supplier.");
            return;
          }
          if (!date || !isValidIsoDate(date)) {
            setFormError("Enter the invoice date.");
            return;
          }
          if (!noBillNumber && (!invoiceNo.trim() || invoiceNo.trim().toLowerCase() === "nil")) {
            setFormError("Enter the supplier invoice number or an approved internal bill reference.");
            return;
          }
          const parsed: NewPurchaseLineInput[] = [];
          for (const [index, line] of lines.entries()) {
            const qty = Number(line.qty);
            const unitCost = Number(line.unitCost);
            const gstRate = Number(line.gstRate);
            if (
              !line.productId ||
              !Number.isFinite(qty) ||
              qty <= 0 ||
              !Number.isFinite(unitCost) ||
              unitCost < 0 ||
              !Number.isFinite(gstRate) ||
              gstRate < 0 ||
              gstRate > 100
            ) {
              setFormError("Each line needs a product, quantity above zero, a non-negative cost and GST between 0 and 100%.");
              return;
            }
            const calculated = lineNumbers[index];
            parsed.push({ productId: line.productId, qty, unitCost: calculated.unitCost, gstRate: line.gstTreatment === "none" ? 0 : gstRate / 100, gstTreatment: gstRate === 0 ? "none" : line.gstTreatment, taxable: calculated.taxable, gstAmount: calculated.gstAmount, total: calculated.total });
          }
          const ip = initialPayment ? { ...initialPayment, amount: paidNow } : undefined;
          if (ip) {
            if (!Number.isFinite(ip.amount) || ip.amount <= 0) {
              setFormError("Enter a valid payment amount.");
              return;
            }
            if (!isValidIsoDate(ip.paymentDate)) {
              setFormError("Enter a valid payment date.");
              return;
            }
            if (ip.method !== "Cash" && !ip.reference?.trim()) {
              setFormError("Enter the transaction or cheque reference for this payment method.");
              return;
            }
            if (ip.amount > invoiceTotal + 0.001) {
              setFormError("Payment amount exceeds invoice total.");
              return;
            }
          }
          const saved = onSave({
            supplierId,
            invoiceNo: noBillNumber ? `INTERNAL-${crypto.randomUUID().toUpperCase()}` : invoiceNo.trim(),
            date,
            lines: parsed,
            initialPayment: ip
              ? {
                amount: ip.amount,
                paymentDate: ip.paymentDate,
                method: ip.method,
                reference: ip.reference?.trim() || undefined,
                notes: ip.notes?.trim() || undefined,
              }
              : undefined,
          });
          if (!saved) {
            setFormError("Purchase could not be added. Verify the supplier, unique invoice number, products, quantities, costs, GST, and date.");
          }
        }}
      >
        {formError ? (
          <p className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="purchase-supplier">Supplier</label>
            <select
              id="purchase-supplier"
              className={inputClass}
              value={supplierId}
              required
              onChange={(event) => setSupplierId(event.target.value)}
            >
              <option value="">Choose a supplier</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="purchase-bill">Bill number</label>
            <input
              id="purchase-bill"
              className={inputClass}
              value={invoiceNo}
              onChange={(event) => setInvoiceNo(event.target.value)}
              placeholder="Supplier invoice number"
              required={!noBillNumber}
              disabled={noBillNumber}
            />
            <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={noBillNumber} onChange={(event) => setNoBillNumber(event.target.checked)} /> No bill number available</label>
          </div>
          <div>
            <label className={labelClass} htmlFor="purchase-date">Invoice date</label>
            <input
              id="purchase-date"
              type="date"
              className={inputClass}
              value={date}
              required
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
        </div>

        <div className="rounded-lg border border-outline-variant p-3">
          {!addingSupplier ? <button type="button" className={secondaryButtonClass} onClick={() => setAddingSupplier(true)}>Add a new supplier</button> : <div className="space-y-2">
            <label className="grid gap-1 text-sm font-semibold">Supplier name
              <input className={inputClass} value={supplierName} onChange={(event) => setSupplierName(event.target.value)} placeholder="Enter supplier name" onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
            </label>
            {supplierError ? <p role="alert" className="text-xs text-error">{supplierError}</p> : null}
            <div className="flex gap-2">
              <button type="button" className={primaryButtonClass} onClick={() => {
                const id = onCreateSupplier(supplierName.trim());
                if (!id) { setSupplierError("Enter a unique supplier name."); return; }
                setSupplierId(id); setAddingSupplier(false); setSupplierName(""); setSupplierError("");
              }}>Save supplier</button>
              <button type="button" className={secondaryButtonClass} onClick={() => { setAddingSupplier(false); setSupplierError(""); }}>Cancel</button>
            </div>
          </div>}
        </div>

        <p className="text-xs text-on-surface-variant">Add products that have physically arrived. Saving adds these units to stock.</p>
        <div className="rounded-lg border border-outline-variant">
          <div className="flex items-center justify-between gap-2 border-b border-outline-variant bg-surface-container-low px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.3px] text-on-surface-variant">
              Products received
            </p>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => setLines((current) => [...current, makeLine(products)])}
            >
              <Plus className="size-3.5" aria-hidden />
              Add line
            </button>
          </div>
          <div className="divide-y divide-outline-variant">
            {lines.map((line, index) => {
              const numbers = lineNumbers[index];
              return (
                <div key={line.key} className="grid gap-2 p-3 sm:grid-cols-[1fr_76px_105px_145px_76px_auto]">
                  <div>
                    <label className={labelClass} htmlFor={`line-product-${line.key}`}>Product</label>
                    <select
                      id={`line-product-${line.key}`}
                      className={inputClass}
                      value={line.productId}
                      required
                      onChange={(event) => {
                        const next = products.find((product) => product.id === event.target.value);
                        updateLine(line.key, {
                          productId: event.target.value,
                          unitCost: next ? String(next.purchasePrice) : line.unitCost,
                          gstRate: next ? String(round2(next.gstRate * 100)) : line.gstRate,
                        });
                      }}
                    >
                      <option value="">Choose a product</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.sku} · {product.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`line-qty-${line.key}`}>Qty</label>
                    <input
                      id={`line-qty-${line.key}`}
                      type="number"
                      min="0.001"
                      step="0.001"
                      className={inputClass}
                      value={line.qty}
                      onChange={(event) => updateLine(line.key, { qty: event.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`line-cost-${line.key}`}>{line.gstTreatment === "included" ? "Unit price incl. GST (₹)" : "Unit price before GST (₹)"}</label>
                    <input
                      id={`line-cost-${line.key}`}
                      type="number"
                      min="0"
                      step="0.01"
                      className={inputClass}
                      value={line.unitCost}
                      onChange={(event) => updateLine(line.key, { unitCost: event.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`line-price-mode-${line.key}`}>GST treatment</label>
                    <select id={`line-price-mode-${line.key}`} className={inputClass} value={line.gstTreatment} onChange={(event) => {
                      const gstTreatment = event.target.value as LineDraft["gstTreatment"];
                      updateLine(line.key, { gstTreatment, ...(gstTreatment === "none" ? { gstRate: "0" } : {}) });
                    }}>
                      <option value="added">GST added</option>
                      <option value="included">GST included</option>
                      <option value="none">No GST</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`line-gst-${line.key}`}>GST %</label>
                    <input
                      id={`line-gst-${line.key}`}
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className={inputClass}
                      value={line.gstTreatment === "none" ? "0" : line.gstRate}
                      onChange={(event) => updateLine(line.key, { gstRate: event.target.value })}
                      required
                      disabled={line.gstTreatment === "none"}
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2 sm:flex-col sm:items-end">
                    <p className="text-[11px] text-on-surface-variant sm:text-right">
                      Taxable {formatINR(numbers.taxable)}
                      <br />
                      GST {formatINR(numbers.gstAmount)}
                      <br />
                      <span className="font-bold text-on-surface">Bill {formatINR(numbers.total)}</span>
                    </p>
                    <button
                      type="button"
                      aria-label="Remove line"
                      className={secondaryButtonClass}
                      disabled={lines.length === 1}
                      onClick={() =>
                        setLines((current) =>
                          current.length === 1
                            ? current
                            : current.filter((item) => item.key !== line.key),
                        )
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-outline-variant p-3">
          <label className="grid gap-1 text-sm font-semibold">Supplier payment
            <select className={inputClass} value={!initialPayment ? "later" : payInFull ? "full" : "partial"} onChange={(event) => {
              const choice = event.target.value;
              setPayInFull(choice === "full");
              setInitialPayment(choice === "later" ? undefined : {
                amount: 0, paymentDate: date || initialDate, method: initialPayment?.method ?? "Cash",
                reference: initialPayment?.reference,
              });
            }}>
              <option value="later">Pay later</option>
              <option value="full">Paid in full</option>
              <option value="partial">Part paid</option>
            </select>
          </label>
          {initialPayment ? <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">Amount paid (₹)
              <input className={inputClass} type="number" min="0.01" max={invoiceTotal} step="0.01" required
                readOnly={payInFull} value={payInFull ? invoiceTotal : initialPayment.amount || ""}
                onChange={(event) => setInitialPayment({ ...initialPayment, amount: Number(event.target.value) })} />
            </label>
            <label className="grid gap-1 text-sm font-semibold">Payment date
              <input className={inputClass} type="date" required value={initialPayment.paymentDate}
                onChange={(event) => setInitialPayment({ ...initialPayment, paymentDate: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-semibold">Payment method
              <select className={inputClass} value={initialPayment.method} onChange={(event) => setInitialPayment({ ...initialPayment, method: event.target.value as PurchasePaymentMethod })}>
                <option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>NEFT / RTGS / IMPS</option><option>Cheque</option><option>Other</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">Transaction reference{initialPayment.method === "Cash" ? " (optional)" : ""}
              <input className={inputClass} required={initialPayment.method !== "Cash"} value={initialPayment.reference ?? ""}
                onChange={(event) => setInitialPayment({ ...initialPayment, reference: event.target.value })} />
            </label>
          </div> : <p className="text-xs text-on-surface-variant">The bill will appear as unpaid. Record a payment when you pay the supplier.</p>}
        </div>

        <div className="grid gap-2 rounded-lg bg-surface-container-low p-3 text-[12px] leading-5 text-on-surface-variant sm:grid-cols-2">
          <div>
            <p>Taxable <strong className="text-on-surface">{formatINR(taxableTotal)}</strong></p>
            <p>Input GST <strong className="text-on-surface">{formatINR(gstTotal)}</strong></p>
            <p>Invoice total <strong className="text-on-surface">{formatINR(invoiceTotal)}</strong></p>
          </div>
          <div>
            <p>Paid now <strong className="text-on-surface">{formatINR(
              paidNow,
            )}</strong></p>
            <p>Outstanding <strong className="text-on-surface">{formatINR(
              round2(invoiceTotal - paidNow),
            )}</strong></p>
            <p className="text-[11px]">
              {isDemo ? "Demo only." : "This entry will be saved to your Supabase workspace."}
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={!products.length || !suppliers.length} className={primaryButtonClass}>
            Add purchase
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-container-low p-3">
      <p className="text-[11px] text-on-surface-variant">{label}</p>
      <p className="mt-1 font-display text-[15px] font-semibold tabular-nums text-on-surface">{value}</p>
    </div>
  );
}

function PurchaseReferenceModal({ open, purchaseLabel, onClose, onSave }: { open: boolean; purchaseLabel: string; onClose: () => void; onSave: (invoiceNo: string) => boolean }) {
  const [invoiceNo, setInvoiceNo] = useState("");
  const [error, setError] = useState("");
  return <Modal open={open} title="Add supplier bill reference" description={`${purchaseLabel} · Replace the temporary reference with the supplier invoice number.`} onClose={onClose}>
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const value = invoiceNo.trim();
      if (!value || value.toLowerCase() === "nil") { setError("Enter the supplier invoice number or a unique internal bill reference."); return; }
      if (!onSave(value)) setError("That reference is already used for this supplier, or the bill is no longer eligible for correction.");
    }}>
      {error ? <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800" role="alert">{error}</p> : null}
      <div><label className={labelClass} htmlFor="purchase-reference-fix">Supplier invoice / internal bill reference</label><input id="purchase-reference-fix" className={inputClass} value={invoiceNo} onChange={(event) => setInvoiceNo(event.target.value)} required autoFocus /></div>
      <p className="text-[11px] text-on-surface-variant">This only labels the existing bill; it does not alter the date, products, tax, stock, payments, or balance.</p>
      <div className="flex justify-end gap-2 border-t border-outline-variant pt-3"><button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button><button type="submit" className={primaryButtonClass}>Save reference</button></div>
    </form>
  </Modal>;
}

function RecordPaymentModal({
  open,
  purchaseId,
  billNumber,
  outstanding,
  onClose,
  onSave,
}: {
  open: boolean;
  purchaseId: string;
  billNumber: string;
  outstanding: number;
  onClose: () => void;
  onSave: (input: NewPurchasePaymentInput) => boolean;
}) {
  const [amount, setAmount] = useState(String(outstanding));
  const [paymentDate, setPaymentDate] = useState(todayLocalDate());
  const [method, setMethod] = useState<PurchasePaymentMethod>("Cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  return (
    <Modal open={open} title={`Record payment · ${billNumber}`} description={`Outstanding balance: ${formatINR(outstanding)}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        const parsedAmount = Number(amount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > outstanding) {
          setError(`Enter an amount greater than ₹0 and no more than ${formatINR(outstanding)}.`);
          return;
        }
        if (!isValidIsoDate(paymentDate)) {
          setError("Enter a valid payment date.");
          return;
        }
        if (method !== "Cash" && !reference.trim()) {
          setError("Enter the transaction or cheque reference for this payment method.");
          return;
        }
        setIsSubmitting(true);
        const saved = onSave({
          purchaseId,
          amount: round2(parsedAmount),
          paymentDate,
          method,
          reference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
          idempotencyKey,
        });
        setIsSubmitting(false);
        if (!saved) setError("Payment was not recorded. The balance may have changed; refresh and try again.");
      }}>
        {error ? <p className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">{error}</p> : null}
        <div><label className={labelClass} htmlFor="payment-amount">Payment amount (₹)</label><input id="payment-amount" className={inputClass} type="number" min="0.01" max={outstanding} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required autoFocus /></div>
        <div><label className={labelClass} htmlFor="payment-date">Payment date</label><input id="payment-date" className={inputClass} type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></div>
        <div><label className={labelClass} htmlFor="payment-method">Payment method</label><select id="payment-method" className={inputClass} value={method} onChange={(event) => setMethod(event.target.value as PurchasePaymentMethod)}><option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>NEFT / RTGS / IMPS</option><option>Cheque</option><option>Other</option></select></div>
        <div><label className={labelClass} htmlFor="payment-reference">Transaction / cheque reference{method === "Cash" ? " (optional)" : ""}</label><input id="payment-reference" className={inputClass} value={reference} onChange={(event) => setReference(event.target.value)} required={method !== "Cash"} /></div>
        <div><label className={labelClass} htmlFor="payment-notes">Notes (optional)</label><textarea id="payment-notes" className={inputClass} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-3"><button type="button" className={secondaryButtonClass} onClick={onClose} disabled={isSubmitting}>Cancel</button><button type="submit" className={primaryButtonClass} disabled={isSubmitting}>{isSubmitting ? "Recording…" : "Record payment"}</button></div>
      </form>
    </Modal>
  );
}
