"use client";

import { useState } from "react";
import {
  Banknote,
  CircleDollarSign,
  Landmark,
  Plus,
  Receipt,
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
import type { Expense, ExpensePaymentStatus, NewExpenseInput, PurchasePaymentMethod } from "@/lib/types";

export default function ExpensesPage() {
  const { state, recordExpense, updateExpense, markExpensePaid } = useDemo();
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [payExpenseId, setPayExpenseId] = useState<string | null>(null);
  const [editExpenseId, setEditExpenseId] = useState<string | null>(null);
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
    (typeFilter === "all" || expense.type === typeFilter)
    && (paymentModeFilter === "all" || expense.paymentMode === paymentModeFilter)
    && (statusFilter === "all" || expenseStatus(expense) === statusFilter)
    && (!fromDate || expense.date >= fromDate)
    && (!toDate || expense.date <= toDate),
  );
  const filteredExpenseTotal = filteredExpenses.reduce((total, expense) => total + expense.amount, 0);
  const hasExpenseFilters = typeFilter !== "all" || paymentModeFilter !== "all" || statusFilter !== "all" || Boolean(fromDate || toDate);
  const canManage = can(state.role, "manage:expenses");

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Cash & operating costs"
        title="Expenses and cash position"
        description="Record business expenses and review the cash estimate. Reconcile recorded marketplace remittances with settlement reports and bank statements."
        actions={
          canManage ? (
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => { setEditExpenseId(null); setModalOpen(true); }}
            >
              <Plus className="size-4" aria-hidden />
              Add expense
            </button>
          ) : null
        }
      />

      {isReadOnly(state.role) ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#cfe3ff] bg-[#edf6ff] px-4 py-3 text-[12px] leading-5 text-[#003352]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Read-only role. Expense review is available; posting is disabled.
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-xl border border-success-container bg-success-container px-4 py-3 text-[12px] leading-5 text-on-success-container">
          {notice}
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Opening cash"
          value={formatINR(cash.openingCash)}
          detail={`Owner capital ${formatINR(state.workspace.capital)} · opening cash setting takes precedence when set`}
          icon={Landmark}
          tone="primary"
        />
        <StatCard
          label="Operating expenses"
          value={formatINR(cash.expenses)}
          detail={`${expenses.length} entries · ${expenses.filter((expense) => expenseStatus(expense) === "unpaid").length} unpaid`}
          icon={Receipt}
          tone="neutral"
        />
        <StatCard
          label="Cash received"
          value={formatINR(cash.cashIn - cash.refunds)}
          detail="Recorded receipts and payouts less refunds"
          icon={Banknote}
          tone="success"
        />
        <StatCard
          label="Estimated closing cash"
          value={formatINR(cash.closingCash)}
          detail="Recorded cash movements · bank reconciliation pending"
          icon={Wallet}
          tone={cash.closingCash >= 0 ? "success" : "error"}
        />
      </section>

      <section className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader
            title="Expense register"
            description="Record paid, unpaid or settlement-deducted costs. Cash updates on the payment date."
          />
          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-outline-variant px-5 py-3">
            <p className="text-[12px] text-on-surface-variant">
              Showing {filteredExpenses.length} of {expenses.length} entries · Filtered total {formatINR(filteredExpenseTotal)}
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-[11px] font-semibold text-on-surface-variant" htmlFor="expense-type-filter">
                Type
                <select id="expense-type-filter" className={inputClass} value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                  <option value="all">All types</option>
                  {expenseTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-[11px] font-semibold text-on-surface-variant" htmlFor="expense-from-date">
                From date
                <input id="expense-from-date" type="date" className={inputClass} value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} />
              </label>
              <label className="grid gap-1 text-[11px] font-semibold text-on-surface-variant" htmlFor="expense-to-date">
                To date
                <input id="expense-to-date" type="date" className={inputClass} value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} />
              </label>
              <label className="grid gap-1 text-[11px] font-semibold text-on-surface-variant" htmlFor="expense-payment-filter">
                Payment mode
                <select id="expense-payment-filter" className={inputClass} value={paymentModeFilter} onChange={(event) => setPaymentModeFilter(event.target.value)}>
                  <option value="all">All modes</option>
                  {paymentModes.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-[11px] font-semibold text-on-surface-variant">Payment status
                <select className={inputClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="all">All statuses</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option>
                  <option value="settlement">Settlement / excluded</option>
                </select>
              </label>
              {hasExpenseFilters ? <button type="button" className={secondaryButtonClass} onClick={() => { setTypeFilter("all"); setPaymentModeFilter("all"); setFromDate(""); setToDate(""); setStatusFilter("all"); }}>Clear filters</button> : null}
            </div>
          </div>
          {expenses.length === 0 ? (
            <div className="border-t border-outline-variant px-5 py-8 text-center">
              <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-surface-container-low text-primary">
                <Receipt className="size-5" aria-hidden />
              </span>
              <h3 className="mt-3 text-sm font-semibold text-on-surface">No expenses recorded yet</h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-on-surface-variant">
                Add an expense to see it here. You can record operating costs even when they are not paid from cash.
              </p>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="border-t border-outline-variant px-5 py-8 text-center text-[13px] text-on-surface-variant">
              No expenses match these filters.
            </div>
          ) : <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="bg-surface-container-low text-[11px] uppercase tracking-[0.3px] text-on-surface-variant">
                <tr>
                  <th className="px-5 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Type</th>
                  <th className="px-3 py-2.5 font-bold">Description</th>
                  <th className="px-3 py-2.5 font-bold">Payment</th>
                  <th className="px-5 py-2.5 text-right font-bold">Amount</th>
                  {canManage ? <th className="px-3 py-2.5 font-bold">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {filteredExpenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-surface-container-low/60">
                    <td className="px-5 py-3 text-on-surface-variant">
                      {formatDate(expense.date)}
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone="neutral">{expense.type}</Badge>
                    </td>
                    <td className="px-3 py-3 text-on-surface">{expense.description}</td>
                    <td className="px-3 py-3 text-on-surface-variant">
                      <Badge tone={expenseStatus(expense) === "paid" ? "success" : expenseStatus(expense) === "unpaid" ? "warning" : "neutral"}>
                        {expenseStatus(expense) === "paid" ? "Paid" : expenseStatus(expense) === "unpaid" ? "Unpaid" : "Settlement / excluded"}
                      </Badge>
                      {expenseStatus(expense) === "paid" ? <p className="mt-1 text-xs">{expense.paymentMode} · {formatDate(expense.paymentDate ?? expense.date)}</p> : null}
                    </td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums">
                      {formatINR(expense.amount)}
                    </td>
                    {canManage ? <td className="px-3 py-3"><div className="flex flex-wrap gap-2">
                      {expenseStatus(expense) === "unpaid" ? <button type="button" className={secondaryButtonClass} onClick={() => setPayExpenseId(expense.id)}>Record payment</button> : null}
                      {(expense.paymentStatus || expense.includeInCashFlow) ? <button type="button" className={secondaryButtonClass}
                        onClick={() => { setEditExpenseId(expense.id); setModalOpen(true); }}>Edit</button> : null}
                    </div></td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
        </Card>

        <Card>
          <CardHeader
            title="Cash reconciliation"
            description="A working estimate, not a bank reconciliation."
            action={<Badge tone="warning">Partial</Badge>}
          />
          <div className="space-y-1 px-5 py-4 text-[13px]">
            <CashRow label="Opening cash" value={formatINR(cash.openingCash)} />
            <CashRow label="Add: paid invoices" value={formatINR(cash.invoiceCash)} />
            <CashRow label="Add: recorded marketplace payouts" value={formatINR(cash.marketplaceCash)} />
            <CashRow
              label="Less: credit-note refunds"
              value={`- ${formatINR(cash.refunds)}`}
              muted
            />
            <CashRow
              label="Less: paid purchases"
              value={`- ${formatINR(cash.cashPurchases)}`}
              muted
            />
            <CashRow
              label="Less: cash expenses"
              value={`- ${formatINR(cash.cashExpenses)}`}
              muted
            />
            <div className="border-t border-outline-variant pt-2">
              <CashRow
                label="Estimated closing cash"
                value={formatINR(cash.closingCash)}
                strong
              />
            </div>
          </div>
          <div className="border-t border-outline-variant px-5 py-3">
            <div className="flex items-start gap-2 rounded-lg bg-warning-container px-3 py-2 text-[11px] leading-4 text-on-warning-container">
              <CircleDollarSign className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Recorded payouts are included once. Unrecorded settlements and bank charges remain outside this estimate.
              {cash.incompletePayoutChecks > 0 ? ` ${cash.incompletePayoutChecks} payout checks need review.` : ""}
              {cash.missingMarketplaceReceipts > 0 ? ` ${cash.missingMarketplaceReceipts} paid orders lack a recorded receipt amount.` : ""}
            </div>
          </div>
        </Card>
      </section>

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
    description="Enter the cost once. Choose how it was paid to keep cash accurate.">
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
  return <Modal open onClose={onClose} title="Record expense payment" description={`${expense.type} · ${formatINR(expense.amount)}`}>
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
