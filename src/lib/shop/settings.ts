/**
 * Store settings — read from the existing SiteSetting table (key/value),
 * same mechanism the chatbot uses. Defaults keep the storefront renderable
 * before an admin has configured anything.
 */
import { prisma } from "@/lib/db";
import { normalizeWhatsAppNumber } from "./whatsapp";

// Re-exported for existing callers; the implementation lives in ./whatsapp
// so it stays unit-testable without touching the database.
export { normalizeWhatsAppNumber };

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

/** Default store settings; exported so tests can build full fixtures. */
export const DEFAULTS: StoreSettings = {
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
