import { validateBuyer } from "./buyer-classification.ts";
import { isValidIsoDate } from "./accounting.ts";
import type { DemoState, LifecycleOrder, Platform, SaleDocument, StockReturnStatus, TaxType } from "./types";

export type NewSaleInput = {
  buyerType?: import("./types").BuyerType;
  buyerGstin?: string;
  productId: string;
  qty: number;
  gross: number;
  discount: number;
  hsn: string;
  taxRate: number;
  platform: Platform;
  customerState: string;
  placeOfSupplyCode: string;
  taxType: TaxType;
  documentDate: string;
  documentNumber: string;
  orderId: string;
  paymentStatus: "pending" | "paid";
};

function normalizedReference(value: string) {
  return value.trim().toLowerCase();
}

export function validateNewSale(
  input: NewSaleInput,
  state: Pick<DemoState, "products" | "saleDocuments" | "orders">,
): string | null {
  const buyerError = validateBuyer(input.buyerType, input.buyerGstin);
  if (buyerError) return buyerError;
  if (!input.documentNumber.trim() || input.documentNumber.trim().length > 160) {
    return "Enter the invoice number shown on the actual invoice.";
  }
  if (!input.orderId.trim() || input.orderId.trim().length > 160) {
    return "Enter an order reference of up to 160 characters.";
  }
  if (!isValidIsoDate(input.documentDate)) return "Enter a valid invoice date.";
  if (!input.customerState.trim() || !/^\d{2}$/.test(input.placeOfSupplyCode.trim())) {
    return "Enter the customer state and a two-digit place-of-supply code.";
  }
  if (!state.products.some((product) => product.id === input.productId && product.status === "active")) {
    return "Select an active product.";
  }
  if (!input.hsn.trim() || input.hsn.trim().length > 32 ||
      !Number.isFinite(input.taxRate) || input.taxRate < 0 || input.taxRate > 1) {
    return "Enter the invoice HSN and a GST rate between 0% and 100%.";
  }
  if (!Number.isInteger(input.qty) || input.qty < 1 ||
      !Number.isFinite(input.gross) || input.gross < 0 ||
      !Number.isFinite(input.discount) || input.discount < 0 || input.discount > input.qty * input.gross) {
    return "Enter a valid quantity, price and discount. The discount cannot exceed the line total.";
  }
  const linked = matchingOrder(state, input.platform, input.orderId);
  if (linked && input.documentDate < linked.orderDate) return "The invoice date must be on or after the order date.";
  if (linked && (linked.productId !== input.productId || linked.quantity !== input.qty)) {
    return "The product and quantity must match the linked order. This form records one full order per invoice.";
  }
  const number = normalizedReference(input.documentNumber);
  if (state.saleDocuments.some((document) => normalizedReference(document.documentNumber) === number)) {
    return "This invoice number is already recorded.";
  }
  const order = normalizedReference(input.orderId);
  if (state.saleDocuments.some((document) => document.type === "invoice" &&
      document.status === "issued" && document.platform === input.platform &&
      normalizedReference(document.orderId) === order)) {
    return "An issued invoice already exists for this platform and order reference. Review it in Sales documents.";
  }
  return null;
}

export function isMarketplacePlatform(platform: Platform) {
  return platform === "Meesho" || platform === "Amazon" || platform === "Flipkart";
}

export function matchingOrder(
  state: Pick<DemoState, "orders">,
  platform: Platform,
  orderId: string,
) {
  if (!orderId.trim()) return undefined;
  return state.orders.find((order) => order.platform === platform &&
    normalizedReference(order.orderReference) === normalizedReference(orderId));
}

export function validateCreditNote(
  number: string,
  date: string,
  original: DemoState["saleDocuments"][number] | undefined,
  documents: DemoState["saleDocuments"],
): string | null {
  if (!original || original.type !== "invoice" || original.status !== "issued") {
    return "Select an issued invoice.";
  }
  if (!number.trim() || number.trim().length > 160) return "Enter the actual credit note number.";
  if (!isValidIsoDate(date) || date < original.documentDate) {
    return "Enter a valid credit note date on or after the invoice date.";
  }
  if (documents.some((document) => normalizedReference(document.documentNumber) === normalizedReference(number))) {
    return "This document number is already recorded.";
  }
  if (documents.some((document) => document.type === "credit_note" &&
      document.status === "issued" && document.originalDocumentId === original.id)) {
    return "A credit note already exists for this invoice.";
  }
  return null;
}

export function initialCreditStockStatus(order: LifecycleOrder | undefined): StockReturnStatus {
  return order?.returnResellable != null ? "not_applicable" : "pending";
}

export function hasRecordedPayment(document: SaleDocument, state: Pick<DemoState, "orders">) {
  const order = matchingOrder(state, document.platform, document.orderId);
  if (order?.paidDate && order.receivedAmount != null) return true;
  if (isMarketplacePlatform(document.platform)) return false;
  return document.paymentStatus === "paid" || document.settlementStatus === "settled";
}


export function ordersAwaitingInvoice(state: Pick<DemoState, "orders" | "saleDocuments">) {
  return state.orders.filter(order =>
    ["shipped", "delivered", "paid"].includes(order.status) &&
    !state.saleDocuments.some(document =>
      document.type === "invoice" && document.status === "issued" &&
      document.platform === order.platform &&
      normalizedReference(document.orderId) === normalizedReference(order.orderReference)
    )
  );
}
