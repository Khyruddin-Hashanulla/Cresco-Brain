"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
  Search,
  Landmark,
  Plus,
  FileDown,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useDemo } from "@/components/demo-provider";
import { Modal } from "@/components/modal";
import {
  AccessDenied,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  StatCard,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import {
  computeCashPosition,
  formatDate,
  formatINR,
} from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";
import { todayLocalDate } from "@/lib/returns";
import type { CashAdditionSource, Expense, ExpensePaymentStatus, NewCashAdditionInput, NewExpenseInput, PurchasePaymentMethod } from "@/lib/types";

export default function ExpensesPage() {
  const { state, recordExpense, recordCashAddition, updateExpense, markExpensePaid } = useDemo();
  const [modalOpen, setModalOpen] = useState(false);
  const [cashModalOpen, setCashModalOpen] = useState(false);
  useEffect(() => {
    const openFromDashboard = () => {
      if (window.location.hash !== "#add-expense" || !can(state.role, "manage:expenses")) return;
      setModalOpen(true);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    };
    openFromDashboard();
    window.addEventListener("hashchange", openFromDashboard);
    return () => window.removeEventListener("hashchange", openFromDashboard);
  }, [state.role]);
  const [notice, setNotice] = useState("");
  const [payExpenseId, setPayExpenseId] = useState<string | null>(null);
  const [editExpenseId, setEditExpenseId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [paymentModeFilter, setPaymentModeFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  if (!can(state.role, "view:expenses")) {
    return <AccessDenied role={ROLE_LABELS[state.role]} />;
  }

  const cash = computeCashPosition(state);
  const expenses = [...state.expenses].sort((a, b) => b.date.localeCompare(a.date));
  const expenseTypes = [...new Set(["Packaging", "Travel", "CA Fees", "Transport", "Porter", "Other", ...expenses.map((expense) => expense.type)])].sort((a, b) => a.localeCompare(b));
  const paymentModes = [...new Set(["Cash", "UPI", "Bank Transfer", ...expenses.map((expense) => expense.paymentMode)])].sort((a, b) => a.localeCompare(b));
  const filteredExpenses = expenses.filter((expense) =>
    (!search.trim() || (expense.description + " " + expense.type + " " + expense.paymentMode).toLowerCase().includes(search.trim().toLowerCase()))
    && (typeFilter === "all" || expense.type === typeFilter)
    && (paymentModeFilter === "all" || expense.paymentMode === paymentModeFilter)
    && (statusFilter === "all" || expenseStatus(expense) === statusFilter)
    && (!fromDate || expense.date >= fromDate)
    && (!toDate || expense.date <= toDate),
  );
  const filteredExpenseTotal = filteredExpenses.reduce((total, expense) => total + expense.amount, 0);
  const hasExpenseFilters = typeFilter !== "all" || paymentModeFilter !== "all" || statusFilter !== "all" || Boolean(fromDate || toDate || search);
  const canManage = can(state.role, "manage:expenses");
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filteredExpenses.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageExpenses = filteredExpenses.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="expenses-workspace space-y-5">
      <PageHeader
        title="Cash flow & business expenses"
        description="Track daily expenses, opening cash and recorded marketplace settlements."
        actions={<div className="flex flex-wrap gap-2">
          <a href="#cash-reconciliation" className={secondaryButtonClass}><Scale className="size-4" aria-hidden /> Review cash</a>
          {can(state.role, "manage:expenses") ? <button type="button" className={secondaryButtonClass} onClick={() => setCashModalOpen(true)}><ArrowDownLeft className="size-4" aria-hidden /> Add cash</button> : null}
          {canManage ? <button type="button" className={primaryButtonClass} onClick={() => { setEditExpenseId(null); setModalOpen(true); }}><Plus className="size-4" aria-hidden /> Add expense</button> : null}
        </div>}
      />

      {isReadOnly(state.role) ? <div className="expenses-notice"><ShieldCheck className="size-4 shrink-0" aria-hidden /> Read-only role. Expense review is available; posting is disabled.</div> : null}
      {notice ? <div role="status" className="rounded-xl border border-success-container bg-success-container px-4 py-3 text-sm text-on-success-container">{notice}</div> : null}
      {cash.closingCash < 0 ? <div className="expenses-warning" role="status">
        <AlertTriangle className="size-5 shrink-0" aria-hidden />
        <div className="flex-1"><strong>Estimated closing cash is negative ({formatINR(cash.closingCash)})</strong><p>Recorded outgoings exceed opening cash and receipts. Review missing receipts and opening cash.</p></div>
        {can(state.role, "manage:settings") ? <Link href="/settings" className={secondaryButtonClass}>Review opening cash</Link> : null}
      </div> : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Cash summary">
        <StatCard label="Opening cash" value={formatINR(cash.openingCash)} detail={`Workspace owner capital ${formatINR(state.workspace.capital)} · opening cash setting may differ`} icon={Landmark} tone="primary" />
        <StatCard label="Cash received" value={formatINR(cash.cashIn)} detail={`Invoices, marketplace payouts and cash additions (${formatINR(cash.cashAdditions)})`} icon={ArrowDownLeft} tone="success" />
        <StatCard label="Total outgoings" value={formatINR(cash.cashPurchases + cash.cashExpenses + cash.refunds)} detail="Paid purchases, cash expenses and refunds" icon={ArrowUpRight} tone="neutral" />
        <StatCard label="Estimated closing cash" value={formatINR(cash.closingCash)} detail="Recorded cash movements · reconciliation pending" icon={Wallet} tone={cash.closingCash >= 0 ? "success" : "error"} />
      </section>

      <section className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Income & outgoing breakdown" description="Recorded cash movements through the latest activity date." />
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <div className="expenses-breakdown"><h3 className="text-sm font-bold text-success">Cash inflows</h3>
              <CashRow label="Opening cash" value={formatINR(cash.openingCash)} />
              <CashRow label="Paid invoices" value={formatINR(cash.invoiceCash)} />
              <CashRow label="Marketplace payouts" value={formatINR(cash.marketplaceCash)} />
              <CashRow label="Cash added to business" value={formatINR(cash.cashAdditions)} />
            </div>
            <div className="expenses-breakdown"><h3 className="text-sm font-bold">Cash outgoings</h3>
              <CashRow label="Supplier payments" value={formatINR(cash.cashPurchases)} />
              <CashRow label="Cash expenses" value={formatINR(cash.cashExpenses)} />
              <CashRow label="Refunds" value={formatINR(cash.refunds)} />
              <CashRow label="Operating expenses (all statuses)" value={formatINR(cash.expenses)} muted />
            </div>
          </div>
        </Card>
        <Card>
          <div id="cash-reconciliation" className="scroll-mt-20">
            <CardHeader title="Cash & settlement reconciliation" description="Review the cash book estimate against your bank and settlement records." action={<Badge tone="warning">Review needed</Badge>} />
          </div>
          <div className="space-y-2 p-4 text-sm">
            <div className="expenses-breakdown"><CashRow label="Estimated closing cash" value={formatINR(cash.closingCash)} strong /></div>
            <div className="expenses-breakdown"><CashRow label="Recorded marketplace payouts" value={formatINR(cash.marketplaceCash)} /></div>
            <p className="text-xs leading-5 text-on-surface-variant">Recorded payouts are included once. Unrecorded settlements and bank charges remain outside this estimate.</p>
            {cash.incompletePayoutChecks > 0 ? <p className="text-xs text-error">{cash.incompletePayoutChecks} payout checks need review.</p> : null}
            {cash.missingMarketplaceReceipts > 0 ? <p className="text-xs text-error">{cash.missingMarketplaceReceipts} paid orders lack a recorded receipt amount.</p> : null}
            <Link href="/sales" className="expenses-link">Review sales and payouts →</Link>
          </div>
        </Card>
      </section>

      {(state.workspace.settings?.cash_additions?.length ?? 0) > 0 ? <Card>
        <CardHeader title="Cash additions" description="Owner contributions and other cash received, recorded separately from sales receipts." />
        <div className="overflow-x-auto">
          <table className="expenses-table">
            <thead><tr><th>Date</th><th>Source</th><th>Note</th><th>Method</th><th className="text-right">Amount</th></tr></thead>
            <tbody>{[...(state.workspace.settings?.cash_additions ?? [])].sort((a, b) => b.date.localeCompare(a.date)).map((addition) => <tr key={addition.id}>
              <td>{formatDate(addition.date)}</td><td><strong>{addition.source}</strong></td><td>{addition.note || "—"}</td><td>{addition.paymentMode}</td>
              <td className="text-right font-bold tabular-nums">{formatINR(addition.amount)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </Card> : null}

      <Card>
        <CardHeader title="Expense register" description={`Operating expenses · ${expenses.length} entries · ${expenses.filter((expense) => expenseStatus(expense) === "unpaid").length} unpaid`} />
        <div className="expenses-filters">
          <label className="expenses-search"><Search className="size-4" aria-hidden /><input aria-label="Search expenses" placeholder="Search description or category..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
          <label>Category <select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }}><option value="all">All categories</option>{expenseTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label>Method <select value={paymentModeFilter} onChange={(event) => { setPaymentModeFilter(event.target.value); setPage(1); }}><option value="all">All methods</option>{paymentModes.map((mode) => <option key={mode}>{mode}</option>)}</select></label>
          <label>Status <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="settlement">Settlement / excluded</option></select></label>
          <label>From <input type="date" value={fromDate} max={toDate || undefined} onChange={(event) => { setFromDate(event.target.value); setPage(1); }} /></label>
          <label>To <input type="date" value={toDate} min={fromDate || undefined} onChange={(event) => { setToDate(event.target.value); setPage(1); }} /></label>
          <button type="button" className={secondaryButtonClass} disabled={!fromDate || !toDate || fromDate > toDate}
            title={!fromDate || !toDate ? "Choose both From and To dates to prepare the report" : "Open the report print dialog and save it as a PDF"}
            onClick={() => openExpensePdfReport(expenses.filter((expense) => expense.date >= fromDate && expense.date <= toDate), fromDate, toDate)}>
            <FileDown className="size-4" aria-hidden /> Export PDF
          </button>
          {hasExpenseFilters ? <button type="button" className={secondaryButtonClass} onClick={() => { setSearch(""); setTypeFilter("all"); setPaymentModeFilter("all"); setFromDate(""); setToDate(""); setStatusFilter("all"); setPage(1); }}>Clear filters</button> : null}
        </div>
        {pageExpenses.length === 0 ? <p className="p-6 text-sm text-on-surface-variant">{expenses.length ? "No expenses match these filters." : "No expenses recorded yet. Add an expense to get started."}</p> : <div className="overflow-x-auto">
          <table className="expenses-table">
            <thead><tr><th>Expense date</th><th>Expense & category</th><th>Payment method</th><th>Status</th><th className="text-right">Amount</th>{canManage ? <th>Actions</th> : null}</tr></thead>
            <tbody>{pageExpenses.map((expense) => <tr key={expense.id}>
              <td>{formatDate(expense.date)}</td>
              <td><strong>{expense.description || expense.type}</strong><span className="expenses-detail">{expense.type}</span></td>
              <td>{expenseStatus(expense) === "paid" ? expense.paymentMode : "—"}{expenseStatus(expense) === "paid" ? <span className="expenses-detail">{formatDate(expense.paymentDate ?? expense.date)}</span> : null}</td>
              <td><Badge tone={expenseStatus(expense) === "paid" ? "success" : expenseStatus(expense) === "unpaid" ? "warning" : "neutral"}>{expenseStatus(expense) === "paid" ? "Paid" : expenseStatus(expense) === "unpaid" ? "Unpaid" : "Settlement / excluded"}</Badge></td>
              <td className="text-right font-bold tabular-nums">{formatINR(expense.amount)}</td>
              {canManage ? <td><div className="flex flex-wrap gap-2">
                {expenseStatus(expense) === "unpaid" ? <button type="button" className={secondaryButtonClass} onClick={() => setPayExpenseId(expense.id)}>Record payment</button> : null}
                {(expense.paymentStatus || expense.includeInCashFlow) ? <button type="button" className={secondaryButtonClass} onClick={() => { setEditExpenseId(expense.id); setModalOpen(true); }}>Edit</button> : null}
              </div></td> : null}
            </tr>)}</tbody>
          </table>
        </div>}
        <div className="expenses-pagination"><span>Showing {pageExpenses.length} of {filteredExpenses.length} expenses · Total {formatINR(filteredExpenseTotal)}</span><div className="flex gap-2">
          <button type="button" className={secondaryButtonClass} disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <button type="button" className={secondaryButtonClass} disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
        </div></div>
      </Card>

      {modalOpen ? <ExpenseModal
        open
        initialDate={todayLocalDate()}
        expense={state.expenses.find((item) => item.id === editExpenseId)}
        onClose={() => setModalOpen(false)}
        isDemo={state.workspace.isDemo}
        onSave={(input) => {
          if (!(editExpenseId ? updateExpense(editExpenseId, input) : recordExpense(input))) return false;
          setModalOpen(false);
          setNotice(editExpenseId ? "Expense updated. Cash and reports have been recalculated." : "Expense recorded. Cash and reports have been updated.");
          return true;
        }}
      /> : null}
      {cashModalOpen ? <CashAdditionModal
        onClose={() => setCashModalOpen(false)}
        onSave={(input) => {
          if (!recordCashAddition(input)) return false;
          setCashModalOpen(false);
          setNotice("Cash addition recorded. Estimated closing cash has been recalculated.");
          return true;
        }}
      /> : null}
      {payExpenseId ? (() => {
        const expense = state.expenses.find((item) => item.id === payExpenseId);
        if (!expense) return null;
        return <ExpensePaymentModal expense={expense} onClose={() => setPayExpenseId(null)} onSave={(date, method) => {
          if (!markExpensePaid(expense.id, date, method)) return false;
          setPayExpenseId(null);
          setNotice("Payment recorded. Cash balance updated.");
          return true;
        }} />;
      })() : null}
    </div>
  );
}

function openExpensePdfReport(expenses: Expense[], fromDate: string, toDate: string) {
  const reportWindow = window.open("", "_blank", "popup,width=1000,height=760");
  if (!reportWindow) {
    window.alert("Your browser blocked the report window. Allow pop-ups for Cresco Brain, then try again.");
    return;
  }
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
  const rows = [...expenses].sort((a, b) => a.date.localeCompare(b.date)).map((expense) => {
    const status = expenseStatus(expense);
    const statusLabel = status === "paid" ? "Paid" : status === "unpaid" ? "Unpaid" : "Settlement / excluded";
    return `<tr><td>${escapeHtml(formatDate(expense.date))}</td><td>${escapeHtml(expense.description || expense.type)}</td><td>${escapeHtml(expense.type)}</td><td>${escapeHtml(statusLabel)}</td><td>${escapeHtml(status === "paid" ? expense.paymentMode : "—")}</td><td class="amount">${escapeHtml(formatINR(expense.amount))}</td></tr>`;
  }).join("");
  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const paid = expenses.filter((expense) => expenseStatus(expense) === "paid").reduce((sum, expense) => sum + expense.amount, 0);
  const unpaid = expenses.filter((expense) => expenseStatus(expense) === "unpaid").reduce((sum, expense) => sum + expense.amount, 0);
  const settlement = expenses.filter((expense) => expenseStatus(expense) === "settlement").reduce((sum, expense) => sum + expense.amount, 0);
  reportWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Expense Report | Cresco Brain</title><style>
    *{box-sizing:border-box}body{margin:0;padding:36px;color:#17271d;font:14px/1.45 Arial,sans-serif}header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;border-bottom:2px solid #355b25;padding-bottom:18px}h1{margin:0 0 5px;font-size:26px}p{margin:0;color:#536458}.brand{font-weight:700;color:#355b25;letter-spacing:.06em}.range{margin-top:6px;font-weight:700;color:#24392b}.generated{font-size:12px;text-align:right}.summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:22px 0}.metric{border:1px solid #d4dfd0;border-radius:8px;padding:12px;background:#f5f8f2}.metric span{display:block;color:#526657;font-size:11px}.metric strong{display:block;margin-top:5px;font-size:17px}table{width:100%;border-collapse:collapse;font-size:12px}th{background:#e8efe3;text-align:left;color:#24392b}th,td{padding:9px 8px;border-bottom:1px solid #dce5d9;vertical-align:top}.amount{text-align:right;white-space:nowrap;font-weight:700}footer{margin-top:18px;padding-top:10px;border-top:1px solid #d4dfd0;color:#536458;font-size:11px}.empty{padding:24px;text-align:center;border:1px solid #d4dfd0;border-radius:8px}@page{size:A4 portrait;margin:14mm}@media print{body{padding:0}.summary{break-inside:avoid}tr{break-inside:avoid}header{break-inside:avoid}}
    </style></head><body><header><div><p class="brand">CRESCO BRAIN · EXPENSES &amp; CASH</p><h1>Expense report</h1><p class="range">${escapeHtml(formatDate(fromDate))} to ${escapeHtml(formatDate(toDate))}</p></div><p class="generated">Generated ${escapeHtml(formatDate(todayLocalDate()))}<br>${expenses.length} ${expenses.length === 1 ? "expense" : "expenses"}</p></header><section class="summary"><div class="metric"><span>Total recorded expenses</span><strong>${escapeHtml(formatINR(total))}</strong></div><div class="metric"><span>Paid</span><strong>${escapeHtml(formatINR(paid))}</strong></div><div class="metric"><span>Unpaid</span><strong>${escapeHtml(formatINR(unpaid))}</strong></div><div class="metric"><span>Settlement / excluded</span><strong>${escapeHtml(formatINR(settlement))}</strong></div></section>${expenses.length ? `<table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Status</th><th>Method</th><th class="amount">Amount</th></tr></thead><tbody>${rows}</tbody></table>` : `<div class="empty">No expenses were recorded in this date range.</div>`}<footer>This report includes all recorded expenses within the selected date range, across all categories and statuses. Amounts are based on records in Cresco Brain.</footer></body></html>`);
  reportWindow.document.close();
  reportWindow.focus();
  window.setTimeout(() => reportWindow.print(), 250);
}

function CashRow({
  label,
  value,
  muted,
  strong,
}: {
  label: string;
  value: string;
  muted?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className={muted ? "text-on-surface-variant" : "text-on-surface"}>{label}</span>
      <span
        className={
          strong
            ? "font-display text-[16px] font-bold tabular-nums text-on-surface"
            : "font-bold tabular-nums text-on-surface"
        }
      >
        {value}
      </span>
    </div>
  );
}

const EXPENSE_METHODS: PurchasePaymentMethod[] = ["Cash", "UPI", "Bank Transfer", "NEFT / RTGS / IMPS", "Cheque", "Other"];

function CashAdditionModal({ onClose, onSave }: {
  onClose: () => void;
  onSave: (input: NewCashAdditionInput) => boolean;
}) {
  const today = todayLocalDate();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState<CashAdditionSource>("Owner contribution");
  const [paymentMode, setPaymentMode] = useState<PurchasePaymentMethod>("Cash");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  return <Modal open onClose={onClose} title="Add cash to business" description="Record money received outside sales. This raises estimated closing cash and keeps the source traceable." panelClassName="expenses-app-modal">
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!onSave({ date, amount: Number(amount), source, paymentMode, note })) setError("Enter a valid date and an amount greater than zero.");
    }}>
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Date received
          <input className={inputClass} type="date" required max={today} value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Amount (₹)
          <input className={inputClass} type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Enter amount" />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Source
          <select className={inputClass} value={source} onChange={(event) => setSource(event.target.value as CashAdditionSource)}>
            <option>Owner contribution</option><option>Cash transfer</option><option>Other cash received</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Received by
          <select className={inputClass} value={paymentMode} onChange={(event) => setPaymentMode(event.target.value as PurchasePaymentMethod)}>
            {EXPENSE_METHODS.map((method) => <option key={method}>{method}</option>)}
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-sm font-semibold">Reference or note (optional)
        <input className={inputClass} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Owner funded working capital" maxLength={240} />
      </label>
      <p className="text-xs leading-5 text-on-surface-variant">Opening cash is the starting balance in Settings. Use this form for cash received after that starting point; closing cash is calculated automatically.</p>
      <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryButtonClass}>Save cash addition</button>
      </div>
    </form>
  </Modal>;
}

function expenseStatus(expense: Expense): ExpensePaymentStatus {
  return expense.paymentStatus ?? (expense.includeInCashFlow ? "paid" : "settlement");
}

function ExpenseModal({ onClose, onSave, isDemo, initialDate, expense }: {
  open: boolean;
  onClose: () => void;
  isDemo: boolean;
  initialDate: string;
  expense?: Expense;
  onSave: (input: NewExpenseInput) => boolean;
}) {
  const [date, setDate] = useState(expense?.date ?? initialDate);
  const [type, setType] = useState(expense?.type ?? "Packaging");
  const [description, setDescription] = useState(expense?.description ?? "");
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [paymentStatus, setPaymentStatus] = useState<ExpensePaymentStatus>(expense ? expenseStatus(expense) : "paid");
  const [paymentDate, setPaymentDate] = useState(expense?.paymentDate ?? "");
  const [paymentMode, setPaymentMode] = useState<PurchasePaymentMethod>(expense?.paymentMode ?? "Cash");
  const [error, setError] = useState("");

  return <Modal open onClose={onClose} title={expense ? "Edit expense" : isDemo ? "Add a demo expense" : "Record an expense"}
    description="Enter the cost once. Choose how it was paid to keep cash accurate." panelClassName="expenses-app-modal">
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      const saved = onSave({
        date, type, description, amount: Number(amount), paymentMode: paymentStatus === "paid" ? paymentMode : "Other",
        paymentStatus, paymentDate: paymentStatus === "paid" ? paymentDate || date : undefined,
      });
      if (!saved) setError("Check the date and amount, then try again.");
    }}>
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Expense date
          <input className={inputClass} type="date" required max={initialDate} value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Category
          <select className={inputClass} value={type} onChange={(event) => setType(event.target.value)}>
            {[...new Set(["Packaging", "Transport", "Travel", "CA Fees", "Porter", "Rent", "Utilities", "Return shipping fee", "Other", type])].map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Amount (₹)
          <input className={inputClass} type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Enter amount" />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Payment
          <select className={inputClass} value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value as ExpensePaymentStatus)}>
            <option value="paid">Paid separately</option><option value="unpaid">Pay later</option>
            <option value="settlement">Deducted from marketplace payout</option>
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-sm font-semibold">Description (optional)
        <input className={inputClass} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. Packing boxes" />
      </label>
      {paymentStatus === "paid" ? <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Payment date
          <input className={inputClass} type="date" required max={initialDate} value={paymentDate || date} onChange={(event) => setPaymentDate(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Payment method
          <select className={inputClass} value={paymentMode} onChange={(event) => setPaymentMode(event.target.value as PurchasePaymentMethod)}>
            {EXPENSE_METHODS.map((method) => <option key={method}>{method}</option>)}
          </select>
        </label>
      </div> : <p className="text-xs text-on-surface-variant">{paymentStatus === "unpaid"
        ? "The expense is recorded now. Cash changes when you record its payment."
        : "The cost is recorded. Cash is not deducted again because it is included in the payout."}</p>}
      <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryButtonClass}>{expense ? "Save changes" : "Save expense"}</button>
      </div>
    </form>
  </Modal>;
}

function ExpensePaymentModal({ expense, onClose, onSave }: {
  expense: Expense;
  onClose: () => void;
  onSave: (date: string, method: PurchasePaymentMethod) => boolean;
}) {
  const today = todayLocalDate();
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<PurchasePaymentMethod>("Cash");
  const [error, setError] = useState("");
  return <Modal open onClose={onClose} title="Record expense payment" description={`${expense.type} · ${formatINR(expense.amount)}`} panelClassName="expenses-app-modal">
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!onSave(date, method)) setError("Payment could not be recorded. Check the date and expense status.");
    }}>
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
      <label className="grid gap-1 text-sm font-semibold">Payment date
        <input className={inputClass} type="date" required max={today} value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Payment method
        <select className={inputClass} value={method} onChange={(event) => setMethod(event.target.value as PurchasePaymentMethod)}>
          {EXPENSE_METHODS.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancel</button>
        <button type="submit" className={primaryButtonClass}>Save payment</button>
      </div>
    </form>
  </Modal>;
}
