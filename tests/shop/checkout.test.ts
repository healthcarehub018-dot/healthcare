/**
 * Checkout money-path tests (P1-8).
 *
 * `createOrderFromCart` itself needs a database; its two pure cores are
 * covered here:
 *
 *  1. idempotency-collision detection — the P2002 branch that lets a retried
 *     checkout replay the original order instead of double-charging;
 *  2. shapeCreatedOrder — the checkout response must pass stored money
 *     through untouched (it never recomputes a total) and build the payment
 *     instructions + WhatsApp hand-off from admin settings.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { isIdempotencyCollision, shapeCreatedOrder } from "../../src/lib/shop/checkout";
import { DEFAULTS, type StoreSettings } from "../../src/lib/shop/settings";

type OrderFixture = Parameters<typeof shapeCreatedOrder>[0];

function settings(overrides: Partial<StoreSettings> = {}): StoreSettings {
  return { ...DEFAULTS, ...overrides };
}

function order(overrides: Record<string, unknown> = {}): OrderFixture {
  return {
    id: "ord_test_1",
    orderNumber: "SZ-2026-ABC123",
    status: "payment_pending",
    totalPaise: 49900,
    subtotalPaise: 45000,
    discountPaise: 0,
    discountCode: null,
    deliveryFeePaise: 4900,
    paymentMethod: "UPI",
    contactName: "Asha",
    contactPhone: "9876543210",
    contactEmail: "asha@example.com",
    addressLine1: "12 Marine Drive",
    addressLine2: "",
    city: "Mumbai",
    state: "Maharashtra",
    pincode: "400001",
    landmark: null,
    items: [
      {
        name: "Keto Bowl",
        quantity: 2,
        unitPricePaise: 22500,
        lineTotalPaise: 45000,
        rxRequired: false,
      },
    ],
    prescriptions: [],
    ...overrides,
  } as unknown as OrderFixture;
}

function prismaError(code: string, target?: string[]): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("unique constraint failed", {
    code,
    clientVersion: "5.22.0",
    ...(target ? { meta: { target } } : {}),
  });
}

/* ------------------------------------------------------- idempotency */

test("P2002 on idempotencyKey is recognised as an idempotent replay", () => {
  assert.equal(isIdempotencyCollision(prismaError("P2002", ["idempotencyKey"])), true);
});

test("P2002 on any other unique constraint is NOT an idempotency replay", () => {
  assert.equal(isIdempotencyCollision(prismaError("P2002", ["orderNumber"])), false);
  assert.equal(isIdempotencyCollision(prismaError("P2002", ["customerId", "idempotencyKey"])), true);
});

test("P2002 without a target and other Prisma errors are not replays", () => {
  assert.equal(isIdempotencyCollision(prismaError("P2002")), false);
  assert.equal(isIdempotencyCollision(prismaError("P2001", ["id"])), false);
  assert.equal(isIdempotencyCollision(new Error("P2002 idempotencyKey")), false);
  assert.equal(isIdempotencyCollision(null), false);
  assert.equal(isIdempotencyCollision(undefined), false);
});

/* ------------------------------------------------- response shaping */

test("stored money passes through the response untouched", () => {
  const shaped = shapeCreatedOrder(order(), settings());

  assert.equal(shaped.orderNumber, "SZ-2026-ABC123");
  assert.equal(shaped.status, "payment_pending");
  assert.equal(shaped.totalPaise, 49900);
  assert.equal(shaped.subtotalPaise, 45000);
  assert.equal(shaped.deliveryFeePaise, 4900);
  assert.equal(shaped.discountPaise, 0);
  assert.equal(shaped.paymentMethod, "UPI");

  assert.equal(shaped.items.length, 1);
  assert.equal(shaped.items[0].quantity, 2);
  assert.equal(shaped.items[0].unitPricePaise, 22500);
  assert.equal(shaped.items[0].lineTotalPaise, 45000);
});

test("discount money survives shaping for the confirmation screen", () => {
  const shaped = shapeCreatedOrder(
    order({ discountPaise: 5000, discountCode: "WELCOME50" }),
    settings()
  );
  assert.equal(shaped.discountPaise, 5000);
  // The server computed 49900 once; shaping must echo it, never recompute.
  assert.equal(shaped.totalPaise, 49900);
  // The code itself is not part of the response (the client submitted it);
  // it does travel in the WhatsApp hand-off message — see whatsapp.test.ts.
});

test("Rx flags reflect the items and stored prescriptions", () => {
  const withRx = shapeCreatedOrder(
    order({
      items: [
        { name: "Med", quantity: 1, unitPricePaise: 10000, lineTotalPaise: 10000, rxRequired: true },
      ],
    }),
    settings()
  );
  assert.equal(withRx.prescriptionRequired, true);
  assert.equal(withRx.prescriptionLinked, false);

  const linked = shapeCreatedOrder(
    order({ prescriptions: [{ id: "rx_1" }] }),
    settings()
  );
  assert.equal(linked.prescriptionRequired, false);
  assert.equal(linked.prescriptionLinked, true);
});

test("payment instructions come from admin settings, not hard-coded", () => {
  const shaped = shapeCreatedOrder(
    order(),
    settings({
      paymentUpiId: "shop@suzzmed",
      paymentBankName: "HDFC Bank",
      paymentAccount: "123456789012",
      paymentIfsc: "HDFC0000123",
      supportPhone: "9876543210",
    })
  );

  assert.equal(shaped.paymentInstructions?.upiId, "shop@suzzmed");
  const bank = shaped.paymentInstructions?.bankDetails ?? "";
  assert.ok(bank.includes("HDFC Bank"), bank);
  assert.ok(bank.includes("A/C: 123456789012"), bank);
  assert.ok(bank.includes("IFSC: HDFC0000123"), bank);
  assert.ok((shaped.paymentInstructions?.whatsappNumber ?? "").startsWith("+91"));
});

test("no bank config means no bankDetails block", () => {
  const shaped = shapeCreatedOrder(order(), settings({ paymentUpiId: "", paymentBankName: "" }));
  assert.equal(shaped.paymentInstructions?.upiId, undefined);
  assert.equal(shaped.paymentInstructions?.bankDetails, undefined);
});

test("WhatsApp hand-off URL carries the order number", () => {
  const shaped = shapeCreatedOrder(order(), settings());
  assert.ok(shaped.whatsappUrl, "expected a WhatsApp URL with the default order line");
  assert.ok(shaped.whatsappUrl.startsWith("https://wa.me/"), shaped.whatsappUrl);
  const message = decodeURIComponent(shaped.whatsappUrl.split("text=")[1] ?? "");
  assert.ok(message.includes("SZ-2026-ABC123"), message);
});

test("no WhatsApp number configured means no hand-off URL", () => {
  const shaped = shapeCreatedOrder(order(), settings({ whatsappNumber: "" }));
  assert.equal(shaped.whatsappUrl, undefined);
});
