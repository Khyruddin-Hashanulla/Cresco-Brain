export function isProvisionalPurchaseReference(reference: string): boolean {
  const value = reference.trim();
  return !value || value.toLowerCase() === "nil" || /^internal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
