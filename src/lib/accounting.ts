import type {
  DemoState,
  Expense,
  Product,
  Purchase,
  PurchaseBillStatus,
  PurchaseLine,
  PurchasePayment,
  SaleCharge,
  SaleDocument,
  SaleLine,
  TaxType,
} from "./types";

export function round2(value: number) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function sum(values: number[]) {
  return round2(values.reduce((total, value) => total + Number(value || 0), 0));
}

export function calculatePurchaseLine(input: {
  qty: number;
  unitPrice: number;
  gstRate: number;
  gstTreatment: "added" | "included" | "none";
}) {
  const enteredTotal = round2(input.qty * input.unitPrice);
  const rate = input.gstTreatment === "none" ? 0 : input.gstRate;
  const taxable = input.gstTreatment === "included"
    ? round2(enteredTotal / (1 + rate))
    : enteredTotal;
  const gstAmount = input.gstTreatment === "added"
    ? round2(taxable * rate)
    : round2(enteredTotal - taxable);
  const total = input.gstTreatment === "added"
    ? round2(taxable + gstAmount)
    : enteredTotal;
  return {
    taxable,
    gstAmount,
    total,
    unitCost: input.qty > 0 ? taxable / input.qty : 0,
  };
}

export function splitInclusive(
  gross: number,
  discount: number,
  taxRate: number,
  taxType: TaxType,
) {
  const net = round2(Number(gross || 0) - Number(discount || 0));
  const taxable = round2(net / (1 + Number(taxRate || 0)));
  const tax = round2(net - taxable);

  if (taxType === "exempt") {
    return { taxable: net, cgst: 0, sgst: 0, igst: 0, tax: 0, total: net };
  }

  if (taxType === "cgst_sgst") {
    const cgst = round2(tax / 2);
    const sgst = round2(tax - cgst);
    return { taxable, cgst, sgst, igst: 0, tax, total: net };
  }

  return { taxable, cgst: 0, sgst: 0, igst: tax, tax, total: net };
}

export function makeSaleLine(input: {
  id: string;
  product: Product;
  description?: string;
  hsn?: string;
  qty: number;
  gross: number;
  lineGross?: number;
  discount?: number;
  taxType: TaxType;
}): SaleLine {
  const lineGross = input.lineGross ?? input.qty * input.gross;
  const split = splitInclusive(
    lineGross,
    input.discount || 0,
    input.product.gstRate,
    input.taxType,
  );

  return {
    id: input.id,
    productId: input.product.id,
    description: input.description?.trim() || input.product.name,
    hsn: input.hsn?.trim() || input.product.hsn,
    qty: input.qty,
    gross: round2(lineGross),
    discount: round2(input.discount || 0),
    taxRate: input.product.gstRate,
    ...split,
  };
}

export function makeSaleCharge(input: {
  id: string;
  label: string;
  hsn: string;
  gross: number;
  taxRate: number;
  taxType: TaxType;
}): SaleCharge {
  const split = splitInclusive(input.gross, 0, input.taxRate, input.taxType);

  return {
    id: input.id,
    label: input.label,
    hsn: input.hsn,
    gross: round2(input.gross),
    taxRate: input.taxRate,
    ...split,
  };
}

export function documentTotals(document: SaleDocument) {
  const lines = document.lines.reduce(
    (totals, line) => ({
      gross: totals.gross + line.gross,
      discount: totals.discount + line.discount,
      taxable: totals.taxable + line.taxable,
      cgst: totals.cgst + line.cgst,
      sgst: totals.sgst + line.sgst,
      igst: totals.igst + line.igst,
      total: totals.total + line.total,
    }),
    { gross: 0, discount: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 },
  );

  const charges = document.charges.reduce(
    (totals, charge) => ({
      gross: totals.gross + charge.gross,
      discount: totals.discount,
      taxable: totals.taxable + charge.taxable,
      cgst: totals.cgst + charge.cgst,
      sgst: totals.sgst + charge.sgst,
      igst: totals.igst + charge.igst,
      total: totals.total + charge.total,
    }),
    { gross: 0, discount: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 },
  );

  return {
    gross: round2(lines.gross + charges.gross),
    discount: round2(lines.discount),
    taxable: round2(lines.taxable + charges.taxable),
    cgst: round2(lines.cgst + charges.cgst),
    sgst: round2(lines.sgst + charges.sgst),
    igst: round2(lines.igst + charges.igst),
    tax: round2(lines.cgst + lines.sgst + lines.igst + charges.cgst + charges.sgst + charges.igst),
    total: round2(lines.total + charges.total),
  };
}

export function purchaseTotal(purchase: Purchase) {
  return sum(purchase.lines.map((line) => line.total));
}

export function purchaseLineTaxable(line: PurchaseLine) {
  return round2(line.taxable ?? line.qty * line.unitCost);
}

export function purchaseLineGst(line: PurchaseLine) {
  return round2(line.gstAmount ?? 0);
}

export function purchaseTaxable(purchase: Purchase) {
  return sum(purchase.lines.map(purchaseLineTaxable));
}

export function purchaseGst(purchase: Purchase) {
  return sum(purchase.lines.map(purchaseLineGst));
}

export function purchaseLegacyPaid(purchase: Purchase) {
  return round2(purchase.legacyPaidAmount ?? 0);
}

export function postedPurchasePayments(state: DemoState, purchaseId: string): PurchasePayment[] {
  return state.purchasePayments.filter(
    (payment) => payment.purchaseId === purchaseId && payment.status === "posted",
  );
}

export function purchasePaid(state: DemoState, purchase: Purchase) {
  return round2(
    purchaseLegacyPaid(purchase) +
      sum(postedPurchasePayments(state, purchase.id).map((payment) => payment.amount)),
  );
}

export function purchaseOutstanding(state: DemoState, purchase: Purchase) {
  return Math.max(0, round2(purchaseTotal(purchase) - purchasePaid(state, purchase)));
}

export function purchaseBillStatus(
  state: DemoState,
  purchase: Purchase,
): PurchaseBillStatus {
  const paid = purchasePaid(state, purchase);
  const total = purchaseTotal(purchase);
  if (paid <= 0) return "pending";
  if (total <= 0 || paid >= total) return "paid";
  return "partial";
}

export function purchasePaymentFits(state: DemoState, purchase: Purchase, amount: number) {
  return (
    Number.isFinite(amount) &&
    amount > 0 &&
    amount <= purchaseOutstanding(state, purchase) + 0.001
  );
}

export function supplierLedger(state: DemoState, supplierId: string) {
  const purchases = state.purchases.filter((purchase) => purchase.supplierId === supplierId);
  const purchaseIds = new Set(purchases.map((purchase) => purchase.id));
  const total = sum(purchases.map(purchaseTotal));
  const paid = sum(purchases.map((purchase) => purchasePaid(state, purchase)));
  const payments = state.purchasePayments
    .filter((payment) => purchaseIds.has(payment.purchaseId))
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

  return {
    purchases,
    payments,
    total,
    paid,
    outstanding: round2(total - paid),
  };
}

export function getProduct(state: DemoState, productId: string) {
  return state.products.find((product) => product.id === productId);
}

export function getSupplier(state: DemoState, supplierId: string) {
  return state.suppliers.find((supplier) => supplier.id === supplierId);
}

function hasLifecycleOrderShipped(order: DemoState["orders"][number]) {
  return order.status !== "ordered" && order.status !== "cancelled" || Boolean(order.shippedDate) || order.events.some((event) => event.status === "shipped");
}

function orderReferenceKey(platform: string, reference: string) {
  return JSON.stringify([platform, reference.trim().toLowerCase()]);
}

export function getMarketplaceSoldUnitsForProduct(state: DemoState, productId: string) {
  const invoiced = new Set(state.saleDocuments
    .filter(d => d.type === "invoice" && d.status === "issued" && d.orderId.trim())
    .map(d => orderReferenceKey(d.platform, d.orderId)));
  return state.orders.reduce((total, order) => {
    if (order.productId !== productId || !hasLifecycleOrderShipped(order) ||
      (order.orderReference.trim() && invoiced.has(orderReferenceKey(order.platform, order.orderReference)))) return total;
    return total + order.quantity;
  }, 0);
}

export function getStockForProduct(state: DemoState, productId: string) {
  const purchased = state.purchases.reduce(
    (total, purchase) =>
      total +
      purchase.lines
        .filter((line) => line.productId === productId)
        .reduce((lineTotal, line) => lineTotal + line.qty, 0),
    0,
  );

  const sold = state.saleDocuments.reduce((docTotal, document) => {
    if (document.type === "invoice" && document.status === "issued") {
      return (
        docTotal +
        document.lines
          .filter((line) => line.productId === productId)
          .reduce((lineTotal, line) => lineTotal + line.qty, 0)
      );
    }

    if (
      document.type === "credit_note" &&
      document.status === "issued" &&
      document.stockReturnStatus === "received"
    ) {
      return (
        docTotal -
        document.lines
          .filter((line) => line.productId === productId)
          .reduce((lineTotal, line) => lineTotal + line.qty, 0)
      );
    }

    return docTotal;
  }, 0);

  // Marketplace orders consume stock once shipped. An issued invoice for the
  // same platform order already contributes the sale above, so do not count it twice.
  const marketplaceSold = getMarketplaceSoldUnitsForProduct(state, productId);

  const adjusted = (state.inventoryAdjustments ?? []).reduce(
    (total, adjustment) => total + (adjustment.productId === productId ? adjustment.quantityDelta : 0),
    0,
  );
  return purchased - sold - marketplaceSold + adjusted;
}

export function latestPurchaseOrAdjustmentDate(state: DemoState, productId: string) {
  const dates = [
    ...state.purchases
      .filter((purchase) => purchase.lines.some((line) => line.productId === productId))
      .map((purchase) => purchase.date),
    ...(state.inventoryAdjustments ?? [])
      .filter((adjustment) => adjustment.productId === productId)
      .map((adjustment) => adjustment.date),
  ].filter(isValidIsoDate);
  return dates.length ? dates.reduce((latest, date) => date > latest ? date : latest) : null;
}

function stockBalances(state: DemoState) {
  const balances = new Map<string, number>();
  const add = (id: string, quantity: number) => balances.set(id, (balances.get(id) ?? 0) + quantity);
  for (const purchase of state.purchases) for (const line of purchase.lines) add(line.productId, line.qty);
  const invoiced = new Set<string>();
  for (const document of state.saleDocuments) {
    if (document.status !== "issued") continue;
    if (document.type === "invoice") {
      if (document.orderId.trim()) invoiced.add(orderReferenceKey(document.platform, document.orderId));
      for (const line of document.lines) add(line.productId, -line.qty);
    } else if (document.stockReturnStatus === "received") {
      for (const line of document.lines) add(line.productId, line.qty);
    }
  }
  for (const order of state.orders) {
    if (hasLifecycleOrderShipped(order) &&
      (!order.orderReference.trim() || !invoiced.has(orderReferenceKey(order.platform, order.orderReference)))) {
      add(order.productId, -order.quantity);
    }
  }
  for (const adjustment of state.inventoryAdjustments ?? []) add(adjustment.productId, adjustment.quantityDelta);
  return balances;
}

export function getAverageRecordedUnitCost(state: DemoState, productId: string, asOfDate?: string) {
  const eligiblePurchases = state.purchases.filter((purchase) => !asOfDate || purchase.date <= asOfDate);
  const purchaseLines = eligiblePurchases.flatMap((purchase) => purchase.lines)
    .filter((line) => line.productId === productId);
  const positiveAdjustments = (state.inventoryAdjustments ?? [])
    .filter((adjustment) => adjustment.productId === productId && adjustment.quantityDelta > 0 && (!asOfDate || adjustment.date <= asOfDate));
  const qty = purchaseLines.reduce((sum, line) => sum + line.qty, 0) +
    positiveAdjustments.reduce((sum, adjustment) => sum + adjustment.quantityDelta, 0);
  if (qty <= 0) return state.products.find((product) => product.id === productId)?.purchasePrice ?? 0;
  const value = purchaseLines.reduce((sum, line) => sum + purchaseLineTaxable(line), 0) +
    positiveAdjustments.reduce((sum, adjustment) => sum + adjustment.quantityDelta * adjustment.unitCost, 0);
  return round2(value / qty);
}

export function productStockStatus(product: Product, current: number) {
  if (current <= 0) return "Out of stock" as const;
  if (current <= product.minStock) return "Low stock" as const;
  return "In stock" as const;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-\d{2}$/;

export function isValidIsoDate(value: string) {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function monthBounds(period: string) {
  if (!ISO_MONTH.test(period)) return null;
  const [year, month] = period.split("-").map(Number);
  if (!year || month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    period,
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
}

export function financialQuarterBounds(dateOrMonth: string) {
  const monthValue = dateOrMonth.slice(0, 7);
  const [year, month] = monthValue.split("-").map(Number);
  if (!year || !month || month < 1 || month > 12) return null;

  const quarter = month >= 4 ? Math.floor((month - 4) / 3) + 1 : 4;
  const fromMonth = quarter === 4 ? 1 : 4 + (quarter - 1) * 3;
  const fromYear = year;
  const toMonth = fromMonth + 2;
  const toYear = toMonth > 12 ? fromYear + 1 : fromYear;
  const lastDay = new Date(Date.UTC(toYear, toMonth, 0)).getUTCDate();
  const financialYearStart = quarter === 4 ? year - 1 : year;
  const label = `Q${quarter} FY${financialYearStart}-${String(financialYearStart + 1).slice(-2)}`;

  return {
    quarter,
    label,
    from: `${fromYear}-${String(fromMonth).padStart(2, "0")}-01`,
    to: `${toYear}-${String(toMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function isDateInPeriod(date: string, from: string, to: string) {
  if (!isValidIsoDate(date)) return false;
  const lower = isValidIsoDate(from) ? from : ISO_MONTH.test(from) ? monthBounds(from)?.from : undefined;
  const upper = isValidIsoDate(to) ? to : ISO_MONTH.test(to) ? monthBounds(to)?.to : undefined;
  if (!lower || !upper || lower > upper) return false;
  return date >= lower && date <= upper;
}

export function periodFromDate(date: string) {
  return date.slice(0, 7);
}

export function activityDates(state: DemoState) {
  return [
    ...state.saleDocuments.flatMap((document) => [document.documentDate, document.stockReturnDate ?? "", document.refundDate ?? ""]),
    ...state.purchases.map((purchase) => purchase.date),
    ...(state.purchasePayments ?? []).map((payment) => payment.paymentDate),
    ...state.expenses.flatMap((expense) => [expense.date, expense.paymentDate ?? ""]),
    ...(state.payoutChecks ?? []).map((check) => check.periodEnd),
    ...(state.inventoryAdjustments ?? []).map((adjustment) => adjustment.date),
    ...state.orders.flatMap((order) => [order.orderDate, order.paidDate ?? "", order.returnReceivedDate ?? "", order.refundDate ?? "", ...(order.events ?? []).map((event) => event.eventDate)]),
  ]
    .filter(isValidIsoDate)
    .sort();
}

export function latestActivityMonth(state: DemoState) {
  const dates = activityDates(state);
  if (dates.length === 0) return periodFromDate(state.workspace.periodStart);
  return periodFromDate(dates[dates.length - 1]);
}

export function latestActivityDate(state: DemoState) {
  const dates = activityDates(state);
  return dates[dates.length - 1] ?? state.workspace.periodStart;
}

export function marketplaceCashReceipts(state: DemoState, from: string, to: string) {
  const covered = new Set<string>();
  const orders = new Map(state.orders.map((order) => [order.id, order]));
  let checked = 0;
  let unchecked = 0;
  let incompleteChecks = 0;
  let missingReceipts = 0;
  for (const check of [...(state.payoutChecks ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) {
    const ids = [...new Set(check.orderIds)];
    const valid = ids.length > 0 && isValidIsoDate(check.periodEnd) && Number.isFinite(check.actualTotal) && check.actualTotal >= 0 &&
      ids.every((id) => {
        const order = orders.get(id);
        return order && order.platform === check.platform && order.paidDate && isValidIsoDate(order.paidDate) && !covered.has(id);
      });
    if (!valid) {
      if (isDateInPeriod(check.periodEnd, from, to)) incompleteChecks += 1;
      continue;
    }
    ids.forEach((id) => covered.add(id));
    if (isDateInPeriod(check.periodEnd, from, to)) checked += check.actualTotal;
  }
  for (const order of state.orders) {
    if (covered.has(order.id) || !order.paidDate || !isDateInPeriod(order.paidDate, from, to)) continue;
    if (order.receivedAmount != null && Number.isFinite(order.receivedAmount) && order.receivedAmount >= 0) unchecked += order.receivedAmount;
    else missingReceipts += 1;
  }
  return { checked: round2(checked), unchecked: round2(unchecked), total: round2(checked + unchecked), covered, incompleteChecks, missingReceipts };
}

function orderRefunds(state: DemoState, from: string, to: string) {
  return sum(state.orders.filter((order) => order.refundDate && isDateInPeriod(order.refundDate, from, to) &&
    order.refundAmount != null && Number.isFinite(order.refundAmount) && order.refundAmount > 0 &&
    !state.saleDocuments.some((document) => document.type === "credit_note" && document.status === "issued" && document.paymentStatus === "refunded" &&
      (document.id === order.creditNoteId || (document.platform === order.platform && document.orderId.trim().toLowerCase() === order.orderReference.trim().toLowerCase()))),
  ).map((order) => order.refundAmount ?? 0));
}

export function marketplaceRefunds(state: DemoState, from: string, to: string) {
  const linkedIds = new Set(state.orders.map((order) => order.creditNoteId).filter(Boolean));
  const documentRefunds = sum(state.saleDocuments.filter((document) => document.type === "credit_note" && document.status === "issued" &&
    document.paymentStatus === "refunded" && isDateInPeriod(document.refundDate ?? document.documentDate, from, to) &&
    (linkedIds.has(document.id) || state.orders.some((order) => order.platform === document.platform &&
      order.orderReference.trim().toLowerCase() === document.orderId.trim().toLowerCase() && Boolean(order.orderReference.trim()))),
  ).map((document) => documentTotals(document).total));
  return round2(documentRefunds + orderRefunds(state, from, to));
}

export function expenseCashDate(expense: Expense) {
  return expense.includeInCashFlow ? expense.paymentDate ?? expense.date : undefined;
}

export function computeCashPosition(state: DemoState, through = latestActivityDate(state)) {
  const documents = state.saleDocuments.filter(
    (document) => document.status === "issued" && isValidIsoDate(document.documentDate) && document.documentDate <= through,
  );
  const invoices = documents.filter((document) => document.type === "invoice");
  const marketplace = marketplaceCashReceipts(state, "0001-01-01", through);
  const receivedReferences = new Set(state.orders
    .filter(order => marketplace.covered.has(order.id) ||
      (order.paidDate && isValidIsoDate(order.paidDate) && order.receivedAmount != null))
    .filter(order => order.orderReference.trim())
    .map(order => orderReferenceKey(order.platform, order.orderReference)));
  const invoiceCash = sum(invoices
    .filter(document => document.paymentStatus === "paid" &&
      (!document.orderId.trim() || !receivedReferences.has(orderReferenceKey(document.platform, document.orderId))))
    .map(document => documentTotals(document).total));
  const cashIn = round2(invoiceCash + marketplace.total);
  const cashAdditions = sum((state.workspace.settings?.cash_additions ?? [])
    .filter((addition) => isValidIsoDate(addition.date) && addition.date <= through)
    .map((addition) => addition.amount));
  const documentRefunds = sum(
    state.saleDocuments
      .filter((document) => document.type === "credit_note" && document.status === "issued" && document.paymentStatus === "refunded" &&
        isDateInPeriod(document.refundDate ?? document.documentDate, "0001-01-01", through))
      .map((document) => documentTotals(document).total),
  );
  const refunds = round2(documentRefunds + orderRefunds(state, "0001-01-01", through));
  const paidByPurchase = new Map<string, number>();
  for (const payment of state.purchasePayments ?? []) {
    if (payment.status === "posted" && isValidIsoDate(payment.paymentDate) && payment.paymentDate <= through) {
      paidByPurchase.set(payment.purchaseId, (paidByPurchase.get(payment.purchaseId) ?? 0) + payment.amount);
    }
  }
  const cashPurchases = sum(state.purchases.map(purchase => round2(
    (isValidIsoDate(purchase.date) && purchase.date <= through ? purchaseLegacyPaid(purchase) : 0) +
    (paidByPurchase.get(purchase.id) ?? 0),
  )));
  const expenses = sum(
    state.expenses
      .filter((expense) => isValidIsoDate(expense.date) && expense.date <= through)
      .map((expense) => expense.amount),
  );
  const cashExpenses = sum(
    state.expenses
      .filter((expense) => {
        const date = expenseCashDate(expense);
        return date && isValidIsoDate(date) && date <= through;
      })
      .map((expense) => expense.amount),
  );
  const openingCash = state.workspace.settings?.pricing_defaults?.openingCash ?? state.workspace.capital;

  return {
    openingCash,
    cashIn: round2(cashIn + cashAdditions),
    cashAdditions,
    invoiceCash,
    marketplaceCash: marketplace.total,
    incompletePayoutChecks: marketplace.incompleteChecks,
    missingMarketplaceReceipts: marketplace.missingReceipts,
    refunds,
    cashPurchases,
    expenses,
    cashExpenses,
    closingCash: round2(openingCash + cashIn + cashAdditions - refunds - cashPurchases - cashExpenses),
  };
}

export function formatINR(value: number) {
  const numeric = Number(value || 0);
  const sign = numeric < 0 ? "-" : "";
  return `${sign}₹${Math.abs(numeric).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value: number) {
  return Number(value || 0).toLocaleString("en-IN");
}

export function formatPercent(value: number) {
  return `${(Number(value || 0) * 100).toFixed(2)}%`;
}

export function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatMonth(value: string) {
  if (!value) return "—";
  const date = new Date(`${value}-01T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function paidOrderSales(state: DemoState, from: string, to: string, unitCost: (id: string, date?: string) => number) {
  const reference = (value: string) => value.trim().toLowerCase();
  const keyFor = (platform: string, value: string) => `${platform}:${reference(value)}`;
  const issuedDocuments = state.saleDocuments.filter((document) => document.status === "issued");
  const invoicesByReference = new Map(
    issuedDocuments.filter((document) => document.type === "invoice" && document.orderId.trim())
      .map((document) => [keyFor(document.platform, document.orderId), document]),
  );
  const creditedReferences = new Set(
    issuedDocuments.filter((document) => document.type === "credit_note").map((document) => keyFor(document.platform, document.orderId)),
  );
  const creditNoteIds = new Set(
    issuedDocuments.filter((document) => document.type === "credit_note").map((document) => document.id),
  );
  const creditsByOriginal = new Map<string, SaleDocument>();
  const creditsByReference = new Map<string, SaleDocument>();
  const creditsById = new Map<string, SaleDocument>();
  const creditIndex = new Map<string, number>();
  issuedDocuments.forEach((document, index) => {
    if (document.type !== "credit_note") return;
    creditIndex.set(document.id, index);
    creditsById.set(document.id, document);
    if (document.originalDocumentId && !creditsByOriginal.has(document.originalDocumentId)) {
      creditsByOriginal.set(document.originalDocumentId, document);
    }
    const key = keyFor(document.platform, document.orderId);
    if (!creditsByReference.has(key)) creditsByReference.set(key, document);
  });
  const seen = new Set<string>();
  let sales = 0;
  let returns = 0;
  let orderCount = 0;
  let taxableSales = 0;
  let taxableReturns = 0;
  let costOfSales = 0;
  let restoredCost = 0;
  let rtoWriteoffs = 0;
  let missingCostOrTax = 0;
  const activity: { id: string; reference: string; platform: DemoState["orders"][number]["platform"]; date: string; total: number; type: "paid_order" | "order_return" }[] = [];

  for (const order of state.orders) {
    if (!order.orderReference.trim()) continue;
    const key = keyFor(order.platform, order.orderReference);
    if (seen.has(key)) continue;
    seen.add(key);
    const invoice = invoicesByReference.get(key);
    if (invoice) {
      const credit = [creditsByOriginal.get(invoice.id), creditsById.get(order.creditNoteId ?? ""), creditsByReference.get(key)]
        .filter((document): document is SaleDocument => Boolean(document))
        .sort((a, b) => (creditIndex.get(a.id) ?? 0) - (creditIndex.get(b.id) ?? 0))[0];
      const returned = order.events.find((event) => event.status === "return_customer" || event.status === "return_rto");
      if (returned && !credit && isDateInPeriod(returned.eventDate, from, to)) {
        const totals = documentTotals(invoice);
        returns += totals.total;
        taxableReturns += totals.taxable;
        activity.push({ id: order.id, reference: order.orderReference, platform: order.platform,
          date: returned.eventDate, total: -totals.total, type: "order_return" });
      }
      if (order.returnResellable === true && order.returnReceivedDate &&
          isDateInPeriod(order.returnReceivedDate, from, to) && credit?.stockReturnStatus !== "received") {
        restoredCost += invoice.lines.reduce((total, line) =>
          total + unitCost(line.productId, invoice.documentDate) * line.qty, 0);
      }
      continue;
    }
    const rto = order.status === "return_rto" || order.events.some((event) => event.status === "return_rto");
    if (rto && order.returnResellable === false && order.returnReceivedDate && isDateInPeriod(order.returnReceivedDate, from, to)) {
      rtoWriteoffs += order.returnWriteoffCost ?? 0;
    }
    if (!order.paidDate || !isValidIsoDate(order.paidDate) || order.status === "cancelled" || rto) continue;
    const orderValue = round2(Math.max(0, order.grossUnitPrice * order.quantity - order.discount));
    const product = getProduct(state, order.productId);
    const validRate = product && Number.isFinite(product.gstRate) && product.gstRate >= 0 && product.gstRate <= 1;
    const taxable = validRate ? splitInclusive(orderValue, 0, product.gstRate, "igst").taxable : 0;
    const cost = product ? unitCost(product.id, order.orderDate) * order.quantity : 0;
    if (isDateInPeriod(order.paidDate, from, to)) {
      sales += orderValue;
      orderCount += 1;
      taxableSales += taxable;
      costOfSales += cost;
      if (!validRate || !product) missingCostOrTax += 1;
      activity.push({ id: order.id, reference: order.orderReference, platform: order.platform, date: order.paidDate, total: orderValue, type: "paid_order" });
    }
    const customerReturn = order.events.find((event) => event.status === "return_customer");
    if (customerReturn && !creditedReferences.has(key) && !(order.creditNoteId && creditNoteIds.has(order.creditNoteId)) &&
      isDateInPeriod(customerReturn.eventDate, from, to)) {
      returns += orderValue;
      taxableReturns += taxable;
      activity.push({ id: order.id, reference: order.orderReference, platform: order.platform, date: customerReturn.eventDate, total: -orderValue, type: "order_return" });
    }
    if (!creditedReferences.has(key) && !(order.creditNoteId && creditNoteIds.has(order.creditNoteId)) &&
      order.returnResellable === true && order.returnReceivedDate && isDateInPeriod(order.returnReceivedDate, from, to)) restoredCost += cost;
  }

  return {
    sales: round2(sales), returns: round2(returns), orderCount,
    taxableSales: round2(taxableSales), taxableReturns: round2(taxableReturns),
    costOfSales: round2(costOfSales), restoredCost: round2(restoredCost),
    rtoWriteoffs: round2(rtoWriteoffs), missingCostOrTax, activity,
  };
}

export function computeDashboard(state: DemoState, from: string, to: string) {
  const documents = state.saleDocuments.filter(
    (document) =>
      document.status === "issued" && isDateInPeriod(document.documentDate, from, to),
  );
  const invoices = documents.filter((document) => document.type === "invoice");
  const creditNotes = documents.filter((document) => document.type === "credit_note");

  const invoiceTotals = invoices.reduce(
    (totals, document) => {
      const lineTotals = documentTotals(document);
      return {
        total: totals.total + lineTotals.total,
        taxable: totals.taxable + lineTotals.taxable,
        cgst: totals.cgst + lineTotals.cgst,
        sgst: totals.sgst + lineTotals.sgst,
        igst: totals.igst + lineTotals.igst,
        tax: totals.tax + lineTotals.tax,
      };
    },
    { total: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 },
  );

  const creditTotals = creditNotes.reduce(
    (totals, document) => {
      const lineTotals = documentTotals(document);
      return {
        total: totals.total + lineTotals.total,
        taxable: totals.taxable + lineTotals.taxable,
        cgst: totals.cgst + lineTotals.cgst,
        sgst: totals.sgst + lineTotals.sgst,
        igst: totals.igst + lineTotals.igst,
        tax: totals.tax + lineTotals.tax,
      };
    },
    { total: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 },
  );

  const netSales = round2(invoiceTotals.total - creditTotals.total);
  const productsById = new Map(state.products.map(product => [product.id, product]));
  const documentsById = new Map(state.saleDocuments.map(document => [document.id, document]));
  const costCache = new Map<string, number>();
  const unitCost = (id: string, date?: string) => {
    const key = JSON.stringify([id, date ?? ""]);
    const cached = costCache.get(key);
    if (cached != null) return cached;
    const cost = getAverageRecordedUnitCost(state, id, date);
    costCache.set(key, cost);
    return cost;
  };
  const paidOrders = paidOrderSales(state, from, to, unitCost);
  const netTaxable = round2(invoiceTotals.taxable - creditTotals.taxable);
  const netTax = round2(invoiceTotals.tax - creditTotals.tax);

  const purchases = sum(
    state.purchases
      .filter((purchase) => isDateInPeriod(purchase.date, from, to))
      .map(purchaseTotal),
  );

  const expenses = sum(
    state.expenses
      .filter((expense) => isDateInPeriod(expense.date, from, to))
      .map((expense) => expense.amount),
  );
  const cashPosition = computeCashPosition(state, to);

  const receivedCredits = state.saleDocuments.filter((document) =>
    document.type === "credit_note" && document.status === "issued" && document.stockReturnStatus === "received" &&
    isDateInPeriod(document.stockReturnDate ?? document.documentDate, from, to),
  );
  const estimatedCogs = round2(sum(
    invoices.flatMap((document) =>
      document.lines.map((line) => {
        const product = productsById.get(line.productId);
        return (product ? unitCost(product.id, document.documentDate) : 0) * line.qty;
      }),
    ),
  ) - sum(
    receivedCredits.flatMap((document) => {
      const originalDate = documentsById.get(document.originalDocumentId ?? "")?.documentDate ?? document.documentDate;
      return document.lines.map((line) => {
          const product = productsById.get(line.productId);
          return (product ? unitCost(product.id, originalDate) : 0) * line.qty;
        });
    }),
  ));
  const managementTaxable = round2(netTaxable + paidOrders.taxableSales - paidOrders.taxableReturns);
  const managementCogs = round2(estimatedCogs + paidOrders.costOfSales - paidOrders.restoredCost);
  const managementProfit = round2(managementTaxable - managementCogs - paidOrders.rtoWriteoffs - expenses);

  const activeProducts = state.products.filter((product) => product.status === "active");
  const balances = stockBalances(state);

  const lowStock = activeProducts
    .map((product) => {
      const current = (balances.get(product.id) ?? 0);
      return { product, current, status: productStockStatus(product, current) };
    })
    .filter((item) => item.status !== "In stock");

  const stockValue = sum(
    activeProducts.map((product) => (balances.get(product.id) ?? 0) * unitCost(product.id)),
  );

  return {
    documents,
    invoices,
    creditNotes,
    netSales,
    dashboardNetSales: round2(netSales + paidOrders.sales - paidOrders.returns),
    paidOrdersSales: paidOrders.sales,
    paidOrdersReturns: paidOrders.returns,
    paidOrdersOrderCount: paidOrders.orderCount,
    paidOrdersActivity: paidOrders.activity,
    netTaxable,
    netTax,
    invoicesTotal: round2(invoiceTotals.total),
    creditNotesTotal: round2(creditTotals.total),
    cgst: round2(invoiceTotals.cgst - creditTotals.cgst),
    sgst: round2(invoiceTotals.sgst - creditTotals.sgst),
    igst: round2(invoiceTotals.igst - creditTotals.igst),
    purchases,
    expenses,
    cashIn: cashPosition.cashIn,
    refunds: cashPosition.refunds,
    cashPurchases: cashPosition.cashPurchases,
    cashExpenses: cashPosition.cashExpenses,
    closingCash: cashPosition.closingCash,
    estimatedCogs,
    estimatedProfit: round2(netTaxable - estimatedCogs - expenses),
    managementTaxable,
    managementCogs,
    managementRtoWriteoffs: paidOrders.rtoWriteoffs,
    managementProfit,
    managementMissingCostOrTax: paidOrders.missingCostOrTax,
    undatedReceivedCredits: receivedCredits.filter((document) => !document.stockReturnDate).length,
    lowStock,
    stockValue,
    invoiceCount: invoices.length,
    creditNoteCount: creditNotes.length,
  };
}

export function buildGstSummary(state: DemoState, from: string, to: string) {
  const documents = state.saleDocuments.filter(
    (document) =>
      document.status === "issued" && isDateInPeriod(document.documentDate, from, to),
  );

  const byMonth = new Map<
    string,
    {
      period: string;
      invoices: number;
      creditNotes: number;
      taxable: number;
      cgst: number;
      sgst: number;
      igst: number;
      total: number;
      documents: number;
    }
  >();

  const byHsn = new Map<
    string,
    { hsn: string; taxRate: number; taxable: number; cgst: number; sgst: number; igst: number; total: number; docs: number }
  >();

  const byState = new Map<
    string,
    { state: string; taxable: number; tax: number; total: number; docs: number }
  >();

  for (const document of documents) {
    const totals = documentTotals(document);
    const period = periodFromDate(document.documentDate);
    const month = byMonth.get(period) || {
      period,
      invoices: 0,
      creditNotes: 0,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 0,
      documents: 0,
    };

    const sign = document.type === "credit_note" ? -1 : 1;
    month.invoices += document.type === "invoice" ? 1 : 0;
    month.creditNotes += document.type === "credit_note" ? 1 : 0;
    month.taxable += totals.taxable * sign;
    month.cgst += totals.cgst * sign;
    month.sgst += totals.sgst * sign;
    month.igst += totals.igst * sign;
    month.total += totals.total * sign;
    month.documents += 1;
    byMonth.set(period, month);

    const stateRow = byState.get(document.customerState) || {
      state: document.customerState,
      taxable: 0,
      tax: 0,
      total: 0,
      docs: 0,
    };
    stateRow.taxable += totals.taxable * sign;
    stateRow.tax += totals.tax * sign;
    stateRow.total += totals.total * sign;
    stateRow.docs += 1;
    byState.set(document.customerState, stateRow);

    const taxableItems = [
      ...document.lines.map((line) => ({
        hsn: line.hsn,
        taxRate: line.taxRate,
        taxable: line.taxable,
        cgst: line.cgst,
        sgst: line.sgst,
        igst: line.igst,
        total: line.total,
      })),
      ...document.charges.map((charge) => ({
        hsn: charge.hsn,
        taxRate: charge.taxRate,
        taxable: charge.taxable,
        cgst: charge.cgst,
        sgst: charge.sgst,
        igst: charge.igst,
        total: charge.total,
      })),
    ];

    for (const item of taxableItems) {
      const key = `${item.hsn}::${item.taxRate}`;
      const hsnRow = byHsn.get(key) || {
        hsn: item.hsn,
        taxRate: item.taxRate,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        total: 0,
        docs: 0,
      };
      hsnRow.taxable += item.taxable * sign;
      hsnRow.cgst += item.cgst * sign;
      hsnRow.sgst += item.sgst * sign;
      hsnRow.igst += item.igst * sign;
      hsnRow.total += item.total * sign;
      hsnRow.docs += 1;
      byHsn.set(key, hsnRow);
    }
  }

  return {
    monthly: [...byMonth.values()]
      .map((row) => ({
        ...row,
        taxable: round2(row.taxable),
        cgst: round2(row.cgst),
        sgst: round2(row.sgst),
        igst: round2(row.igst),
        total: round2(row.total),
      }))
      .sort((a, b) => a.period.localeCompare(b.period)),
    hsn: [...byHsn.values()]
      .map((row) => ({
        ...row,
        taxable: round2(row.taxable),
        cgst: round2(row.cgst),
        sgst: round2(row.sgst),
        igst: round2(row.igst),
        total: round2(row.total),
      }))
      .sort((a, b) => a.hsn.localeCompare(b.hsn)),
    states: [...byState.values()]
      .map((row) => ({
        ...row,
        taxable: round2(row.taxable),
        tax: round2(row.tax),
        total: round2(row.total),
      }))
      .sort((a, b) => a.state.localeCompare(b.state)),
  };
}
