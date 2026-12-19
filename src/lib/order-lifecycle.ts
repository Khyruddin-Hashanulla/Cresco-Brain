import type { LifecycleOrder, SaleDocument } from "./types";

const eventOrder: Record<LifecycleOrder["status"], number> = {
  ordered: 0, shipped: 1, delivered: 2, paid: 3, cancelled: 4,
  return_customer: 5, return_rto: 5, return_received: 6, resellable: 7, not_resellable: 7,
};

export function sortLifecycleEvents(events: LifecycleOrder["events"]) {
  return [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || eventOrder[a.status] - eventOrder[b.status] || a.id.localeCompare(b.id));
}

export function canUndoLifecycleOrder(order: LifecycleOrder) {
  const events = sortLifecycleEvents(order.events);
  return events.length > 1 && events[events.length - 1].status === order.status &&
    ["shipped", "delivered", "cancelled"].includes(order.status) && !order.paidDate &&
    !order.returnReceivedDate && !order.creditNoteId;
}

export function canRecordUnbilledOrderRefund(order: LifecycleOrder, documents: SaleDocument[]) {
  return Boolean(order.paidDate && order.events.some((event) => event.status === "return_customer") &&
    !documents.some((document) => document.status === "issued" &&
      (document.id === order.creditNoteId || (document.platform === order.platform &&
        document.orderId.trim().toLowerCase() === order.orderReference.trim().toLowerCase()))));
}

export function assumedDeliveryDate(shippedDate: string, assumedDays: number): string {
  const date = new Date(`${shippedDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + assumedDays);
  return date.toISOString().slice(0, 10);
}

export function expectedPayoutDate(deliveredDate: string, paymentDays: number): string {
  return assumedDeliveryDate(deliveredDate, paymentDays);
}

export function payoutDifference(actual: number, expected: number): number {
  return Math.round((actual - expected) * 100) / 100;
}
