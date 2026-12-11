/**
 * Shared types for the Suzzmed shop.
 * Money values are always integer paise unless a name says otherwise.
 */

export type LineItemType = "MEAL" | "PRODUCT";

export interface CartLineInput {
  itemType: LineItemType;
  itemId: string;
  quantity: number;
}

/** A cart line after server-side resolution against the live catalogue. */
export interface CartItemView {
  id: string;
  itemType: LineItemType;
  itemId: string;
  name: string;
  slug: string | null;
  image: string | null;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  /** true when the catalogue row vanished, was deactivated or sold out */
  unavailable: boolean;
  unavailableReason?: string;
  /** products only */
  stock: number | null;
  stockLimited: boolean;
  rxRequired: boolean;
  restricted: boolean;
  /** true for optimistic lines shown before the server confirms them */
  pending?: boolean;
}

export interface CartTotals {
  subtotalPaise: number;
  /** lines that are still purchasable */
  sellableSubtotalPaise: number;
  itemCount: number;
}

export interface CartView {
  id: string;
  items: CartItemView[];
  totals: CartTotals;
}

export interface DeliveryQuote {
  pincode: string;
  serviceable: boolean;
  deliveryFeePaise: number;
  freeDeliveryThresholdPaise: number | null;
  minOrderPaise: number;
  etaDays: number | null;
  mealsEnabled: boolean;
  medicinesEnabled: boolean;
  area: string | null;
}

export interface TotalsQuote {
  subtotalPaise: number;
  deliveryFeePaise: number;
  discountPaise: number;
  totalPaise: number;
  discountCode: string | null;
}

export interface CheckoutAddressInput {
  fullName: string;
  phone: string;
  email: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string;
  saveAddress?: boolean;
  addressId?: string;
}

export interface CheckoutInput {
  address: CheckoutAddressInput;
  paymentMethod: "UPI_QR" | "UPI_ID" | "BANK_TRANSFER" | "WHATSAPP";
  discountCode?: string;
  prescriptionId?: string;
  notes?: string;
  /** Client-generated key: repeated submissions resolve to one order. */
  idempotencyKey?: string;
}

export interface OrderItemView {
  id: string;
  itemType: LineItemType;
  name: string;
  image: string | null;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  rxRequired: boolean;
}

export interface OrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  totalPaise: number;
  itemCount: number;
  createdAt: string;
  hasPrescriptionItems: boolean;
}

export interface OrderDetail extends OrderSummary {
  subtotalPaise: number;
  deliveryFeePaise: number;
  discountPaise: number;
  discountCode: string | null;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pincode: string;
  landmark: string | null;
  items: OrderItemView[];
  payment: {
    method: string;
    status: string;
    utr: string | null;
    verifiedAt: string | null;
    rejectionReason: string | null;
  } | null;
  prescription: {
    id: string;
    status: string;
    filename: string;
    reviewNotes: string | null;
    createdAt: string;
  } | null;
  internalNotes?: string | null;
  cancelReason?: string | null;
}

/** Human-readable labels + allowed next states for the order status machine. */
export interface StatusMeta {
  label: string;
  tone: "pending" | "progress" | "success" | "danger" | "muted" | "amber";
}
