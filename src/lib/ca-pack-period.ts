export const caPackSections = [
  "overview", "gst-summary", "sales-documents", "purchase-gst",
  "reconciliation", "filing-review", "exports",
] as const;

export type CaPackSection = (typeof caPackSections)[number];
export type CaPeriodMode = "month" | "quarter" | "year" | "custom";

export function isCaPackSection(value: string): value is CaPackSection {
  return (caPackSections as readonly string[]).includes(value);
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseCaPackPeriod(query: Record<string, string | string[] | undefined>): {
  initialMode: CaPeriodMode;
  initialFrom: string;
  initialTo: string;
} {
  const mode = typeof query.mode === "string" ? query.mode : "";
  const from = typeof query.from === "string" ? query.from : "";
  const to = typeof query.to === "string" ? query.to : "";
  const validMode = mode === "month" || mode === "quarter" || mode === "year" || mode === "custom";
  if (!validMode || !validDate(from) || !validDate(to) || from > to) {
    return { initialMode: "month", initialFrom: "", initialTo: "" };
  }
  return { initialMode: mode, initialFrom: from, initialTo: to };
}
