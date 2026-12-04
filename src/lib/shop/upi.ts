/**
 * UPI deep-link builder — pure, dependency-free (unit-testable).
 *
 * Only the admin-configured merchant VPA, the SERVER-calculated amount and
 * the order number go into the link. No payee name is invented; the UPI app
 * resolves and validates the VPA itself.
 */

/** Basic sanity check for an admin-configured VPA (app validates fully). */
export function isValidUpiId(upiId: string): boolean {
  const value = (upiId || "").trim();
  if (value.length < 3 || value.length > 254) return false;
  if (/\s/.test(value)) return false;
  const at = value.indexOf("@");
  if (at <= 0 || at === value.length - 1) return false;
  return true;
}

/**
 * `upi://pay?...` intent URL. Amount is derived from integer paise and
 * formatted with exactly two decimals (e.g. 123450 -> "1234.50").
 * Returns null when the configured UPI ID is unusable so the UI can hide
 * the Pay action rather than emit a broken link.
 */
export function buildUpiUri(params: {
  upiId: string;
  amountPaise: number;
  orderNumber: string;
}): string | null {
  if (!isValidUpiId(params.upiId)) return null;
  if (!Number.isFinite(params.amountPaise) || params.amountPaise <= 0) return null;

  const amount = (params.amountPaise / 100).toFixed(2);
  const query = [
    `pa=${encodeURIComponent(params.upiId.trim())}`,
    `am=${amount}`,
    "cu=INR",
    `tn=${encodeURIComponent(params.orderNumber.slice(0, 50))}`,
  ].join("&");
  return `upi://pay?${query}`;
}
