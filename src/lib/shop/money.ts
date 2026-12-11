/**
 * Money helpers for the Suzzmed shop.
 *
 * Every stored amount is an INTEGER of paise (Rs.1 = 100 paise). Floats are
 * never used for financial arithmetic; totals are computed server-side only.
 */

export const PAISE_PER_RUPEE = 100;

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrFormatterPaise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format paise as a whole-rupee currency string: 149900 -> "₹1,499". */
export function formatINR(paise: number): string {
  if (!Number.isFinite(paise)) return "₹0";
  const rounded = Math.round(paise);
  if (rounded % PAISE_PER_RUPEE === 0) {
    return inrFormatter.format(rounded / PAISE_PER_RUPEE);
  }
  return inrFormatterPaise.format(rounded / PAISE_PER_RUPEE);
}

/** Format paise keeping paise digits when they are non-zero. */
export function formatINRFlexible(paise: number): string {
  return formatINR(paise);
}

/** Rupees (number) -> paise (integer). Rounds half-up to the nearest paisa. */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * PAISE_PER_RUPEE);
}

/** Paise -> rupees (number). Display only — never use for further math. */
export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return paise / PAISE_PER_RUPEE;
}

/**
 * Parse user input in rupees ("1,499", "1499.50", "₹499") to integer paise.
 * Returns null when the input is not a valid non-negative amount.
 */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = String(input).replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * PAISE_PER_RUPEE);
}

/** Add a list of integer paise amounts safely. */
export function sumPaise(amounts: number[]): number {
  return amounts.reduce((total, amount) => total + Math.round(amount || 0), 0);
}

/**
 * Apply a discount to a subtotal in paise.
 * Never returns a negative result.
 */
export function applyDiscount(
  subtotalPaise: number,
  type: "PERCENT" | "FLAT",
  value: number
): number {
  if (subtotalPaise <= 0) return 0;
  let discount = 0;
  if (type === "PERCENT") {
    const pct = Math.min(Math.max(value, 0), 100);
    discount = Math.round((subtotalPaise * pct) / 100);
  } else if (type === "FLAT") {
    discount = Math.round(value);
  } else {
    // Unknown type: apply nothing rather than guessing.
    return 0;
  }
  return Math.min(discount, subtotalPaise);
}
