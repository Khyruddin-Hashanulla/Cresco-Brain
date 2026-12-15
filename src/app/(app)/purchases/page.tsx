"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Boxes,
  Package,
  Pencil,
  Plus,
  ReceiptText,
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
  getProduct,
  getSupplier,
  purchaseGst,
  purchaseOutstanding,
  purchasePaid,
  purchaseTotal,
  round2,
} from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";
import type { NewPurchaseInput, NewPurchaseLineInput, PurchasePaymentStatus } from "@/lib/types";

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

export default function PurchasesPage() {
  const {
    state,
    recordPurchase,
    createSupplier,
    updateSupplier,
    setSupplierStatus,
  } = useDemo();
  const [modalOpen, setModalOpen] = useState(false);
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState<SupplierForm>(EMPTY_SUPPLIER_FORM);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierError, setSupplierError] = useState("");
  const [notice, setNotice] = useState("");

  if (!can(state.role, "view:purchases")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const purchases = [...state.purchases].sort((a, b) => b.date.localeCompare(a.date));
  const activeProducts = state.products.filter((product) => product.status === "active");
  const activeSuppliers = state.suppliers.filter((supplier) => supplier.status === "active");
  const totalPurchases = purchases.reduce((total, purchase) => total + purchaseTotal(purchase), 0);
  const totalUnits = purchases.reduce(
    (total, purchase) =>
      total + purchase.lines.reduce((lineTotal, line) => lineTotal + line.qty, 0),
    0,
  );
  const totalGst = purchases.reduce((total, purchase) => total + purchaseGst(purchase), 0);
  const paid = purchases.reduce((total, purchase) => total + purchasePaid(purchase), 0);
  const outstanding = purchases.reduce(
    (total, purchase) => total + purchaseOutstanding(purchase),
    0,
  );
  const canManage = can(state.role, "manage:purchases");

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
            ) : activeSuppliers.length === 0 ? (
              <button type="button" className={primaryButtonClass} onClick={() => openSupplierForm()}>
                <Plus className="size-4" aria-hidden />
                Add a supplier first
              </button>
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
          detail={`${purchases.length} supplier bills · GST ${formatINR(totalGst)}`}
          icon={Truck}
          tone="primary"
        />
        <StatCard
          label="Units received"
          value={`${totalUnits}`}
          detail="Physical stock-in quantity"
          icon={Boxes}
          tone="neutral"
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
          title="Supplier bills"
          description={state.workspace.isDemo
            ? "October opening stock and purchase bills are still a known gap; the demo starts with one stock-in batch."
            : "Supplier bills recorded in this workspace. Each bill can hold multiple products, input GST and the amount paid."}
          action={state.workspace.isDemo ? <Badge tone="warning">Opening stock pending</Badge> : null}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-[13px]">
            <thead className="bg-surface-container-low text-[11px] uppercase tracking-[0.3px] text-on-surface-variant">
              <tr>
                <th className="px-5 py-2.5 font-bold">Date</th>
                <th className="px-3 py-2.5 font-bold">Supplier</th>
                <th className="px-3 py-2.5 font-bold">Bill</th>
                <th className="px-3 py-2.5 font-bold">Items</th>
                <th className="px-3 py-2.5 text-right font-bold">Units</th>
                <th className="px-3 py-2.5 text-right font-bold">Value</th>
                <th className="px-5 py-2.5 font-bold">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-[13px] text-on-surface-variant">
                    No purchases recorded in this workspace yet.
                  </td>
                </tr>
              ) : null}
              {purchases.map((purchase) => {
                const supplier = getSupplier(state, purchase.supplierId);
                const units = purchase.lines.reduce((total, line) => total + line.qty, 0);
                const billPaid = purchasePaid(purchase);
                const due = purchaseOutstanding(purchase);
                return (
                  <tr key={purchase.id} className="hover:bg-surface-container-low/60">
                    <td className="px-5 py-3 text-on-surface-variant">
                      {formatDate(purchase.date)}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-bold text-on-surface">
                        {supplier?.name || "No supplier"}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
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
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={due === 0 ? "success" : "warning"}>
                        {purchase.paymentStatus} · {purchase.paymentMode}
                      </Badge>
                      <p className="mt-1 text-[11px] text-on-surface-variant">
                        Paid {formatINR(billPaid)} · Due {formatINR(due)}
                      </p>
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
          <Card>
            <div className="p-5">
              <h2 className="font-display text-[16px] font-semibold text-on-surface">
                CA handoff records
              </h2>
              <p className="mt-2 text-[12px] leading-5 text-on-surface-variant">
                Keep supplier invoices and payment references with your books so your CA can
                review eligible input tax credit.
              </p>
            </div>
          </Card>
        )}
      </section>

      <PurchaseModal
        key={`${activeSuppliers.length}-${activeProducts.length}-${modalOpen}`}
        open={modalOpen}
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
      />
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
};

function lineKey() {
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeLine(products: ProductOption[], key = lineKey()): LineDraft {
  const product = products[0];
  return {
    key,
    productId: product?.id ?? "",
    qty: "1",
    unitCost: String(product?.purchasePrice ?? 0),
    gstRate: String(round2((product?.gstRate ?? 0) * 100)),
  };
}

function PurchaseModal({
  open,
  onClose,
  onSave,
  suppliers,
  products,
  isDemo,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (input: NewPurchaseInput) => boolean;
  suppliers: { id: string; name: string }[];
  products: ProductOption[];
  isDemo: boolean;
}) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [date, setDate] = useState("");
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Bank Transfer">("UPI");
  const [paymentStatus, setPaymentStatus] = useState<PurchasePaymentStatus>(
    isDemo ? "paid" : "pending",
  );
  const [paymentAmount, setPaymentAmount] = useState("");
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
    const taxable = round2(qty * unitCost);
    const gstAmount = round2(taxable * (gstRate / 100));
    return { qty, unitCost, gstRate, taxable, gstAmount, total: round2(taxable + gstAmount) };
  });
  const taxableTotal = round2(lineNumbers.reduce((total, line) => total + line.taxable, 0));
  const gstTotal = round2(lineNumbers.reduce((total, line) => total + line.gstAmount, 0));
  const invoiceTotal = round2(taxableTotal + gstTotal);
  const paidAmount =
    paymentStatus === "paid"
      ? invoiceTotal
      : paymentStatus === "partial"
        ? Math.min(invoiceTotal, round2(Number(paymentAmount) || 0))
        : 0;
  const outstanding = round2(invoiceTotal - paidAmount);

  return (
    <Modal
      open={open}
      wide
      onClose={onClose}
      title={isDemo ? "Add a demo purchase" : "Record a purchase"}
      description={
        isDemo
          ? "This demo form defaults supplier bills to paid."
          : "Record the supplier bill, every product received, input GST and the amount actually paid."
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
          if (!date) {
            setFormError("Enter the invoice date.");
            return;
          }
          const parsed: NewPurchaseLineInput[] = [];
          for (const line of lines) {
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
            parsed.push({ productId: line.productId, qty, unitCost, gstRate: gstRate / 100 });
          }
          if (paymentStatus === "partial") {
            const amount = Number(paymentAmount);
            if (!Number.isFinite(amount) || amount < 0 || amount > invoiceTotal) {
              setFormError("Enter a part-payment between ₹0 and the invoice total.");
              return;
            }
          }
          const saved = onSave({
            supplierId,
            invoiceNo: invoiceNo.trim() || "Nil",
            date,
            paymentMode,
            paymentStatus,
            paymentAmount: paymentStatus === "partial" ? Number(paymentAmount) : undefined,
            lines: parsed,
          });
          if (!saved) {
            setFormError("Purchase could not be added. Verify the supplier, products, quantities, costs, GST and date.");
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
              {suppliers.length === 0 ? <option value="">No active supplier</option> : null}
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="purchase-bill">Bill no.</label>
            <input
              id="purchase-bill"
              className={inputClass}
              value={invoiceNo}
              onChange={(event) => setInvoiceNo(event.target.value)}
              placeholder={isDemo ? "Optional in demo" : "Enter supplier invoice number"}
            />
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
          <div>
            <label className={labelClass} htmlFor="purchase-payment">Payment mode</label>
            <select
              id="purchase-payment"
              className={inputClass}
              value={paymentMode}
              onChange={(event) =>
                setPaymentMode(event.target.value as "Cash" | "UPI" | "Bank Transfer")
              }
            >
              <option>Cash</option>
              <option>UPI</option>
              <option>Bank Transfer</option>
            </select>
          </div>
        </div>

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
                <div key={line.key} className="grid gap-2 p-3 sm:grid-cols-[1fr_84px_110px_84px_auto]">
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
                    <label className={labelClass} htmlFor={`line-cost-${line.key}`}>Unit cost (₹)</label>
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
                    <label className={labelClass} htmlFor={`line-gst-${line.key}`}>GST %</label>
                    <input
                      id={`line-gst-${line.key}`}
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className={inputClass}
                      value={line.gstRate}
                      onChange={(event) => updateLine(line.key, { gstRate: event.target.value })}
                      required
                    />
                  </div>
                  <div className="flex items-end justify-between gap-2 sm:flex-col sm:items-end">
                    <p className="text-[11px] text-on-surface-variant sm:text-right">
                      Taxable {formatINR(numbers.taxable)}
                      <br />
                      GST {formatINR(numbers.gstAmount)}
                      <br />
                      <span className="font-bold text-on-surface">{formatINR(numbers.total)}</span>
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

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="purchase-payment-status">Bill status</label>
            <select
              id="purchase-payment-status"
              className={inputClass}
              value={paymentStatus}
              onChange={(event) => setPaymentStatus(event.target.value as PurchasePaymentStatus)}
            >
              <option value="pending">Unpaid / pending</option>
              <option value="partial">Part paid</option>
              <option value="paid">Paid in full</option>
            </select>
          </div>
          {paymentStatus === "partial" ? (
            <div>
              <label className={labelClass} htmlFor="purchase-payment-amount">Amount paid (₹)</label>
              <input
                id="purchase-payment-amount"
                type="number"
                min="0"
                max={invoiceTotal}
                step="0.01"
                className={inputClass}
                value={paymentAmount}
                onChange={(event) => setPaymentAmount(event.target.value)}
                required
              />
            </div>
          ) : (
            <div className="flex items-end">
              <p className="text-[12px] text-on-surface-variant">
                {paymentStatus === "paid" ? "Paying the full invoice." : "No payment recorded yet."}
              </p>
            </div>
          )}
        </div>

        <div className="grid gap-2 rounded-lg bg-surface-container-low p-3 text-[12px] leading-5 text-on-surface-variant sm:grid-cols-2">
          <div>
            <p>Taxable <strong className="text-on-surface">{formatINR(taxableTotal)}</strong></p>
            <p>Input GST <strong className="text-on-surface">{formatINR(gstTotal)}</strong></p>
            <p>Invoice total <strong className="text-on-surface">{formatINR(invoiceTotal)}</strong></p>
          </div>
          <div>
            <p>Paid now <strong className="text-on-surface">{formatINR(paidAmount)}</strong></p>
            <p>Outstanding <strong className="text-on-surface">{formatINR(outstanding)}</strong></p>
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
