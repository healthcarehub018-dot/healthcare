/**
 * Pricing/totals tests (P1-8 money path).
 *
 * Covers `computeTotals` with pre-fetched inputs (the P2-4 fast path): the
 * delivery quote and discount result are passed in, so these tests exercise
 * the exact math the checkout and quote API use — free-delivery threshold,
 * discount application, unserviceable zones, and the zero floor — without
 * touching the database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTotals, type DiscountResult } from "../../src/lib/shop/pricing";
import type { DeliveryQuote } from "../../src/lib/shop/types";

function zone(overrides: Partial<DeliveryQuote> = {}): DeliveryQuote {
  return {
    pincode: "400001",
    serviceable: true,
    deliveryFeePaise: 4900,
    freeDeliveryThresholdPaise: 50000,
    minOrderPaise: 19900,
    etaDays: 2,
    mealsEnabled: true,
    medicinesEnabled: true,
    area: "Fort",
    ...overrides,
  };
}

const ok = (discountPaise: number, code = "SAVE10"): DiscountResult => ({
  ok: true,
  code,
  discountPaise,
});
const invalid = (reason: string): DiscountResult => ({
  ok: false,
  code: "NOPE",
  discountPaise: 0,
  reason,
});

test("delivery fee applies when subtotal is below the free threshold", async () => {
  const totals = await computeTotals({
    subtotalPaise: 40000,
    pincode: "400001",
    delivery: zone(),
    discount: undefined,
  });
  assert.equal(totals.deliveryFeePaise, 4900);
  assert.equal(totals.discountPaise, 0);
  assert.equal(totals.totalPaise, 40000 + 4900);
  assert.equal(totals.discountCode, null);
});

test("free delivery kicks in exactly at the threshold", async () => {
  const totals = await computeTotals({
    subtotalPaise: 50000,
    pincode: "400001",
    delivery: zone(),
  });
  assert.equal(totals.deliveryFeePaise, 0);
  assert.equal(totals.totalPaise, 50000);
});

test("valid discount is subtracted before delivery fee", async () => {
  const totals = await computeTotals({
    subtotalPaise: 60000,
    pincode: "400001",
    delivery: zone(),
    discount: ok(5000, "FLAT50"),
  });
  assert.equal(totals.discountPaise, 5000);
  assert.equal(totals.discountCode, "FLAT50");
  // 60000 - 5000 = 55000 >= threshold -> free delivery
  assert.equal(totals.deliveryFeePaise, 0);
  assert.equal(totals.totalPaise, 55000);
});

test("invalid discount is ignored and reported as not applied", async () => {
  const totals = await computeTotals({
    subtotalPaise: 40000,
    pincode: "400001",
    delivery: zone(),
    discount: invalid("This code has expired."),
  });
  assert.equal(totals.discountPaise, 0);
  assert.equal(totals.discountCode, null);
  // Below the free-delivery threshold, so the fee still applies.
  assert.equal(totals.deliveryFeePaise, 4900);
  assert.equal(totals.totalPaise, 40000 + 4900);
});

test("discount bigger than the subtotal never makes the total negative", async () => {
  const totals = await computeTotals({
    subtotalPaise: 1000,
    pincode: "400001",
    delivery: zone({ deliveryFeePaise: 0, freeDeliveryThresholdPaise: null }),
    discount: ok(99999),
  });
  assert.equal(totals.totalPaise, 0);
});

test("unserviceable zone (null delivery) contributes no fee", async () => {
  const totals = await computeTotals({
    subtotalPaise: 30000,
    pincode: "000000",
    delivery: null,
  });
  assert.equal(totals.deliveryFeePaise, 0);
  assert.equal(totals.totalPaise, 30000);
});

test("no discount code means no discount lookup result is required", async () => {
  const totals = await computeTotals({
    subtotalPaise: 30000,
    pincode: "400001",
    discountCode: "   ",
    delivery: zone(),
  });
  assert.equal(totals.discountPaise, 0);
  assert.equal(totals.discountCode, null);
});
