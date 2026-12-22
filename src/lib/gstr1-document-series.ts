import type { DemoState } from "./types";

export type SeriesConfirmation = { cancelled: string; confirmed: boolean };
export type SeriesConfirmations = Record<string, SeriesConfirmation>;

function serialParts(number: string) {
  const match = /^(.*?)(\d+)$/.exec(number);
  if (!match || match[2].length > 12) return null;
  return { prefix: match[1], width: match[2].length, value: Number(match[2]) };
}

export function buildGstr1DocumentSeries(state: DemoState, month: string, confirmations: SeriesConfirmations) {
  const issues: string[] = [];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { rows: [], issues: ["Choose a valid month."], ready: false };
  const docs = state.saleDocuments.filter(d => d.documentDate.startsWith(month) && d.status !== "draft");
  const groups = new Map<string, typeof docs>();
  const seen = new Set<string>();
  for (const doc of docs) {
    const number = doc.documentNumber.trim();
    if (!number) { issues.push("A document has no serial number."); continue; }
    const duplicate = number.toUpperCase();
    if (seen.has(duplicate)) issues.push(`Duplicate document number ${number}.`);
    seen.add(duplicate);
    const parts = serialParts(number);
    const key = JSON.stringify([doc.type, parts ? parts.prefix : number, parts?.width ?? 0]);
    groups.set(key, [...(groups.get(key) ?? []), doc]);
  }
  const rows = [...groups.entries()].map(([key, group]) => {
    const parts = serialParts(group[0].documentNumber.trim());
    const sorted = [...group].sort((a, b) => parts
      ? (serialParts(a.documentNumber.trim())?.value ?? 0) - (serialParts(b.documentNumber.trim())?.value ?? 0)
      : a.documentNumber.localeCompare(b.documentNumber));
    const first = sorted[0].documentNumber.trim();
    const last = sorted[sorted.length - 1].documentNumber.trim();
    const low = serialParts(first)?.value ?? 0;
    const high = serialParts(last)?.value ?? 0;
    const total = parts ? high - low + 1 : group.length;
    const knownCancelled = group.filter(d => d.status === "cancelled").length;
    const issued = group.filter(d => d.status === "issued").length;
    const gaps = Math.max(0, total - group.length);
    const overlaps = parts ? state.saleDocuments.some(d => {
      const p = serialParts(d.documentNumber.trim());
      return d.status !== "draft" && !d.documentDate.startsWith(month) && d.type === group[0].type &&
        p?.prefix === parts.prefix && p.width === parts.width && p.value >= low && p.value <= high;
    }) : false;
    const answer = confirmations[key];
    const cancelled = answer && /^\d+$/.test(answer.cancelled) ? Number(answer.cancelled) : null;
    const valid = Boolean(answer?.confirmed && cancelled !== null && Number.isSafeInteger(cancelled) &&
      cancelled >= knownCancelled && cancelled <= total && total - cancelled === issued && !overlaps);
    if (!valid) issues.push(`${first}–${last}: reconcile the range and cancelled count.`);
    return { key, type: group[0].type, from: first, to: last, total, knownCancelled, issued, gaps, overlaps, cancelled, valid };
  });
  if (!rows.length) issues.push("No recorded sales documents for this month.");
  return { rows, issues, ready: rows.length > 0 && issues.length === 0 };
}
