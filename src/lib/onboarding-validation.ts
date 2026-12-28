export function parseGstinRegistration(
  status: string,
  value: string,
  stateCode: string,
): { gstin: string | null; error: string | null } {
  if (status === "no") return { gstin: null, error: null };
  if (status !== "yes") return { gstin: null, error: "Choose whether your business has a GSTIN." };

  const gstin = value.trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin)) {
    return { gstin: null, error: "Enter a valid 15-character GSTIN, or choose No if your business is not GST-registered." };
  }
  if (!/^\d{2}$/.test(stateCode) || gstin.slice(0, 2) !== stateCode) {
    return { gstin: null, error: "The first two GSTIN digits must match your selected home state." };
  }
  return { gstin, error: null };
}

export function parseOwnerCapital(value: string): number | null {
  if (!value.trim()) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}
