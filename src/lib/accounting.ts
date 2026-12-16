import type {
  DemoState,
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
    description: input.product.name,
    hsn: input.product.hsn,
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

  const adjusted = (state.inventoryAdjustments ?? []).reduce(
    (total, adjustment) => total + (adjustment.productId === productId ? adjustment.quantityDelta : 0),
    0,
  );
  return purchased - sold + adjusted;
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
  const value = purchaseLines.reduce((sum, line) => sum + line.qty * line.unitCost, 0) +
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

export function latestActivityMonth(state: DemoState) {
  const dates = [
    ...state.saleDocuments.map((document) => document.documentDate),
    ...state.purchases.map((purchase) => purchase.date),
    ...state.expenses.map((expense) => expense.date),
  ]
    .filter(isValidIsoDate)
    .sort();
  if (dates.length === 0) return periodFromDate(state.workspace.periodStart);
  return periodFromDate(dates[dates.length - 1]);
}

export function latestActivityDate(state: DemoState) {
  const dates = [
    ...state.saleDocuments.map((document) => document.documentDate),
    ...state.purchases.map((purchase) => purchase.date),
    ...state.expenses.map((expense) => expense.date),
  ]
    .filter(isValidIsoDate)
    .sort();
  return dates[dates.length - 1] ?? state.workspace.periodStart;
}

export function computeCashPosition(state: DemoState, through = latestActivityDate(state)) {
  const documents = state.saleDocuments.filter(
    (document) => document.status === "issued" && isValidIsoDate(document.documentDate) && document.documentDate <= through,
  );
  const invoices = documents.filter((document) => document.type === "invoice");
  const creditNotes = documents.filter((document) => document.type === "credit_note");
  const cashIn = sum(
    invoices
      .filter((document) => document.paymentStatus === "paid")
      .map((document) => documentTotals(document).total),
  );
  const refunds = sum(
    creditNotes
      .filter((document) => document.paymentStatus === "refunded")
      .map((document) => documentTotals(document).total),
  );
  const cashPurchases = sum(
    state.purchases
      .filter((purchase) => isValidIsoDate(purchase.date) && purchase.date <= through)
      .map((purchase) => purchasePaid(state, purchase)),
  );
  const expenses = sum(
    state.expenses
      .filter((expense) => isValidIsoDate(expense.date) && expense.date <= through)
      .map((expense) => expense.amount),
  );
  const cashExpenses = sum(
    state.expenses
      .filter((expense) => isValidIsoDate(expense.date) && expense.date <= through && expense.includeInCashFlow)
      .map((expense) => expense.amount),
  );
  const openingCash = state.workspace.settings?.pricing_defaults?.openingCash ?? state.workspace.capital;

  return {
    openingCash,
    cashIn,
    refunds,
    cashPurchases,
    expenses,
    cashExpenses,
    closingCash: round2(openingCash + cashIn - refunds - cashPurchases - cashExpenses),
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

  const estimatedCogs = sum(
    invoices.flatMap((document) =>
      document.lines.map((line) => {
        const product = getProduct(state, line.productId);
        return (product ? getAverageRecordedUnitCost(state, product.id, document.documentDate) : 0) * line.qty;
      }),
    ),
  ) - sum(
    creditNotes.flatMap((document) =>
      document.lines.map((line) => {
        const product = getProduct(state, line.productId);
        return (product ? getAverageRecordedUnitCost(state, product.id, document.documentDate) : 0) * line.qty;
      }),
    ),
  );

  const activeProducts = state.products.filter((product) => product.status === "active");

  const lowStock = activeProducts
    .map((product) => {
      const current = getStockForProduct(state, product.id);
      return { product, current, status: productStockStatus(product, current) };
    })
    .filter((item) => item.status !== "In stock");

  const stockValue = sum(
    activeProducts.map((product) => getStockForProduct(state, product.id) * getAverageRecordedUnitCost(state, product.id)),
  );

  return {
    documents,
    invoices,
    creditNotes,
    netSales,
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
