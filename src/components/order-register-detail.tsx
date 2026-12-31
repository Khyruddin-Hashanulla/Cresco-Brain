"use client";

import { formatDate, formatINR } from "@/lib/accounting";
import { orderRegisterDetails } from "@/lib/order-register-details";
import { can } from "@/lib/permissions";
import type { DemoState, LifecycleOrder } from "@/lib/types";

export function OrderRegisterDetail({ state, order }: { state: DemoState; order: LifecycleOrder }) {
  const detail = orderRegisterDetails(state, order);
  const money = (value: number | null) => value === null ? "Not recorded" : formatINR(value);
  const facts = [
    ["Order value (GST inclusive)", money(detail.value)],
    ["Quantity", String(order.quantity)],
    ["Unit price", money(order.grossUnitPrice)],
    ["Discount", money(order.discount)],
    ["Actual payout", money(detail.received)],
    ["Order value less recorded payout", detail.received === null ? "Not available" : money(Math.round((detail.value - detail.received) * 100) / 100)],
    ["Payout date", order.paidDate ? formatDate(order.paidDate) : "Not recorded"],
    ["Invoice", detail.invoice ? `${detail.invoice.documentNumber} · ${formatDate(detail.invoice.documentDate)}` : "No issued invoice"],
    [detail.invoice ? "Invoice taxable value" : "Estimated taxable value", money(detail.taxable)],
    [detail.invoice ? "Invoice GST" : "Estimated GST", money(detail.tax)],
    ["Return charge", money(order.returnFee ?? null)],
    ["Credit notes", detail.documents.filter(d => d.type === "credit_note").map(d => d.documentNumber).join(", ") || "None recorded"],
  ];
  if (can(state.role, "view:ca")) {
    facts.push(["Estimated product cost", money(detail.cost)], ["Estimated margin", money(detail.margin)]);
  }
  return <div className="order-register-detail space-y-4 bg-surface-container-low/50 p-4">
    <div>
      <p className="font-semibold">Order details · {order.orderReference}</p>
      <dl className="order-register-facts mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([label, value]) => <div key={label} className="order-register-fact rounded-lg border border-outline-variant bg-surface p-3">
          <dt className="text-xs text-on-surface-variant">{label}</dt>
          <dd className="mt-1 font-semibold">{value}</dd>
        </div>)}
      </dl>
      {can(state.role, "view:ca") ? <p className="mt-2 text-xs text-on-surface-variant">Margin uses taxable value less estimated product cost, plus recorded platform adjustments and less recorded return fees. Other fees and operating expenses may be missing. Returns, credit notes and cancellations have no margin estimate. The payout difference may include marketplace deductions.</p> : null}
    </div>
    <div className="order-register-journey rounded-lg border border-outline-variant bg-surface-container-low p-3">
      <p className="font-semibold">Order journey</p>
      <ol className="mt-2 space-y-1 text-sm">
        <li>{formatDate(order.orderDate)} · Order placed</li>
        {[...order.events].sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.createdAt.localeCompare(b.createdAt))
          .filter(event => event.status !== "ordered").map(event => <li key={event.id}>
            {formatDate(event.eventDate)} · {event.status.replaceAll("_", " ")}
            {event.amount != null ? ` · ${formatINR(event.amount)}` : ""}
          </li>)}
      </ol>
    </div>
  </div>;
}
