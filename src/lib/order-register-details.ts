import { documentTotals, getAverageRecordedUnitCost, round2, splitInclusive } from "./accounting.ts";
import type { DemoState, LifecycleOrder } from "./types";

export function orderRegisterDetails(state: DemoState, order: LifecycleOrder) {
  const value = round2(Math.max(0, order.grossUnitPrice * order.quantity - order.discount));
  const product = state.products.find(p => p.id === order.productId);
  const documents = state.saleDocuments.filter(d => d.status === "issued" && d.platform === order.platform &&
    d.orderId.trim().toLowerCase() === order.orderReference.trim().toLowerCase());
  const invoice = documents.find(d => d.type === "invoice");
  const rate = product?.gstRate;
  const estimatedTax = rate != null && Number.isFinite(rate) && rate >= 0 && rate <= 1
    ? splitInclusive(value, 0, rate, "igst") : null;
  const invoiceTotals = invoice ? documentTotals(invoice) : null;
  const unitCost = getAverageRecordedUnitCost(state, order.productId, order.orderDate);
  const cost = Number.isFinite(unitCost) && unitCost > 0 ? round2(unitCost * order.quantity) : null;
  const taxable = invoiceTotals?.taxable ?? estimatedTax?.taxable ?? null;
  const tax = invoiceTotals?.tax ?? estimatedTax?.tax ?? null;
  const returned = ["return_customer", "return_rto", "return_received", "resellable", "not_resellable", "cancelled"].includes(order.status) ||
    order.events.some(e => e.status === "return_customer" || e.status === "return_rto");
  const hasCreditNote = documents.some(d => d.type === "credit_note");
  const margin = cost !== null && taxable !== null && !returned && !hasCreditNote
    ? round2(taxable - cost + (order.platformAdjustment ?? 0) - (order.returnFee ?? 0)) : null;
  const received = order.paidDate && order.receivedAmount != null && Number.isFinite(order.receivedAmount)
    ? order.receivedAmount : null;
  return { value, product, documents, invoice, taxable, tax, cost, margin, received, returned };
}

export function summarizeOrderSelection(state: DemoState, orders: LifecycleOrder[]) {
  let value = 0, received = 0, unpaidValue = 0, missingPayout = 0;
  for (const order of orders) {
    const gross = round2(Math.max(0, order.grossUnitPrice * order.quantity - order.discount));
    value += gross;
    if (order.paidDate && order.receivedAmount != null && Number.isFinite(order.receivedAmount)) received += order.receivedAmount;
    else if (order.paidDate) missingPayout++;
    else if (!["cancelled", "return_customer", "return_rto", "return_received", "resellable", "not_resellable"].includes(order.status)) unpaidValue += gross;
  }
  return { value: round2(value), received: round2(received), unpaidValue: round2(unpaidValue), missingPayout };
}
