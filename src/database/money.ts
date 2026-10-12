/**
 * SQLite stores monetary values as integer fen (cents). The public API keeps
 * values in yuan so the existing UI can continue to display normal decimals.
 */
export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) {
    throw new Error('金额必须是有效数字');
  }
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) {
    return 0;
  }
  return cents / 100;
}

/** Accepts either a yuan number or an integer-cent value from a backup file. */
export function parseImportedCents(value: unknown, amountCents?: unknown): number | null {
  if (
    typeof amountCents === 'number' &&
    Number.isInteger(amountCents) &&
    Number.isFinite(amountCents) &&
    amountCents >= 0
  ) {
    return amountCents;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return toCents(value);
}
