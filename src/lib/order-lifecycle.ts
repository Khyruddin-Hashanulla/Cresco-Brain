export function assumedDeliveryDate(shippedDate: string, assumedDays: number): string {
  const date = new Date(`${shippedDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + assumedDays);
  return date.toISOString().slice(0, 10);
}

export function expectedPayoutDate(deliveredDate: string, paymentDays: number): string {
  return assumedDeliveryDate(deliveredDate, paymentDays);
}

export function payoutDifference(actual: number, expected: number): number {
  return Math.round((actual - expected) * 100) / 100;
}
