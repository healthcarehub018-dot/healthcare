/**
 * Zod schemas for the shop — every mutating endpoint validates here first.
 * Mirrors the validation style used by contact/assessment/chatbot actions.
 */
import { z } from "zod";

const PINCODE = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit PIN code");

const phone = z
  .string()
  .trim()
  .regex(/^[+]?[0-9\s-]{10,15}$/, "Enter a valid phone number");

const email = z.string().trim().toLowerCase().email("Enter a valid email address");

export const addCartItemSchema = z.object({
  itemType: z.enum(["MEAL", "PRODUCT"]),
  itemId: z.string().trim().min(1).max(64),
  quantity: z.coerce.number().int().min(1).max(20).default(1),
});

export const updateCartItemSchema = z.object({
  itemId: z.string().trim().min(1).max(64),
  itemType: z.enum(["MEAL", "PRODUCT"]),
  quantity: z.coerce.number().int().min(0).max(20),
});

export const cartActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), ...addCartItemSchema.shape }),
  z.object({ action: z.literal("update"), ...updateCartItemSchema.shape }),
  z.object({
    action: z.literal("remove"),
    itemType: z.enum(["MEAL", "PRODUCT"]),
    itemId: z.string().trim().min(1).max(64),
  }),
  z.object({ action: z.literal("clear") }),
]);

export const addressSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone,
  email,
  line1: z.string().trim().min(3).max(120),
  line2: z.string().trim().max(120).optional().or(z.literal("")),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: PINCODE,
  landmark: z.string().trim().max(100).optional().or(z.literal("")),
  saveAddress: z.coerce.boolean().optional(),
  addressId: z.string().trim().max(64).optional(),
});

export const checkoutSchema = z.object({
  address: addressSchema,
  paymentMethod: z.enum(["UPI_QR", "UPI_ID", "BANK_TRANSFER", "WHATSAPP"]),
  discountCode: z.string().trim().max(32).optional(),
  prescriptionId: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const discountCheckSchema = z.object({
  code: z.string().trim().min(3).max(32),
  subtotalPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
});

export const paymentSubmitSchema = z.object({
  orderId: z.string().trim().min(1).max(64),
  utr: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{6,32}$/, "Enter a valid UTR / reference number"),
});

export const orderStatusSchema = z.object({
  status: z.string().trim().min(1).max(40),
  internalNotes: z.string().trim().max(1000).optional(),
  cancelReason: z.string().trim().max(300).optional(),
});

export const prescriptionReviewSchema = z.object({
  prescriptionId: z.string().trim().min(1).max(64),
  decision: z.enum(["APPROVED", "REJECTED", "REUPLOAD_REQUESTED"]),
  reviewNotes: z.string().trim().max(500).optional(),
});

/** Multipart upload constraints (enforced server-side too). */
export const MAX_PRESCRIPTION_BYTES = 5 * 1024 * 1024; // 5 MB
export const PRESCRIPTION_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const customerRegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email,
  phone: phone.optional().or(z.literal("")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

export const customerLoginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required").max(128),
});

export const addressSaveSchema = addressSchema.extend({
  isDefault: z.coerce.boolean().optional(),
});

export const supportRequestSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(2000),
  orderId: z.string().trim().max(64).optional(),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().max(80).default(""),
  category: z.string().trim().max(64).optional(),
  type: z.enum(["all", "meal", "product"]).default("all"),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});
