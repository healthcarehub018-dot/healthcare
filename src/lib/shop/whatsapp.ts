/**
 * WhatsApp hand-off helpers — pure, dependency-free (unit-testable).
 *
 * The order message is assembled from authoritative server data (never
 * client input) and contains NO sensitive medical information: no
 * prescription contents, no history, no diagnosis — only what is needed to
 * fulfil the order (items, totals, name, mobile, PIN, address).
 */
import { formatINR } from "./money";

/** wa.me digits-only format: strips separators, prefixes Indian country code. */
export function normalizeWhatsAppNumber(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  if (!digits) return "";
  // Drop the domestic trunk prefix ("0…") before country-code handling, so
  // "06386520232" becomes a valid wa.me number instead of staying 11 digits.
  if (digits.length > 10 && digits.startsWith("0")) {
    digits = digits.replace(/^0+/, "");
  }
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 10 ? digits : "";
}

export interface OrderWhatsAppParams {
  whatsappNumber: string;
  orderNumber: string;
  items: Array<{ name: string; quantity: number; lineTotalPaise: number }>;
  subtotalPaise: number;
  discountPaise: number;
  discountCode?: string | null;
  deliveryFeePaise: number;
  totalPaise: number;
  paymentMethod?: string | null;
  address: {
    fullName: string;
    phone: string;
    email: string;
    line1: string;
    line2?: string | null;
    city: string;
    state: string;
    pincode: string;
    landmark?: string | null;
  };
  prescriptionRequired: boolean;
  upiId?: string;
  bankDetails?: string;
}

/** Build the plain-text order message (newlines preserved; URL-encoded later). */
export function buildWhatsAppOrderMessage(params: OrderWhatsAppParams): string {
  const lines: string[] = [
    "Hello Suzzmed Healthcare,",
    "",
    "I would like to place an order.",
    "",
    `Order ID: ${params.orderNumber}`,
    "",
    "Items:",
    ...params.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name} \u00d7 ${item.quantity} \u2014 ${formatINR(item.lineTotalPaise)}`
    ),
    "",
    `Subtotal: ${formatINR(params.subtotalPaise)}`,
  ];

  if (params.discountPaise > 0) {
    lines.push(
      `Discount${params.discountCode ? ` (${params.discountCode})` : ""}: -${formatINR(params.discountPaise)}`
    );
  }

  lines.push(
    `Delivery: ${formatINR(params.deliveryFeePaise)}`,
    `Total: ${formatINR(params.totalPaise)}`,
    "",
    "Customer Details:",
    `Name: ${params.address.fullName}`,
    `Mobile: ${params.address.phone}`,
    `Email: ${params.address.email}`,
    "",
    "Delivery Address:",
    `${params.address.line1}${params.address.line2 ? `, ${params.address.line2}` : ""}`,
    `${params.address.city}, ${params.address.state}`,
    `PIN: ${params.address.pincode}`,
    ...(params.address.landmark ? [`Landmark: ${params.address.landmark}`] : []),
  );

  if (params.paymentMethod) {
    lines.push("", `Payment Method: ${params.paymentMethod.replace(/_/g, " ")}`);
  }

  if (params.upiId || params.bankDetails) {
    lines.push("", "Payment Details:");
    if (params.upiId) lines.push(`UPI ID: ${params.upiId}`);
    if (params.bankDetails) lines.push(params.bankDetails);
  }

  lines.push("");
  if (params.prescriptionRequired) {
    lines.push(
      "Note: Prescription items are included \u2014 the prescription uploaded on the website needs review before dispatch."
    );
  }
  lines.push(
    "Please confirm product availability and guide me regarding payment.",
    "",
    "Thank you!"
  );

  return lines.join("\n");
}

/**
 * Build the wa.me deep link. Returns undefined when no usable number is
 * configured so callers can hide the action instead of linking nowhere.
 * The message is URL-encoded exactly once here.
 */
export function buildWhatsAppUrl(
  rawNumber: string,
  message: string
): string | undefined {
  const number = normalizeWhatsAppNumber(rawNumber);
  if (!number) return undefined;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/** Message used when the customer shares a submitted UTR for verification. */
export function buildPaymentShareMessage(params: {
  orderNumber: string;
  utr: string;
  totalPaise: number;
}): string {
  return [
    "Hello Suzzmed Healthcare,",
    "",
    "Payment reference for order " + params.orderNumber + ":",
    `UTR: ${params.utr}`,
    `Amount: ${formatINR(params.totalPaise)}`,
    "",
    "Please verify the payment and confirm the order.",
    "",
    "Thank you!",
  ].join("\n");
}
