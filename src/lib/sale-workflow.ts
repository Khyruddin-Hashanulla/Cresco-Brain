import { isValidIsoDate, round2 } from "./accounting.ts";
import { validateNewSale } from "./sale-invoices.ts";
import type { DemoState, LifecycleOrder, LifecycleOrderStatus, Platform } from "./types";

export type SaleStage = "ordered" | "shipped" | "delivered" | "paid";

export type SaleOrderInput = {
  orderReference: string;
  platform: Platform;
  productId: string;
  quantity: number;
  grossUnitPrice: number;
  discount: number;
  orderDate: string;
  customerState: string;
  placeOfSupplyCode: string;
  stage: SaleStage;
  stageDate: string;
  receivedAmount?: number;
  invoice?: { number: string; date: string; hsn: string; taxRate: number };
};

export function canApplySaleDate(order: LifecycleOrder, date: string): boolean {
  return isValidIsoDate(date) && date >= order.orderDate &&
    order.events.every((event) => event.eventDate <= date);
}

export function nextSaleAction(status: LifecycleOrderStatus): { status: LifecycleOrderStatus; label: string } | undefined {
  const actions: Partial<Record<LifecycleOrderStatus, { status: LifecycleOrderStatus; label: string }>> = {
    ordered: { status: "shipped", label: "Mark shipped" },
    shipped: { status: "delivered", label: "Mark delivered" },
    delivered: { status: "paid", label: "Record payment" },
  };
  return actions[status];
}

export function validateSaleOrder(input: SaleOrderInput, state: Pick<DemoState, "products" | "orders" | "saleDocuments">): string | null {
  const reference = input.orderReference.trim().toLowerCase();
  if (!reference || reference.length > 160) return "Enter an order reference of up to 160 characters.";
  if (state.orders.some((order) => order.platform === input.platform && order.orderReference.trim().toLowerCase() === reference)) {
    return "This order is already recorded. Open it in Sales to update its status.";
  }
  if (state.saleDocuments.some((document) => document.type === "invoice" && document.status === "issued" &&
      document.platform === input.platform && document.orderId.trim().toLowerCase() === reference)) {
    return "An invoice already exists for this order. Review it in Sales documents.";
  }
  if (!state.products.some((product) => product.id === input.productId && product.status === "active")) {
    return "Select an active product.";
  }
  if (!isValidIsoDate(input.orderDate) || (input.stage !== "ordered" &&
      (!isValidIsoDate(input.stageDate) || input.stageDate < input.orderDate))) {
    return "Enter valid dates. The status date must be on or after the order date.";
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || !Number.isFinite(input.grossUnitPrice) ||
      input.grossUnitPrice < 0 || !Number.isFinite(input.discount) || input.discount < 0 ||
      input.discount > input.grossUnitPrice * input.quantity) {
    return "Enter a valid quantity, price and discount.";
  }
  if (input.stage === "paid" && (input.receivedAmount == null || !Number.isFinite(input.receivedAmount) || input.receivedAmount < 0)) {
    return "Enter the amount actually received.";
  }
  if ((input.customerState.trim() && !/^\d{2}$/.test(input.placeOfSupplyCode)) ||
      (!input.customerState.trim() && Boolean(input.placeOfSupplyCode))) {
    return "Select a state or leave it blank.";
  }
  if (input.invoice) {
    if (input.invoice.date < input.orderDate) return "The invoice date must be on or after the order date.";
    return validateNewSale({
      productId: input.productId, qty: input.quantity, gross: input.grossUnitPrice, discount: input.discount,
      hsn: input.invoice.hsn, taxRate: input.invoice.taxRate, platform: input.platform,
      customerState: input.customerState, placeOfSupplyCode: input.placeOfSupplyCode,
      taxType: "igst", documentDate: input.invoice.date, documentNumber: input.invoice.number,
      orderId: input.orderReference, paymentStatus: input.stage === "paid" ? "paid" : "pending",
    }, state);
  }
  return null;
}

export function makeSaleOrder(
  input: SaleOrderInput,
  id: (prefix: string) => string,
  createdAt: string,
): LifecycleOrder {
  const events: LifecycleOrder["events"] = [{ id: id("event"), status: "ordered", eventDate: input.orderDate, createdAt }];
  if (input.stage !== "ordered") {
    events.push({
      id: id("event"), status: input.stage, eventDate: input.stageDate, createdAt,
      ...(input.stage === "paid" ? { amount: input.receivedAmount } : {}),
    });
  }
  return {
    id: id("order"), orderReference: input.orderReference.trim(), platform: input.platform,
    productId: input.productId, quantity: input.quantity, grossUnitPrice: input.grossUnitPrice,
    discount: input.discount, orderDate: input.orderDate, customerState: input.customerState.trim(),
    placeOfSupplyCode: input.placeOfSupplyCode.trim(), status: input.stage, platformAdjustment: 0, events,
    ...(input.stage === "shipped" ? { shippedDate: input.stageDate } : {}),
    ...(input.stage === "delivered" ? { deliveredDate: input.stageDate } : {}),
    ...(input.stage === "paid" ? { paidDate: input.stageDate, receivedAmount: round2(input.receivedAmount ?? 0) } : {}),
  };
}

export const INDIA_STATES: ReadonlyArray<readonly [string, string]> = [
  ["01","Jammu and Kashmir"],["02","Himachal Pradesh"],["03","Punjab"],["04","Chandigarh"],
  ["05","Uttarakhand"],["06","Haryana"],["07","Delhi"],["08","Rajasthan"],["09","Uttar Pradesh"],
  ["10","Bihar"],["11","Sikkim"],["12","Arunachal Pradesh"],["13","Nagaland"],["14","Manipur"],
  ["15","Mizoram"],["16","Tripura"],["17","Meghalaya"],["18","Assam"],["19","West Bengal"],
  ["20","Jharkhand"],["21","Odisha"],["22","Chhattisgarh"],["23","Madhya Pradesh"],["24","Gujarat"],
  ["26","Dadra and Nagar Haveli and Daman and Diu"],["27","Maharashtra"],["29","Karnataka"],
  ["30","Goa"],["31","Lakshadweep"],["32","Kerala"],["33","Tamil Nadu"],["34","Puducherry"],
  ["35","Andaman and Nicobar Islands"],["36","Telangana"],["37","Andhra Pradesh"],["38","Ladakh"],
];
