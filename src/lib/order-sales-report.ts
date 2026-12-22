import { getAverageRecordedUnitCost, isDateInPeriod, marketplaceCashReceipts, marketplaceRefunds, round2 } from "./accounting.ts";
import { assumedDeliveryDate, expectedPayoutDate } from "./order-lifecycle.ts";
import type { DemoState, LifecycleOrder } from "./types.ts";

export type OrderSalesReport = {
  placed: number;
  placedValue: number;
  cancelled: number;
  delivered: number;
  assumedDelivered: number;
  cashReceived: number;
  refunds: number;
  refundsMissingRecord: number;
  awaitingPayout: number;
  overdue: number;
  customerReturns: number;
  customerReturnValue: number;
  recordedCustomerReturnFees: number;
  customerReturnsMissingFee: number;
  rto: number;
  rtoValue: number;
  recordedRtoFees: number;
  rtoMissingFee: number;
  inProgress: number;
  paid: number;
  estimatedProfit: number;
  missingCostCount: number;
};

const hasEvent = (order: LifecycleOrder, status: LifecycleOrder["status"]) =>
  order.status === status || order.events.some((event) => event.status === status);
const hasReturnEvent = (order: LifecycleOrder) =>
  hasEvent(order, "return_customer") || hasEvent(order, "return_rto");
const dayOffset = (value: unknown, fallback: number) => {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : fallback;
};

export function buildOrderSalesReport(
  state: DemoState,
  fromMonth: string,
  toMonth: string,
  today: string,
): OrderSalesReport {
  const orders = state.orders.filter((order) => isDateInPeriod(order.orderDate, fromMonth, toMonth));
  const assumedDays = dayOffset(state.workspace.settings?.assumed_delivery_days, 5);
  const payoutDays = dayOffset(state.workspace.settings?.payment_days_after_delivery, 7);
  const assumedDate = (order: LifecycleOrder) => order.shippedDate
    ? assumedDeliveryDate(order.shippedDate, assumedDays)
    : undefined;
  const expectedDate = (order: LifecycleOrder) => {
    const delivered = order.deliveredDate ?? assumedDate(order);
    return delivered ? expectedPayoutDate(delivered, payoutDays) : undefined;
  };
  const eligibleForPayout = (order: LifecycleOrder) =>
    !order.paidDate && !hasReturnEvent(order) && order.status !== "cancelled" && expectedDate(order);
  const deliveredNow = (order: LifecycleOrder) => {
    if (order.status === "cancelled" || hasEvent(order, "return_rto")) return false;
    if (order.deliveredDate && order.deliveredDate <= today) return true;
    if (order.paidDate && order.paidDate <= today) return true;
    if (hasEvent(order, "return_customer")) {
      return order.events.some((event) => event.status === "return_customer" && event.eventDate <= today);
    }
    return Boolean(assumedDate(order) && assumedDate(order)! <= today);
  };
  const assumedDelivered = orders.filter((order) =>
    deliveredNow(order) && !(order.deliveredDate && order.deliveredDate <= today) && !(order.paidDate && order.paidDate <= today) &&
    !hasEvent(order, "return_customer") && Boolean(assumedDate(order) && assumedDate(order)! <= today),
  ).length;
  const returnOrders = orders.filter((order) => hasEvent(order, "return_customer"));
  const rtoOrders = orders.filter((order) => hasEvent(order, "return_rto"));
  const orderValue = (order: LifecycleOrder) => Math.max(0, order.grossUnitPrice * order.quantity - order.discount);
  const refunds = marketplaceRefunds(state, fromMonth, toMonth);
  const refundsMissingRecord = returnOrders.filter((order) => order.paidDate && !order.refundDate && !state.saleDocuments.some((document) =>
    document.type === "credit_note" && document.status === "issued" && document.paymentStatus === "refunded" &&
    (document.id === order.creditNoteId || (document.platform === order.platform &&
      document.orderId.trim().toLowerCase() === order.orderReference.trim().toLowerCase())),
  )).length;
  const estimatedProfit = orders.reduce((sum, order) => {
    if (order.status === "cancelled" || ["ordered", "shipped"].includes(order.status)) return sum;
    const product = state.products.find((item) => item.id === order.productId);
    if (!product || !Number.isFinite(product.gstRate) || product.gstRate < 0 || product.gstRate > 1) return sum;
    const cost = getAverageRecordedUnitCost(state, order.productId, order.orderDate) * order.quantity;
    const customerReturn = hasEvent(order, "return_customer");
    const rtoReturn = hasEvent(order, "return_rto");
    if (customerReturn || rtoReturn) {
      return sum - (order.returnFee ?? 0) -
        (order.returnResellable === false ? order.returnWriteoffCost ?? cost : 0);
    }
    const gross = Math.max(0, order.grossUnitPrice * order.quantity - order.discount);
    const taxable = gross / (1 + product.gstRate);
    const percentFee = gross * Number(state.workspace.settings?.platform_deduction_percent ?? 0) / 100;
    const flatFee = Number(state.workspace.settings?.platform_deduction_flat ?? 0);
    return sum + taxable - cost + order.platformAdjustment - percentFee - flatFee;
  }, 0);

  return {
    placed: orders.length,
    placedValue: round2(orders.reduce((sum, order) => sum + orderValue(order), 0)),
    cancelled: orders.filter((order) => order.status === "cancelled").length,
    delivered: orders.filter(deliveredNow).length,
    assumedDelivered,
    cashReceived: round2(marketplaceCashReceipts(state, fromMonth, toMonth).total - refunds),
    refunds,
    refundsMissingRecord,
    awaitingPayout: orders.filter((order) => eligibleForPayout(order) && (expectedDate(order) ?? "") >= today).length,
    overdue: orders.filter((order) => eligibleForPayout(order) && (expectedDate(order) ?? "") < today).length,
    customerReturns: returnOrders.length,
    customerReturnValue: round2(returnOrders.reduce((sum, order) => sum + orderValue(order), 0)),
    recordedCustomerReturnFees: round2(returnOrders.reduce((sum, order) => sum + (order.returnFee ?? 0), 0)),
    customerReturnsMissingFee: returnOrders.filter((order) => order.returnFee == null).length,
    rto: rtoOrders.length,
    rtoValue: round2(rtoOrders.reduce((sum, order) => sum + orderValue(order), 0)),
    recordedRtoFees: round2(rtoOrders.reduce((sum, order) => sum + (order.returnFee ?? 0), 0)),
    rtoMissingFee: rtoOrders.filter((order) => order.returnFee == null).length,
    inProgress: orders.filter((order) => ["ordered", "shipped"].includes(order.status)).length,
    paid: orders.filter((order) => Boolean(order.paidDate)).length,
    estimatedProfit: round2(estimatedProfit),
    missingCostCount: orders.filter(order =>
      !["cancelled", "ordered", "shipped"].includes(order.status) &&
      !hasReturnEvent(order) &&
      !(getAverageRecordedUnitCost(state, order.productId, order.orderDate) > 0)
    ).length,
  };
}

export function getDueMeeshoOrders(state: DemoState, today: string) {
  return getDueMarketplaceOrders(state, today).filter((order) => order.platform === "Meesho");
}

export function getDueMarketplaceOrders(state: DemoState, today: string) {
  const assumedDays = dayOffset(state.workspace.settings?.assumed_delivery_days, 5);
  const payoutDays = dayOffset(state.workspace.settings?.payment_days_after_delivery, 7);
  return state.orders.filter((order) => {
    if (!["Meesho", "Amazon", "Flipkart"].includes(order.platform) || order.paidDate || hasReturnEvent(order) ||
      !["shipped", "delivered"].includes(order.status)) return false;
    const delivered = order.deliveredDate ?? (order.shippedDate
      ? assumedDeliveryDate(order.shippedDate, assumedDays)
      : undefined);
    if (!delivered || delivered > today) return false;
    return expectedPayoutDate(delivered, payoutDays) <= today;
  });
}
