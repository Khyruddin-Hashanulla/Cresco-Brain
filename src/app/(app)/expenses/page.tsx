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
  Label,
  PageHeader,
  StatCard,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import {
  computeCashPosition,
  formatDate,
  formatINR,
} from "@/lib/accounting";
import { can, isReadOnly, ROLE_LABELS } from "@/lib/permissions";

export default function ExpensesPage() {
  const { state, recordExpense } = useDemo();
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState("");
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
    && (!fromDate || expense.date >= fromDate)
    && (!toDate || expense.date <= toDate),
  );
  const filteredExpenseTotal = filteredExpenses.reduce((total, expense) => total + expense.amount, 0);
  const hasExpenseFilters = typeFilter !== "all" || paymentModeFilter !== "all" || Boolean(fromDate || toDate);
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
              onClick={() => setModalOpen(true)}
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
          detail={`${expenses.length} entries`}
          icon={Receipt}
          tone="neutral"
        />
        <StatCard
          label="Cash received"
          value={formatINR(cash.cashIn - cash.refunds)}
          detail="Paid invoices and recorded marketplace payouts less refunds"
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
            description="Include in cash flow is explicit; an expense can exist for P&L without reducing the cash ledger."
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
              {hasExpenseFilters ? <button type="button" className={secondaryButtonClass} onClick={() => { setTypeFilter("all"); setPaymentModeFilter("all"); setFromDate(""); setToDate(""); }}>Clear filters</button> : null}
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
                  <th className="px-3 py-2.5 font-bold">Mode</th>
                  <th className="px-5 py-2.5 text-right font-bold">Amount</th>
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
                    <td className="px-3 py-3 text-on-surface-variant">{expense.paymentMode}</td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums">
                      {formatINR(expense.amount)}
                    </td>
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

      <ExpenseModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        isDemo={state.workspace.isDemo}
        onSave={(input) => {
          recordExpense(input);
          setModalOpen(false);
          setNotice(state.workspace.isDemo ? "Expense added to the demo cash ledger." : "Expense saved to your Supabase workspace.");
        }}
      />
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

function ExpenseModal({
  open,
  onClose,
  onSave,
  isDemo,
}: {
  open: boolean;
  onClose: () => void;
  isDemo: boolean;
  onSave: (input: {
    date: string;
    type: string;
    description: string;
    amount: number;
    paymentMode: "Cash" | "UPI" | "Bank Transfer";
  }) => void;
}) {
  const [date, setDate] = useState("");
  const [type, setType] = useState("Packaging");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState<"Cash" | "UPI" | "Bank Transfer">("Cash");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isDemo ? "Add a demo expense" : "Record an expense"}
      description={isDemo ? "Expenses are cash-flow items by default. Demo only." : "Record an expense in your workspace and include it in cash flow."}
    >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const amountValue = Number(amount);
            if (amountValue <= 0) {
              return;
            }
            onSave({
              date,
              type,
              description: description.trim() || type,
              amount: amountValue,
              paymentMode,
            });
          }}
        >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="expense-date">
              Date
            </label>
            <input
              id="expense-date"
              type="date"
              className={inputClass}
              value={date}
              required
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="expense-type">
              Type
            </label>
            <select
              id="expense-type"
              className={inputClass}
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              {["Packaging", "Travel", "CA Fees", "Transport", "Porter", "Other"].map(
                (item) => (
                  <option key={item}>{item}</option>
                ),
              )}
            </select>
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="expense-description">
            Description
          </label>
          <input
            id="expense-description"
            className={inputClass}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="e.g. Packaging tape and boxes"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className={labelClass} htmlFor="expense-amount">
              Amount (₹)
            </Label>
            <input
              id="expense-amount"
              type="number"
              min="0.01"
              step="0.01"
              className={inputClass}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <p className="mt-1 text-[10px] text-on-surface-variant">
              Must be greater than 0
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="expense-mode">
              Payment mode
            </label>
            <select
              id="expense-mode"
              className={inputClass}
              value={paymentMode}
              onChange={(event) =>
                setPaymentMode(event.target.value as "Cash" | "UPI" | "Bank Transfer")
              }
            >
              <option>Cash</option>
              <option>UPI</option>
              <option>Bank Transfer</option>
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-outline-variant pt-4">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButtonClass}>
            Add expense
          </button>
        </div>
      </form>
    </Modal>
  );
}
