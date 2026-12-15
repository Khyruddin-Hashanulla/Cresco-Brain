"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Boxes,
  Building2,
  Plus,
  ReceiptText,
  ShieldCheck,
  Truck,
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
import { formatDate, formatINR, getProduct, getSupplier, purchaseTotal } from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";

export default function PurchasesPage() {
  const { state, recordPurchase, createSupplier } = useDemo();
  const [modalOpen, setModalOpen] = useState(false);
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [supplierArea, setSupplierArea] = useState("");
  const [supplierContact, setSupplierContact] = useState("");
  const [notice, setNotice] = useState("");

  if (!can(state.role, "view:purchases")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const purchases = [...state.purchases].sort((a, b) => b.date.localeCompare(a.date));
  const totalPurchases = purchases.reduce((total, purchase) => total + purchaseTotal(purchase), 0);
  const totalUnits = purchases.reduce(
    (total, purchase) =>
      total + purchase.lines.reduce((lineTotal, line) => lineTotal + line.qty, 0),
    0,
  );
  const paid = purchases
    .filter((purchase) => purchase.paymentStatus === "paid")
    .reduce((total, purchase) => total + purchaseTotal(purchase), 0);
  const canManage = can(state.role, "manage:purchases");

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Stock-in register"
        title="Purchases & suppliers"
        description="Record supplier bills and physical stock-in. A purchase is a stock event and a cash/payable event; the two are visible separately."
        actions={
          canManage && state.products.length ? (
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => setModalOpen(true)}
            >
              <Plus className="size-4" aria-hidden />
              Add purchase
            </button>
          ) : canManage ? <Link href="/products" className={primaryButtonClass}><Plus className="size-4" aria-hidden />Add a product first</Link> : null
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

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Purchases recorded"
          value={formatINR(totalPurchases)}
          detail={`${purchases.length} supplier bills`}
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
          detail="Based on bills marked paid"
          icon={ReceiptText}
          tone="success"
        />
        <StatCard
          label="Suppliers"
          value={`${state.suppliers.length}`}
          detail="Active supplier directory"
          icon={Building2}
          tone="neutral"
        />
      </section>

      <Card>
        <CardHeader
          title="Supplier bills"
          description={state.workspace.isDemo
            ? "October opening stock and purchase bills are still a known gap; the demo starts with one stock-in batch."
            : "Supplier bills recorded in this workspace. Add each bill and received quantity as you reconcile your books."}
          action={state.workspace.isDemo ? <Badge tone="warning">Opening stock pending</Badge> : null}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[13px]">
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
              {purchases.length === 0 ? <tr><td colSpan={7} className="px-5 py-8 text-center text-[13px] text-on-surface-variant">No purchases recorded in this workspace yet.</td></tr> : null}
              {purchases.map((purchase) => {
                const supplier = getSupplier(state, purchase.supplierId);
                const units = purchase.lines.reduce((total, line) => total + line.qty, 0);
                return (
                  <tr key={purchase.id} className="hover:bg-surface-container-low/60">
                    <td className="px-5 py-3 text-on-surface-variant">
                      {formatDate(purchase.date)}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-bold text-on-surface">{supplier?.name || "Unknown"}</p>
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
                      <Badge tone={purchase.paymentStatus === "paid" ? "success" : "warning"}>
                        {purchase.paymentStatus} · {purchase.paymentMode}
                      </Badge>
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
          <CardHeader title="Supplier directory" description="Supplier details can be linked to a purchase when available." action={canManage ? <button type="button" className={secondaryButtonClass} onClick={() => setSupplierFormOpen((open) => !open)}>{supplierFormOpen ? "Close form" : "Add supplier"}</button> : null} />
          {supplierFormOpen ? <form className="grid gap-3 border-b border-outline-variant p-5 sm:grid-cols-3" onSubmit={(event) => {
            event.preventDefault();
            const created = createSupplier({ name: supplierName, area: supplierArea, contact: supplierContact, supplyType: "Product" });
            if (created) {
              setNotice(`Supplier ${supplierName.trim()} added.`);
              setSupplierName(""); setSupplierArea(""); setSupplierContact(""); setSupplierFormOpen(false);
            }
          }}>
            <div><label className={labelClass} htmlFor="supplier-name">Supplier name</label><input id="supplier-name" className={inputClass} value={supplierName} onChange={(event) => setSupplierName(event.target.value)} required /></div>
            <div><label className={labelClass} htmlFor="supplier-area">Area (optional)</label><input id="supplier-area" className={inputClass} value={supplierArea} onChange={(event) => setSupplierArea(event.target.value)} /></div>
            <div><label className={labelClass} htmlFor="supplier-contact">Contact (optional)</label><input id="supplier-contact" className={inputClass} value={supplierContact} onChange={(event) => setSupplierContact(event.target.value)} /></div>
            <div className="sm:col-span-3"><button type="submit" className={primaryButtonClass}>Save supplier</button></div>
          </form> : null}
          <div className="divide-y divide-outline-variant">
            {state.suppliers.length === 0 ? <p className="p-5 text-[12px] text-on-surface-variant">No suppliers recorded yet. You can still record a purchase and add the supplier details later.</p> : null}
            {state.suppliers.map((supplier) => (
              <div key={supplier.id} className="flex items-start justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-[13px] font-bold text-on-surface">{supplier.name}</p>
                  <p className="text-[11px] text-on-surface-variant">{supplier.area}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-on-surface-variant">
                    {supplier.id} · {supplier.supplyType}
                  </p>
                </div>
                <Badge tone={supplier.status === "active" ? "success" : "neutral"}>
                  {supplier.status}
                </Badge>
              </div>
            ))}
          </div>
        </Card>

        {state.workspace.isDemo ? <Card className="border-warning-container bg-warning-container/40">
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
        </Card> : <Card><div className="p-5"><h2 className="font-display text-[16px] font-semibold text-on-surface">CA handoff records</h2><p className="mt-2 text-[12px] leading-5 text-on-surface-variant">Keep supplier invoices and payment references with your books so your CA can review eligible input tax credit.</p></div></Card>}
      </section>

      <PurchaseModal
        key={`${state.suppliers.length}-${modalOpen}`}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        suppliers={state.suppliers}
        products={state.products.filter((product) => product.status === "active")}
        isDemo={state.workspace.isDemo}
        onSave={(input) => {
          if (!recordPurchase(input)) {
            setNotice("Purchase was not added. Check the product, quantity, cost and date, then try again.");
            return false;
          }
          setModalOpen(false);
          setNotice(state.workspace.isDemo ? "Purchase added to the demo ledger." : "Purchase saved to Supabase. Stock-in is reflected in Product & Stock.");
          return true;
        }}
      />
    </div>
  );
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
  onSave: (input: {
    supplierId: string;
    productId: string;
    qty: number;
    unitCost: number;
    invoiceNo: string;
    date: string;
    paymentMode: "Cash" | "UPI" | "Bank Transfer";
    paymentStatus: "pending" | "paid";
  }) => boolean;
  suppliers: { id: string; name: string }[];
  products: { id: string; sku: string; name: string; purchasePrice: number }[];
  isDemo: boolean;
}) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || "");
  const [productId, setProductId] = useState(products[0]?.id || "");
  const [qty, setQty] = useState("1");
  const [unitCost, setUnitCost] = useState(String(products[0]?.purchasePrice || 0));
  const [invoiceNo, setInvoiceNo] = useState("");
  const [date, setDate] = useState("");
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Bank Transfer">("UPI");
  const [paymentStatus, setPaymentStatus] = useState<"pending" | "paid">(isDemo ? "paid" : "pending");
  const [formError, setFormError] = useState("");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isDemo ? "Add a demo purchase" : "Record a purchase"}
      description={isDemo ? "This demo form defaults supplier bills to paid." : "Record the supplier bill and received stock. Mark the bill paid only after you have paid it."}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const saved = onSave({
            supplierId,
            productId,
            qty: Math.max(1, Number(qty) || 1),
            unitCost: Math.max(0, Number(unitCost) || 0),
            invoiceNo: invoiceNo.trim() || "Nil",
            date,
            paymentMode,
            paymentStatus,
          });
          if (!saved) setFormError("Purchase could not be added. Verify the selected product, quantity, cost and date.");
        }}
      >
        {formError ? <p className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">{formError}</p> : null}
        <div>
          <label className={labelClass} htmlFor="purchase-supplier">
            Supplier (optional)
          </label>
          <select
            id="purchase-supplier"
            className={inputClass}
            value={supplierId}
            onChange={(event) => setSupplierId(event.target.value)}
          >
            <option value="">No supplier selected (optional)</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="purchase-product">
            Product
          </label>
          <select
            id="purchase-product"
            className={inputClass}
            value={productId}
            required
            onChange={(event) => {
              const next = products.find((product) => product.id === event.target.value);
              setProductId(event.target.value);
              if (next) setUnitCost(String(next.purchasePrice));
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
            <label className={labelClass} htmlFor="purchase-qty">
              Quantity
            </label>
            <input
              id="purchase-qty"
              type="number"
              min="1"
              required
              className={inputClass}
              value={qty}
              onChange={(event) => setQty(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="purchase-cost">
              Unit cost (₹)
            </label>
            <input
              id="purchase-cost"
              type="number"
              min="0"
              step="0.01"
              required
              className={inputClass}
              value={unitCost}
              onChange={(event) => setUnitCost(event.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="purchase-bill">
              Bill no.
            </label>
            <input
              id="purchase-bill"
              className={inputClass}
              value={invoiceNo}
              onChange={(event) => setInvoiceNo(event.target.value)}
              placeholder={isDemo ? "Optional in demo" : "Enter supplier invoice number"}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="purchase-date">
              Date
            </label>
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
        <div>
          <label className={labelClass} htmlFor="purchase-payment-status">
            Bill status
          </label>
          <select
            id="purchase-payment-status"
            className={inputClass}
            value={paymentStatus}
            onChange={(event) => setPaymentStatus(event.target.value as "pending" | "paid")}
          >
            <option value="pending">Unpaid / pending</option>
            <option value="paid">Paid</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="purchase-payment">
            Payment mode
          </label>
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
        <div className="rounded-lg bg-surface-container-low p-3 text-[12px] leading-5 text-on-surface-variant">
          Total:{" "}
          <strong className="text-on-surface">
            {formatINR((Number(qty) || 0) * (Number(unitCost) || 0))}
          </strong>
          {isDemo ? ". Demo only." : ". This entry will be saved to your Supabase workspace."}
        </div>
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={!products.length} className={primaryButtonClass}>
            Add purchase
          </button>
        </div>
      </form>
    </Modal>
  );
}
