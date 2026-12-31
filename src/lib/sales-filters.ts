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
  const queries = search.trim().toLocaleLowerCase().split(/[\s,;]+/).filter(Boolean);
  return orders.filter((order) =>
    (status === "all" || order.status === status) &&
    (!queries.length || queries.some(query => order.orderReference.toLocaleLowerCase().includes(query))),
  );
}

export function filterSalesOrders(
  orders: LifecycleOrder[],
  searchableByOrderId: (order: LifecycleOrder) => string,
  search: string,
  status: string,
  platform: string,
) {
  const queries = search.trim().toLocaleLowerCase().split(/[\s,;]+/).filter(Boolean);
  return orders.filter((order) => {
    const searchable = `${order.orderReference} ${searchableByOrderId(order)}`.toLocaleLowerCase();
    return (status === "all" || order.status === status) &&
      (platform === "all" || order.platform === platform) &&
      queries.every((query) => searchable.includes(query));
  });
}

export function filterSalesDocuments(
  documents: SaleDocument[],
  filter: SalesDocumentFilter,
) {
  return documents.filter((document) => filter === "all" || document.type === filter);
}

export function toggleVisibleOrders(selected: string[], visible: string[]) {
  const next = new Set(selected);
  const allSelected = visible.length > 0 && visible.every(id => next.has(id));
  for (const id of visible) {
    if (allSelected) next.delete(id);
    else next.add(id);
  }
  return [...next];
}
