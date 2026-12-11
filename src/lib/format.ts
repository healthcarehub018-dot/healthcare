/**
 * Presentation formatting shared by customer, admin and doctor surfaces.
 *
 * One source of truth for how dates, times and money strings read in the UI,
 * so the same instant never render two different ways on two pages (P3-2).
 * Locale is fixed to en-IN: the product serves Indian customers and the
 * server timezone may differ from the browser's.
 */

/** "10 Dec 2026" — invalid input renders as empty rather than throwing. */
export function formatDate(value: Date | string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** "10 Dec 2026, 02:30 pm". */
export function formatDateTime(value: Date | string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** "02:30 pm". */
export function formatTime(value: Date | string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
