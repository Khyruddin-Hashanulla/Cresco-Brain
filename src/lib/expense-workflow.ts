import { isValidIsoDate, round2 } from "./accounting.ts";
import type { Expense, NewExpenseInput } from "./types";

export function validateExpense(input: NewExpenseInput): string | null {
  if (!isValidIsoDate(input.date)) return "Enter a valid expense date.";
  if (!input.type.trim()) return "Choose an expense category.";
  if (!Number.isFinite(input.amount) || round2(input.amount) <= 0) return "Enter an amount greater than zero.";
  if ((input.paymentStatus ?? "paid") === "paid" && !isValidIsoDate(input.paymentDate ?? input.date)) {
    return "Enter a valid payment date.";
  }
  return null;
}

export function makeExpense(input: NewExpenseInput, id: string): Expense {
  const paymentStatus = input.paymentStatus ?? "paid";
  return {
    id, date: input.date, type: input.type.trim(), description: input.description.trim() || input.type.trim(),
    amount: round2(input.amount), paymentMode: input.paymentMode, paymentStatus,
    includeInCashFlow: paymentStatus === "paid",
    ...(paymentStatus === "paid" ? { paymentDate: input.paymentDate ?? input.date } : {}),
  };
}

export function markExpensePaid(expense: Expense, date: string, method: Expense["paymentMode"]): Expense | null {
  if (expense.paymentStatus !== "unpaid" || !isValidIsoDate(date)) return null;
  return { ...expense, paymentStatus: "paid", paymentDate: date, paymentMode: method, includeInCashFlow: true };
}
