import type { LifecycleOrder, SaleDocument } from "./types.ts";

export type SalesDocumentFilter = "all" | "invoice" | "credit_note";

export function isValidMonthRange(from: string, to: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(from) &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(to) && from <= to;
}

export function filterMarketplaceOrders(
  orders: LifecycleOrder[],
  search: string,
  status: string,
) {
  const query = search.trim().toLocaleLowerCase();
  return orders.filter((order) =>
    (status === "all" || order.status === status) &&
    (!query || order.orderReference.toLocaleLowerCase().includes(query)),
  );
}

export function filterSalesDocuments(
  documents: SaleDocument[],
  filter: SalesDocumentFilter,
) {
  return documents.filter((document) => filter === "all" || document.type === filter);
}
