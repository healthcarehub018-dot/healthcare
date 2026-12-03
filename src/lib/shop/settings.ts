/**
 * Store settings — read from the existing SiteSetting table (key/value),
 * same mechanism the chatbot uses. Defaults keep the storefront renderable
 * before an admin has configured anything.
 */
import { prisma } from "@/lib/db";

export interface StoreSettings {
  enabled: boolean;
  /** Rx checkout gate — stays on only while the drug licence is valid. */
  rxEnabled: boolean;
  currency: string;
  deliveryDays: string;
  cutoffTime: string;
  minOrderPaise: number;
  paymentUpiId: string;
  paymentBankName: string;
  paymentAccount: string;
  paymentIfsc: string;
  supportPhone: string;
  /**
   * WhatsApp number orders are handed to after checkout, digits only with
   * country code (wa.me format). Default is the store's order line.
   */
  whatsappNumber: string;
}

const DEFAULTS: StoreSettings = {
  enabled: true,
  rxEnabled: true,
  currency: "INR",
  deliveryDays: "Mon–Sat",
  cutoffTime: "18:00",
  minOrderPaise: 0,
  paymentUpiId: "",
  paymentBankName: "",
  paymentAccount: "",
  paymentIfsc: "",
  supportPhone: "",
  whatsappNumber: "916386520232",
};

const PREFIX = "store_";

function parseIntSafe(value: string | null | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Normalise a phone number into wa.me format: digits only, country code
 * prefixed (Indian numbers may be written as 91…, +91…, 091… or 10 digits).
 * Returns "" when nothing usable remains so callers can skip the redirect.
 */
export function normalizeWhatsAppNumber(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) digits = `91${digits}`;
  else if (digits.length === 12 && digits.startsWith("0")) digits = digits.slice(1);
  else if (digits.length === 13 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.length >= 10 ? digits : "";
}

/** Reads all store_* settings with defaults. Never throws. */
export async function getStoreSettings(): Promise<StoreSettings> {
  try {
    const rows = await prisma.siteSetting.findMany({
      where: { key: { startsWith: PREFIX } },
      select: { key: true, value: true },
    });
    const map = new Map(rows.map((row) => [row.key, row.value]));
    return {
      enabled: (map.get("store_enabled") ?? "true").toLowerCase() !== "false",
      rxEnabled: (map.get("store_rx_enabled") ?? "true").toLowerCase() !== "false",
      currency: map.get("store_currency") ?? DEFAULTS.currency,
      deliveryDays: map.get("store_delivery_days") ?? DEFAULTS.deliveryDays,
      cutoffTime: map.get("store_cutoff_time") ?? DEFAULTS.cutoffTime,
      minOrderPaise: parseIntSafe(map.get("store_min_order_paise"), DEFAULTS.minOrderPaise),
      paymentUpiId: map.get("store_payment_upi_id") ?? "",
      paymentBankName: map.get("store_payment_bank_name") ?? "",
      paymentAccount: map.get("store_payment_account") ?? "",
      paymentIfsc: map.get("store_payment_ifsc") ?? "",
      supportPhone: map.get("store_support_phone") ?? "",
      whatsappNumber: normalizeWhatsAppNumber(
        map.get("store_whatsapp_number") ?? DEFAULTS.whatsappNumber
      ),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Single-key read helper for admin forms. */
export async function getStoreSetting(key: string): Promise<string> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key } });
    return row?.value ?? "";
  } catch {
    return "";
  }
}
