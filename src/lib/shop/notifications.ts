/**
 * Notification intents.
 *
 * Every event is logged as a row. When no email/WhatsApp provider is
 * configured (the current state of this project), status is set to
 * SKIPPED_NO_PROVIDER so the UI never claims a message was sent.
 */
import { prisma } from "@/lib/db";

export interface NotifyInput {
  channel: "EMAIL" | "WHATSAPP" | "IN_APP";
  event: string;
  recipient: string;
  subject?: string;
  body: string;
  orderId?: string;
}

function providerConfigured(channel: "EMAIL" | "WHATSAPP"): boolean {
  if (channel === "EMAIL") {
    return Boolean(process.env.EMAIL_SERVER_HOST && process.env.EMAIL_FROM);
  }
  return Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_ID);
}

/** Record a notification intent. Never throws into the caller's flow. */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const configured = input.channel === "IN_APP" || providerConfigured(input.channel);
    await prisma.notification.create({
      data: {
        channel: input.channel,
        event: input.event,
        recipient: input.recipient,
        subject: input.subject ?? null,
        body: input.body,
        status: configured ? "PENDING" : "SKIPPED_NO_PROVIDER",
        orderId: input.orderId ?? null,
      },
    });
  } catch {
    // Notification logging must never break an order/payment flow.
  }
}

/** Standard shop events, so call sites stay consistent. */
export const ShopEvents = {
  ORDER_SUBMITTED: "ORDER_SUBMITTED",
  PAYMENT_REFERENCE_SUBMITTED: "PAYMENT_REFERENCE_SUBMITTED",
  PAYMENT_VERIFIED: "PAYMENT_VERIFIED",
  PAYMENT_REJECTED: "PAYMENT_REJECTED",
  PRESCRIPTION_SUBMITTED: "PRESCRIPTION_SUBMITTED",
  PRESCRIPTION_APPROVED: "PRESCRIPTION_APPROVED",
  PRESCRIPTION_REJECTED: "PRESCRIPTION_REJECTED",
  ORDER_CONFIRMED: "ORDER_CONFIRMED",
  ORDER_DISPATCHED: "ORDER_DISPATCHED",
  ORDER_DELIVERED: "ORDER_DELIVERED",
  ORDER_CANCELLED: "ORDER_CANCELLED",
  ACCOUNT_CREATED: "ACCOUNT_CREATED",
} as const;
