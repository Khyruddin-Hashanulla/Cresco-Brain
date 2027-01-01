"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Barcode,
  Link2,
  PackageOpen,
  Boxes,
  CircleDollarSign,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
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
  Input,
  Label,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import {
  formatINR,
  formatDate,
  formatPercent,
  getStockForProduct,
  getMarketplaceSoldUnitsForProduct,
  getAverageRecordedUnitCost,
  latestPurchaseOrAdjustmentDate,
  productStockStatus,
} from "@/lib/accounting";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { PRODUCT_CATEGORIES } from "@/lib/types";
import type { Product, ProductCategory } from "@/lib/types";
import { MeeshoReturnInspections } from "@/components/meesho-return-inspections";

export default function ProductsPage() {
  const { state, createProduct, updateProduct, setProductStatus, recordInventoryAdjustment } = useDemo();
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockAdjustmentDate, setStockAdjustmentDate] = useState("");
  const [editingProduct, setEditingProduct] = useState<(typeof state.products)[number] | null>(null);
  const [pendingSellingPrice, setPendingSellingPrice] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [adjustmentSearch, setAdjustmentSearch] = useState("");
  const [adjustmentDirection, setAdjustmentDirection] = useState<"all" | "added" | "removed">("all");
  const [adjustmentPage, setAdjustmentPage] = useState(1);
  const [productSearch, setProductSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [gstFilter, setGstFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [movementProductId, setMovementProductId] = useState<string | null>(null);
  const [openingStock, setOpeningStock] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<"all" | ProductCategory>("all");

  /* eslint-disable react-hooks/set-state-in-effect -- URL intent is read once on mount to prefill the product form opened from the calculator. */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const add = params.get("add") === "1";
    const editId = params.get("edit");
    const sellParam = params.get("sell");
    const sell =
      sellParam !== null && Number.isFinite(Number(sellParam))
        ? Math.max(0, Number(sellParam))
        : null;
    if (!add && !editId) return;

    if (editId) {
      const target = state.products.find((product) => product.id === editId);
      if (!target) return;
      setEditingProduct(target);
      setPendingSellingPrice(sell);
      setProductModalOpen(true);
    } else {
      setEditingProduct(null);
      setPendingSellingPrice(sell);
      setProductModalOpen(true);
    }
    window.history.replaceState(null, "", "/products");
  }, [state.products]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!can(state.role, "view:products")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const defaultMinStock = state.workspace.settings?.pricing_defaults?.minStock ?? 0;
  const defaultGstRate = state.workspace.settings?.pricing_defaults?.gstPercent ?? 0;

  const rows = state.products.map((product) => {
    const current = getStockForProduct(state, product.id);
    const returnReceipts = state.inventoryAdjustments.filter((adjustment) =>
      adjustment.productId === product.id &&
      adjustment.quantityDelta > 0 &&
      (["Customer return resellable", "RTO return resellable", "Meesho return receipt"].includes(adjustment.reason)),
    );
    const returnReceiptReferences = new Set(returnReceipts.map((adjustment) => adjustment.notes?.match(/(?:^|Order )(.*?)(?:; inspection |$)/)?.[1]?.trim()).filter(Boolean));
    const creditNoteReturns = state.saleDocuments.reduce((total, document) => {
      if (document.type !== "credit_note" || document.status !== "issued" || document.stockReturnStatus !== "received") return total;
      if (document.orderId && returnReceiptReferences.has(document.orderId)) return total;
      return total + document.lines.filter((line) => line.productId === product.id).reduce((sum, line) => sum + line.qty, 0);
    }, 0);
    const returned = creditNoteReturns + returnReceipts.reduce((total, adjustment) => total + adjustment.quantityDelta, 0);
    const customerResellableReturned = state.orders.reduce((total, order) =>
      total + (order.productId === product.id && order.events.some((event) => event.status === "return_customer") && order.returnResellable === true && order.returnReceivedDate ? order.quantity : 0), 0);
    const customerNotResellableReturned = state.orders.reduce((total, order) =>
      total + (order.productId === product.id && order.events.some((event) => event.status === "return_customer") && order.returnResellable === false && order.returnReceivedDate ? order.quantity : 0), 0);
    const rtoReturned = state.orders.reduce((total, order) =>
      total + (order.productId === product.id && order.events.some((event) => event.status === "return_rto") && order.returnReceivedDate ? order.quantity : 0), 0);
    const returnReceiptUnits = returnReceipts.reduce((total, adjustment) => total + adjustment.quantityDelta, 0);
    const adjusted = state.inventoryAdjustments.reduce((total, adjustment) =>
      total + (adjustment.productId === product.id ? adjustment.quantityDelta : 0), 0) - returnReceiptUnits;
    return {
      product,
      current,
      status: productStockStatus(product, current),
      purchased: state.purchases.reduce(
        (total, purchase) =>
          total +
          purchase.lines
            .filter((line) => line.productId === product.id)
            .reduce((sum, line) => sum + line.qty, 0),
        0,
      ),
      sold: state.saleDocuments.reduce((total, document) => {
        if (document.type !== "invoice" || document.status !== "issued") return total;
        return (
          total +
          document.lines
            .filter((line) => line.productId === product.id)
            .reduce((sum, line) => sum + line.qty, 0)
        );
      }, 0) + getMarketplaceSoldUnitsForProduct(state, product.id),
      returned,
      customerResellableReturned,
      customerNotResellableReturned,
      rtoReturned,
      netSold: Math.max(0, state.saleDocuments.reduce((total, document) => {
        if (document.type !== "invoice" || document.status !== "issued") return total;
        return total + document.lines.filter((line) => line.productId === product.id).reduce((sum, line) => sum + line.qty, 0);
      }, 0) + getMarketplaceSoldUnitsForProduct(state, product.id) - returned),
      adjusted,
    };
  }).sort((a, b) => a.product.sku.localeCompare(b.product.sku, undefined, { numeric: true, sensitivity: "base" }));
  const query = productSearch.trim().toLocaleLowerCase();
  const filteredRows = rows.filter(({ product, status }) => {
    const matchesSearch = !query || `${product.name} ${product.sku} ${product.hsn} ${product.category}`.toLocaleLowerCase().includes(query);
    const matchesStock = stockFilter === "all" || (stockFilter === "archived"
      ? product.status !== "active"
      : product.status === "active" && status === stockFilter);
    return matchesSearch && matchesStock && (gstFilter === "all" || String(product.gstRate) === gstFilter)
      && (categoryFilter === "all" || product.category === categoryFilter);
  });
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const movementRow = rows.find(({ product }) => product.id === movementProductId);
  const gstRates = [...new Set(rows.map(({ product }) => product.gstRate))].sort((a, b) => a - b);
  const availableCategories = [...new Set<ProductCategory>([
    ...PRODUCT_CATEGORIES,
    ...state.products.map((product) => product.category),
  ])];

  const activeRows = rows.filter((row) => row.product.status === "active");
  const totalUnits = activeRows.reduce((total, row) => total + row.current, 0);
  const stockValue = activeRows.reduce(
    (total, row) => total + row.current * getAverageRecordedUnitCost(state, row.product.id),
    0,
  );
  const canManage = can(state.role, "manage:products");
  const adjustmentsAvailable = state.workspace.isDemo || state.inventoryAdjustmentsAvailable !== false;
  const normalizedAdjustmentSearch = adjustmentSearch.trim().toLocaleLowerCase();
  const displayAdjustmentReason = (adjustment: (typeof state.inventoryAdjustments)[number]) => {
    if (adjustment.reason !== "Customer return resellable") return adjustment.reason;
    const order = state.orders.find((item) => item.orderReference === adjustment.notes);
    return order?.events.some((event) => event.status === "return_rto")
      ? "RTO return resellable"
      : adjustment.reason;
  };
  const visibleAdjustments = [...state.inventoryAdjustments]
    .filter((adjustment) => {
      const productName = state.products.find((product) => product.id === adjustment.productId)?.name ?? "Archived product";
      const searchable = `${productName} ${displayAdjustmentReason(adjustment)} ${adjustment.notes ?? ""}`.toLocaleLowerCase();
      const matchesDirection = adjustmentDirection === "all"
        || (adjustmentDirection === "added" && adjustment.quantityDelta > 0)
        || (adjustmentDirection === "removed" && adjustment.quantityDelta < 0);
      return matchesDirection && (!normalizedAdjustmentSearch || searchable.includes(normalizedAdjustmentSearch));
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const adjustmentPageSize = 10;
  const adjustmentPageCount = Math.max(1, Math.ceil(visibleAdjustments.length / adjustmentPageSize));
  const currentAdjustmentPage = Math.min(adjustmentPage, adjustmentPageCount);
  const pageAdjustments = visibleAdjustments.slice(
    (currentAdjustmentPage - 1) * adjustmentPageSize,
    currentAdjustmentPage * adjustmentPageSize,
  );
  const adjustmentRangeStart = visibleAdjustments.length === 0 ? 0 : (currentAdjustmentPage - 1) * adjustmentPageSize + 1;
  const adjustmentRangeEnd = Math.min(currentAdjustmentPage * adjustmentPageSize, visibleAdjustments.length);

  return (
    <div className="products-workspace space-y-5">
      <PageHeader
        eyebrow="Catalog & live stock"
        title="Inventory & SKU catalog"
        description="Track stock levels, HSN codes, GST rates and marketplace SKU mappings."
        actions={canManage ? <div className="flex flex-wrap gap-2">
          <Link href="/imports" className={secondaryButtonClass}><Link2 className="size-4" aria-hidden /> Map SKUs</Link>
          <button type="button" className={secondaryButtonClass} disabled={activeRows.length === 0 || !adjustmentsAvailable} onClick={() => { setOpeningStock(true); setStockAdjustmentDate(new Date().toISOString().slice(0, 10)); setStockModalOpen(true); }}>
            <Boxes className="size-4" aria-hidden /> Opening stock
          </button>
          <button type="button" className={primaryButtonClass} onClick={() => { setEditingProduct(null); setPendingSellingPrice(null); setProductModalOpen(true); }}>
            <Plus className="size-4" aria-hidden /> Add product
          </button>
          <button type="button" className={secondaryButtonClass} disabled={activeRows.length === 0 || !adjustmentsAvailable} onClick={() => { setOpeningStock(false); setStockAdjustmentDate(new Date().toISOString().slice(0, 10)); setStockModalOpen(true); }}>Adjust stock</button>
        </div> : null}
      />

      {!state.workspace.isDemo && (state.role === "owner" || state.role === "staff") ? <MeeshoReturnInspections /> : null}
      {notice ? <div className="rounded-xl border border-success-container bg-success-container px-4 py-3 text-[12px] text-on-success-container" role="status">{notice}</div> : null}
      {!adjustmentsAvailable ? <div className="rounded-xl border border-warning-container bg-warning-container/40 px-4 py-3 text-[12px] leading-5 text-on-warning-container">Stock adjustments are temporarily disabled until database migration 0008 is applied. Purchases and sales remain available.</div> : null}

      <section className="product-stats grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Inventory summary">
        <StatCard label="Total products" value={`${rows.length} SKUs`} detail={`${activeRows.filter((r) => r.status === "In stock").length} in stock · ${activeRows.filter((r) => r.status === "Low stock").length} low · ${activeRows.filter((r) => r.status === "Out of stock").length} out · ${totalUnits} units on hand`} icon={Package} tone="primary" />
        <StatCard label="Inventory value" value={formatINR(stockValue)} detail="Recorded acquisition cost · GST treatment needs CA review" icon={CircleDollarSign} tone="neutral" />
        <StatCard label="Low-stock products" value={`${activeRows.filter((r) => r.status === "Low stock").length} products`} detail="At or below minimum stock level" icon={AlertTriangle} tone="warning" />
        <StatCard label="Out of stock" value={`${activeRows.filter((r) => r.status === "Out of stock").length} products`} detail="Reorder needed immediately" icon={PackageOpen} tone={activeRows.some((r) => r.status === "Out of stock") ? "error" : "success"} />
      </section>

      <Card>
        <CardHeader title="Product catalog" description="HSN, GST rate and buy price are defaults. Purchase bills record their own GST treatment; stock valuation uses recorded taxable cost. Returns are split by condition: resellable returns are restocked, non-resellable returns are not. Net stock out = sold − resellable returns." action={<Badge tone="primary">Product master</Badge>} />
        <div className="products-filters">
          <label className="products-search"><Search size={17} aria-hidden /><input aria-label="Search products" placeholder="Search product name, SKU, or HSN..." value={productSearch} onChange={(event) => { setProductSearch(event.target.value); setPage(1); }} /></label>
          <label>Stock <select value={stockFilter} onChange={(event) => { setStockFilter(event.target.value); setPage(1); }}><option value="all">All levels</option><option>In stock</option><option>Low stock</option><option>Out of stock</option><option value="archived">Archived</option></select></label>
          <label>GST <select value={gstFilter} onChange={(event) => { setGstFilter(event.target.value); setPage(1); }}><option value="all">All rates</option>{gstRates.map((rate) => <option key={rate} value={String(rate)}>{formatPercent(rate)}</option>)}</select></label>
          <label>Category <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value as typeof categoryFilter); setPage(1); }}><option value="all">All categories</option>{availableCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
        </div>
        <div className="overflow-x-auto">
          <table className="products-table">
            <thead><tr><th>Product & SKU</th><th>Buy / Sell</th><th>Available stock</th><th>Movements</th><th>Value</th><th>Marketplaces</th><th>Actions</th></tr></thead>
            <tbody>
              {pageRows.length === 0 ? <tr><td colSpan={7}>No products match. Change the filters{canManage ? " or add a product" : ""}.</td></tr> : pageRows.map(({ product, current, status, purchased, sold, netSold, customerResellableReturned, customerNotResellableReturned, rtoReturned, adjusted }) => (
                <tr key={product.id}>
                  <td><strong>{product.name}</strong><span className="products-detail font-mono">{product.sku} · HSN {product.hsn} · {formatPercent(product.gstRate)} GST</span><span className="products-detail">{product.category}</span></td>
                  <td>{formatINR(product.purchasePrice)} / {formatINR(product.sellingPrice)}<span className="products-detail">Min stock: {product.minStock}</span></td>
                  <td><span className={`products-status ${product.status !== "active" ? "archived" : status === "In stock" ? "in" : status === "Low stock" ? "low" : "out"}`}>{current} · {product.status !== "active" ? "Archived" : status}</span></td>
                  <td><span className="products-detail">Bought +{purchased} · Sold −{sold}</span><span className="products-detail">Customer returns: Resellable {customerResellableReturned} · Not resellable {customerNotResellableReturned}</span><span className="products-detail">RTO returned {rtoReturned}</span><span className="products-detail" title="Net stock out = sold units minus all resellable returns. Non-resellable returns are tracked but not restocked.">Net stock out {netSold} · Adjusted {adjusted > 0 ? "+" : ""}{adjusted}</span></td>
                  <td><strong>{formatINR(current * getAverageRecordedUnitCost(state, product.id))}</strong></td>
                  <td>
                    {product.listings.length ? (
                      <div className="flex min-w-[128px] flex-wrap gap-1.5">{product.listings.map((listing) => <Badge key={listing.platformSku} tone={listing.status === "active" ? "success" : "neutral"}>{listing.platform}</Badge>)}</div>
                    ) : (
                      <div className="flex min-w-0 flex-col items-start gap-2">
                        <span className="inline-flex items-center rounded-full bg-[#fff4db] px-2.5 py-1 text-[11px] font-semibold text-[#85500b]">No SKU mapped</span>
                        {canManage ? <Link href="/imports" className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[#08766e] hover:underline"><Link2 className="size-3.5 shrink-0" aria-hidden />Map marketplace SKU</Link> : <span className="text-[11px] text-[#526578]">Marketplace listing not linked</span>}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className={canManage ? "grid min-w-0 grid-cols-2 gap-2" : "grid min-w-0 grid-cols-1 gap-2"}>
                      <button type="button" className="inline-flex h-9 min-w-0 items-center justify-center rounded-lg border border-[#d7e0e8] bg-white px-2 text-xs font-semibold text-[#26465c] transition hover:border-[#9eb2c2] hover:bg-[#f5f8fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087c76]" onClick={() => setMovementProductId(product.id)}>Movements</button>
                      {canManage ? <>
                        <button type="button" aria-label={`Edit ${product.name}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#d7e0e8] bg-white px-3 text-xs font-semibold text-[#26465c] transition hover:border-[#9eb2c2] hover:bg-[#f5f8fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087c76]" onClick={() => { setEditingProduct(product); setPendingSellingPrice(null); setProductModalOpen(true); }}><Pencil className="size-3.5" aria-hidden />Edit</button>
                        <button type="button" className="col-span-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#d7e0e8] bg-[#f8fafc] px-3 text-xs font-semibold text-[#526578] transition hover:border-[#9eb2c2] hover:bg-[#f1f5f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087c76]" onClick={() => setProductStatus(product.id, product.status === "active" ? "inactive" : "active")}>{product.status === "active" ? <Archive className="size-3.5" aria-hidden /> : <RotateCcw className="size-3.5" aria-hidden />}{product.status === "active" ? "Archive product" : "Reactivate product"}</button>
                      </> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="products-pagination"><span>Showing {pageRows.length} of {filteredRows.length} products{filteredRows.length !== rows.length ? ` · ${rows.length} total` : ""}</span><div className="flex gap-2"><button className={secondaryButtonClass} disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button><button className={secondaryButtonClass} disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button></div></div>
      </Card>

      <Modal open={!!movementRow} title={`Stock movements · ${movementRow?.product.name ?? ""}`} description="Recorded quantities and stock adjustments for this product." onClose={() => setMovementProductId(null)} panelClassName="products-app-modal">
        {movementRow ? <div className="space-y-3 text-sm">
          <p>SKU {movementRow.product.sku} · On hand <strong>{movementRow.current}</strong></p>
          <p>Gross sold {movementRow.sold} · Customer returns: resellable {movementRow.customerResellableReturned}, not resellable {movementRow.customerNotResellableReturned} · RTO returned {movementRow.rtoReturned} · Net stock out {movementRow.netSold} · Adjusted {movementRow.adjusted}</p>
          <h3 className="font-semibold">Stock adjustments</h3>
          {state.inventoryAdjustments.filter((entry) => entry.productId === movementRow.product.id).sort((a, b) => b.date.localeCompare(a.date)).map((entry) => <p key={entry.id} className="border-b border-outline-variant py-2">{formatDate(entry.date)} · {entry.quantityDelta > 0 ? "+" : ""}{entry.quantityDelta} · {displayAdjustmentReason(entry)} · {formatINR(entry.unitCost)}{entry.notes ? ` · ${entry.notes}` : ""}</p>)}
          {!state.inventoryAdjustments.some((entry) => entry.productId === movementRow.product.id) ? <p>No stock adjustments recorded.</p> : null}
          <h3 className="font-semibold">Marketplace listings</h3>
          {movementRow.product.listings.map((listing) => <p key={listing.platformSku}>{listing.platform} · {listing.platformSku} · {listing.platformDescription} · {listing.status}</p>)}
          {!movementRow.product.listings.length ? <p>No marketplace listings mapped.</p> : null}
        </div> : null}
      </Modal>

      <Card>
        <CardHeader title="Stock adjustments" description="Opening quantities and physical corrections, with a dated reason." action={<Badge tone="secondary">{state.inventoryAdjustments.length} entries</Badge>} />
        {state.inventoryAdjustments.length > 0 ? <div className="flex flex-col gap-3 border-t border-outline-variant p-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:max-w-md">
            <Label htmlFor="adjustment-search">Search movements</Label>
            <div className="relative mt-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-on-surface-variant" aria-hidden /><Input id="adjustment-search" value={adjustmentSearch} onChange={(event) => { setAdjustmentSearch(event.target.value); setAdjustmentPage(1); }} placeholder="Product, reason or notes" className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 pl-9 text-[14px] text-on-surface shadow-none outline-none transition-colors placeholder:text-outline hover:border-outline focus:border-primary-container" /></div>
          </div>
          <div className="w-full sm:w-48"><Label htmlFor="adjustment-direction">Movement type</Label><select id="adjustment-direction" value={adjustmentDirection} onChange={(event) => { setAdjustmentDirection(event.target.value as typeof adjustmentDirection); setAdjustmentPage(1); }} className="mt-1 h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm"><option value="all">All movements</option><option value="added">Stock added</option><option value="removed">Stock removed</option></select></div>
        </div> : null}
        <div className="overflow-x-auto">
          <table className="stock-adjustments-table w-full min-w-[760px] text-left text-[13px]">
            <thead className="bg-surface-container-low text-[11px] uppercase tracking-[0.3px] text-on-surface-variant"><tr><th className="px-5 py-2.5">Date</th><th className="px-3 py-2.5">Product</th><th className="px-3 py-2.5 text-right">Change</th><th className="px-3 py-2.5 text-right">Unit cost</th><th className="px-3 py-2.5">Reason / notes</th></tr></thead>
            <tbody className="divide-y divide-outline-variant">
              {state.inventoryAdjustments.length === 0 ? <tr><td colSpan={5} className="px-5 py-7 text-center text-[12px] text-on-surface-variant">No stock adjustments recorded.{canManage ? " Use Adjust stock for opening balances and physical corrections." : ""}</td></tr> : visibleAdjustments.length === 0 ? <tr><td colSpan={5} className="px-5 py-7 text-center text-[12px] text-on-surface-variant">No movements match these filters. Clear the search or choose All movements.</td></tr> : pageAdjustments.map((adjustment) => <tr key={adjustment.id}><td className="px-5 py-3 text-on-surface-variant">{formatDate(adjustment.date)}</td><td className="px-3 py-3">{state.products.find((product) => product.id === adjustment.productId)?.name ?? "Archived product"}</td><td className={`px-3 py-3 text-right font-semibold tabular-nums ${adjustment.quantityDelta < 0 ? "text-error" : "text-success"}`}>{adjustment.quantityDelta > 0 ? "+" : ""}{adjustment.quantityDelta}</td><td className="px-3 py-3 text-right tabular-nums">{formatINR(adjustment.unitCost)}</td><td className="px-3 py-3">{displayAdjustmentReason(adjustment)}{adjustment.notes ? ` · ${adjustment.notes}` : ""}</td></tr>)}
            </tbody>
          </table>
        </div>
        {visibleAdjustments.length > 0 ? <div className="products-pagination"><span>Showing {adjustmentRangeStart}–{adjustmentRangeEnd} of {visibleAdjustments.length} entries</span><div className="flex gap-2"><button className={secondaryButtonClass} disabled={currentAdjustmentPage <= 1} onClick={() => setAdjustmentPage((current) => Math.max(1, current - 1))}>Previous</button><button className={secondaryButtonClass} disabled={currentAdjustmentPage >= adjustmentPageCount} onClick={() => setAdjustmentPage((current) => Math.min(adjustmentPageCount, current + 1))}>Next</button></div></div> : null}
      </Card>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <div id="marketplace-mappings" className="scroll-mt-20" />
          <CardHeader
            title="Marketplace listing mappings"
            description="Raw platform values are never overwritten when the master changes."
            action={<Badge tone="secondary">Mapping audit</Badge>}
          />
          <div className="divide-y divide-outline-variant">
            {state.products.every((product) => product.listings.length === 0) ? <p className="p-5 text-[12px] text-on-surface-variant">No marketplace SKU mappings have been added yet.</p> : null}
            {state.products.flatMap((product) =>
              product.listings.map((listing) => (
                <div key={`${product.id}-${listing.platformSku}`} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-mono text-[11px] text-on-surface">
                        <Barcode className="size-3.5 text-primary" aria-hidden />
                        {listing.platformSku}
                      </p>
                      <p className="mt-1 text-[12px] leading-5 text-on-surface-variant">
                        {listing.platformDescription}
                      </p>
                      <p className="mt-1 text-[11px] text-on-surface-variant">
                        → {product.sku} · {product.name}
                      </p>
                    </div>
                    <Badge tone={listing.status === "active" ? "success" : "neutral"}>
                      {listing.platform}
                    </Badge>
                  </div>
                </div>
              )),
            )}
          </div>
        </Card>

        {state.workspace.isDemo ? <Card className="border-warning-container bg-warning-container/40">
          <div className="p-5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-on-warning-container" aria-hidden />
              <h2 className="font-display text-[16px] font-semibold text-on-warning-container">
                HSN and mapping watchlist
              </h2>
            </div>
            <ul className="mt-2 space-y-2 text-[12px] leading-5 text-on-warning-container">
              <li>
                <strong>Electric Grinder:</strong> product master is 850940. Issued
                historical invoices under 761510 are preserved and flagged for CA.
              </li>
              <li>
                <strong>E&amp;G - P06:</strong> marketplace SKU does not match the
                internal P01 pattern. Treat it as a platform alias, not a SKU rename.
              </li>
              <li>
                <strong>7117 vs 711719:</strong> normalise to 711719 for reporting,
                but keep the raw alias.
              </li>
              <li>
                <strong>Pending returns:</strong> a credit note does not automatically
                add stock. Confirm physical receipt first.
              </li>
            </ul>
          </div>
        </Card> : <Card><div className="p-5"><h2 className="font-display text-[16px] font-semibold text-on-surface">Product setup</h2><p className="mt-2 text-[12px] leading-5 text-on-surface-variant">Add your product master with the HSN, GST rate, buying price and selling price from your books. Confirm tax classifications with your CA before filing.</p></div></Card>}
      </section>

      <ProductModal
        key={`${editingProduct?.id ?? "new"}-${pendingSellingPrice ?? ""}-${defaultMinStock}-${defaultGstRate}-${productModalOpen ? "open" : "closed"}`}
        open={productModalOpen}
        product={editingProduct}
        initialSellingPrice={pendingSellingPrice}
        initialMinStock={defaultMinStock}
        initialGstRate={defaultGstRate}
        onClose={() => {
          setProductModalOpen(false);
          setEditingProduct(null);
          setPendingSellingPrice(null);
        }}
        onSave={(input) => {
          const saved = editingProduct ? updateProduct(editingProduct.id, input) : createProduct(input);
          if (!saved) return false;
          setProductModalOpen(false);
          setEditingProduct(null);
          setPendingSellingPrice(null);
          setNotice("Product saved to your workspace.");
          return true;
        }}
      />
      <StockAdjustmentModal
        key={`${stockAdjustmentDate}-${openingStock}-${stockModalOpen}-${activeRows.map((row) => row.product.id).join(",")}`}
        openingStock={openingStock}
        open={stockModalOpen}
        initialDate={stockAdjustmentDate}
        products={activeRows.map((row) => row.product)}
        state={state}
        onClose={() => setStockModalOpen(false)}
        onSave={(input) => {
          const saved = recordInventoryAdjustment(input);
          if (!saved) return false;
          setStockModalOpen(false);
          setNotice("Stock adjustment recorded and added to the movement history.");
          return true;
        }}
      />
    </div>
  );
}

function StockAdjustmentModal({
  openingStock,
  open,
  products,
  state,
  initialDate,
  onClose,
  onSave,
}: {
  openingStock: boolean;
  open: boolean;
  products: Product[];
  state: Parameters<typeof latestPurchaseOrAdjustmentDate>[0];
  initialDate: string;
  onClose: () => void;
  onSave: (input: { productId: string; date: string; quantityDelta: number; unitCost: number; reason: string; notes?: string }) => boolean;
}) {
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [date, setDate] = useState(initialDate);
  const [quantity, setQuantity] = useState("");
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [unitCost, setUnitCost] = useState("");
  const [reason, setReason] = useState(openingStock ? "Opening stock" : "Physical count correction");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const latestRecordedDate = latestPurchaseOrAdjustmentDate(state, productId);
  const dateBeforeRecordedMovement = Boolean(latestRecordedDate && date && date < latestRecordedDate);

  return <Modal open={open} title={openingStock ? "Opening stock" : "Adjust stock"} description="Record opening stock or a physical correction. Purchases and sales should be recorded in their own registers." onClose={onClose} panelClassName="products-app-modal">
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      setError("");
      const qty = Number(quantity);
      const cost = Number(unitCost);
      if (!productId || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0 || reason.trim().length < 3) {
        setError("Choose a product, enter a quantity greater than zero and a valid cost, and give the adjustment a reason.");
        return;
      }
      if (dateBeforeRecordedMovement) {
        setError(`The date cannot be before this product's latest purchase or stock adjustment (${formatDate(latestRecordedDate!)}). Check the effective date.`);
        return;
      }
      const quantityDelta = direction === "remove" ? -qty : qty;
      if (!onSave({ productId, date, quantityDelta, unitCost: cost, reason: reason.trim(), notes: notes.trim() || undefined })) {
        setError(direction === "remove" ? "Could not remove that quantity. Check the date, cost, and current stock." : "Could not add that quantity. Check the date and cost.");
      }
    }}>
      {error ? <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800" role="alert">{error}</p> : null}
      <div><Label htmlFor="adjust-product">Product</Label><select id="adjust-product" className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" value={productId} onChange={(event) => setProductId(event.target.value)} required>{products.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}</select></div>
      <div className="grid grid-cols-2 gap-3">
        <div><Label htmlFor="adjust-date">Effective date</Label><Input id="adjust-date" type="date" min={latestRecordedDate ?? undefined} value={date} onChange={(event) => { setDate(event.target.value); setError(""); }} required />{latestRecordedDate ? <p className="mt-1 text-[11px] leading-4 text-on-surface-variant">Must be on or after the latest recorded purchase or adjustment: {formatDate(latestRecordedDate)}.</p> : null}</div>
        <div><Label htmlFor="adjust-qty">Quantity</Label><Input id="adjust-qty" type="number" min="0.001" step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></div>
        <div><Label htmlFor="adjust-direction">Stock movement</Label><select id="adjust-direction" className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" value={direction} onChange={(event) => setDirection(event.target.value as "add" | "remove")}><option value="add">Add stock</option><option value="remove">Remove stock</option></select></div>
        <div><Label htmlFor="adjust-cost">Unit cost (₹)</Label><Input id="adjust-cost" type="number" min="0" step="0.01" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} required /></div>
        <div><Label htmlFor="adjust-reason">Reason</Label><select id="adjust-reason" className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm" value={reason} onChange={(event) => { const nextReason = event.target.value; setReason(nextReason); if (nextReason === "Damage or loss") setDirection("remove"); else if (nextReason === "Opening stock" || nextReason === "Found stock") setDirection("add"); }}><option>Opening stock</option><option>Physical count correction</option><option>Damage or loss</option><option>Found stock</option><option>Other</option></select></div>
      </div>
      <div><Label htmlFor="adjust-notes">Notes</Label><Input id="adjust-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Add supporting detail" /></div>
      <p className="text-[11px] leading-5 text-on-surface-variant">Choose Add stock or Remove stock, then enter the quantity as a positive number. Damage or loss selects Remove stock automatically. Stock cannot be reduced below zero. For adjustments without a supplier invoice, explain the source here.</p>
      <div className="flex justify-end gap-2 border-t border-outline-variant pt-3"><button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button><button type="submit" className={primaryButtonClass}>Save adjustment</button></div>
    </form>
  </Modal>;
}

function ProductModal({
  open,
  product,
  initialSellingPrice,
  initialMinStock,
  initialGstRate,
  onClose,
  onSave,
}: {
  open: boolean;
  product: Product | null;
  initialSellingPrice?: number | null;
  initialMinStock: number;
  initialGstRate: number;
  onClose: () => void;
  onSave: (input: {
    sku: string;
    name: string;
    category: ProductCategory;
    hsn: string;
    gstRate: number;
    purchasePrice: number;
    sellingPrice: number;
    minStock: number;
  }) => boolean;
}) {
  const [sku, setSku] = useState(product?.sku ?? "");
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState<ProductCategory>(product?.category ?? "Other");
  const [hsn, setHsn] = useState(product?.hsn ?? "");
  const [gstRate, setGstRate] = useState(String(product ? product.gstRate * 100 : initialGstRate));
  const [purchasePrice, setPurchasePrice] = useState(String(product?.purchasePrice ?? 0));
  const [sellingPrice, setSellingPrice] = useState(
    String(initialSellingPrice ?? product?.sellingPrice ?? 0),
  );
  const [minStock, setMinStock] = useState(String(product?.minStock ?? initialMinStock));
  const [error, setError] = useState("");

  return (
    <Modal open={open} title={product ? "Edit product" : "Add product"} description="Enter the product master details used by your ledger. Historical invoice lines keep their original values." onClose={onClose} panelClassName="products-app-modal">
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        setError("");
        const rate = Number(gstRate);
        const buy = Number(purchasePrice);
        const sell = Number(sellingPrice);
        const minimum = Number(minStock);
        if (!sku.trim() || !name.trim() || !hsn.trim() || !Number.isFinite(rate) || rate < 0 || rate > 100 || [buy, sell, minimum].some((value) => !Number.isFinite(value) || value < 0)) {
          setError("Check the SKU, product details, GST rate and non-negative prices/stock.");
          return;
        }
        if (!onSave({ sku, name, category, hsn, gstRate: rate, purchasePrice: buy, sellingPrice: sell, minStock: minimum })) {
          setError("That SKU already exists in this workspace.");
          return;
        }
        setSku(""); setName(""); setCategory("Other"); setHsn(""); setGstRate("0");
        setPurchasePrice("0"); setSellingPrice("0"); setMinStock(String(initialMinStock));
      }}>
        {error ? <p className="rounded-lg bg-red-500/10 p-3 text-[12px] text-red-600" role="alert">{error}</p> : null}
        <div className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-2">
          <div><Label htmlFor="product-sku">SKU</Label><Input id="product-sku" value={sku} onChange={(event) => setSku(event.target.value)} required /></div>
          <div><Label htmlFor="product-category">Category</Label><select id="product-category" value={category} onChange={(event) => setCategory(event.target.value as ProductCategory)} className="h-10 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm">{[...new Set<ProductCategory>([...PRODUCT_CATEGORIES, ...(product ? [product.category] : [])])].map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
          <div className="sm:col-span-2"><Label htmlFor="product-name">Product name</Label><Input id="product-name" value={name} onChange={(event) => setName(event.target.value)} required /></div>
          <div><Label htmlFor="product-hsn">HSN</Label><Input id="product-hsn" value={hsn} onChange={(event) => setHsn(event.target.value)} required /></div>
          <div><Label htmlFor="product-gst">Default GST rate (%)</Label><Input id="product-gst" type="number" min="0" max="100" step="0.01" value={gstRate} onChange={(event) => setGstRate(event.target.value)} required /></div>
          <div><Label htmlFor="product-buy">Default buy price before GST (₹)</Label><Input id="product-buy" type="number" min="0" step="0.01" value={purchasePrice} onChange={(event) => setPurchasePrice(event.target.value)} required /></div>
          <div><Label htmlFor="product-sell">Sell price (₹)</Label><Input id="product-sell" type="number" min="0" step="0.01" value={sellingPrice} onChange={(event) => setSellingPrice(event.target.value)} required /></div>
          <div className="sm:col-span-1"><Label htmlFor="product-min-stock">Min stock</Label><Input id="product-min-stock" type="number" min="0" step="0.001" value={minStock} onChange={(event) => setMinStock(event.target.value)} required /></div>
        </div>
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryButtonClass}>Save product</button>
        </div>
      </form>
    </Modal>
  );
}
