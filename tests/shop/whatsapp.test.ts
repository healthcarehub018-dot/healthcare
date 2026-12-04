import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeWhatsAppNumber,
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  buildPaymentShareMessage,
} from "../../src/lib/shop/whatsapp";

const baseParams = {
  whatsappNumber: "916386520232",
  orderNumber: "SZ-2026-ABC123",
  items: [
    { name: "Immunity Bowl", quantity: 2, lineTotalPaise: 49800 },
    { name: "Vitamin D3", quantity: 1, lineTotalPaise: 39900 },
  ],
  subtotalPaise: 89700,
  discountPaise: 0,
  discountCode: null,
  deliveryFeePaise: 0,
  totalPaise: 89700,
  paymentMethod: "UPI_ID",
  address: {
    fullName: "Priya Sharma",
    phone: "9876543210",
    email: "priya@example.com",
    line1: "14, MG Road",
    line2: "Flat 3B",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    landmark: "Near metro",
  },
  prescriptionRequired: false,
  upiId: "suzzmed@okaxis",
};

test("normalizeWhatsAppNumber produces wa.me digits", () => {
  assert.equal(normalizeWhatsAppNumber("916386520232"), "916386520232");
  assert.equal(normalizeWhatsAppNumber("6386520232"), "916386520232");
  assert.equal(normalizeWhatsAppNumber("+91 63865 20232"), "916386520232");
  assert.equal(normalizeWhatsAppNumber("06386520232"), "916386520232");
  assert.equal(normalizeWhatsAppNumber(""), "");
  assert.equal(normalizeWhatsAppNumber("12"), "");
});

test("order message contains order ID, items with qty and price, totals and contact", () => {
  const message = buildWhatsAppOrderMessage(baseParams);
  assert.match(message, /^Hello Suzzmed Healthcare,/);
  assert.ok(message.includes("Order ID: SZ-2026-ABC123"));
  assert.ok(message.includes("1. Immunity Bowl \u00d7 2 \u2014 ₹498"));
  assert.ok(message.includes("2. Vitamin D3 \u00d7 1 \u2014 ₹399"));
  assert.ok(message.includes("Subtotal: ₹897"));
  assert.ok(message.includes("Total: ₹897"));
  assert.ok(message.includes("Mobile: 9876543210"));
  assert.ok(message.includes("PIN: 560001"));
  assert.ok(message.includes("Priya Sharma"));
  assert.ok(message.includes("Please confirm product availability"));
});

test("order message includes discount when present and no Rx note when not needed", () => {
  const message = buildWhatsAppOrderMessage({
    ...baseParams,
    discountPaise: 5000,
    discountCode: "WELCOME10",
  });
  assert.ok(message.includes("Discount (WELCOME10): -₹50"));
  assert.ok(!message.includes("Prescription"));
});

test("order message carries an Rx review note only when Rx items exist", () => {
  const message = buildWhatsAppOrderMessage({ ...baseParams, prescriptionRequired: true });
  assert.ok(message.includes("Prescription items are included"));
  // No prescription contents / medical history ever appears.
  assert.ok(!message.toLowerCase().includes("diagnosis"));
});

test("order message never embeds sensitive medical information", () => {
  const message = buildWhatsAppOrderMessage({
    ...baseParams,
    prescriptionRequired: true,
  });
  // Only fulfilment data: items, totals, contact, address.
  for (const forbidden of ["history", "diagnosis", "allergy details", "report"]) {
    assert.ok(!message.toLowerCase().includes(forbidden), forbidden);
  }
});

test("buildWhatsAppUrl targets the configured number with an encoded message", () => {
  const url = buildWhatsAppUrl("916386520232", "Hello\nWorld & more");
  assert.ok(url);
  assert.ok(url!.startsWith("https://wa.me/916386520232?text="));
  assert.ok(url!.includes(encodeURIComponent("Hello\nWorld & more")));
  // Raw newlines/spaces must not leak into the URL unencoded.
  assert.ok(!/[\s&]/.test(url!.split("?text=")[1]));
});

test("buildWhatsAppUrl returns undefined without a usable number", () => {
  assert.equal(buildWhatsAppUrl("", "hi"), undefined);
  assert.equal(buildWhatsAppUrl("12", "hi"), undefined);
});

test("payment share message references the order, UTR and amount", () => {
  const message = buildPaymentShareMessage({
    orderNumber: "SZ-2026-ABC123",
    utr: "UTR123456789",
    totalPaise: 89700,
  });
  assert.ok(message.includes("SZ-2026-ABC123"));
  assert.ok(message.includes("UTR: UTR123456789"));
  assert.ok(message.includes("₹897"));
  assert.ok(message.includes("verify the payment"));
});
