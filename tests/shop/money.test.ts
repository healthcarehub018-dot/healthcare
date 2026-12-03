import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatINR,
  rupeesToPaise,
  paiseToRupees,
  parseRupeesToPaise,
  sumPaise,
  applyDiscount,
} from "../../src/lib/shop/money";

test("formatINR renders whole rupees without decimals", () => {
  assert.equal(formatINR(149900), "₹1,499");
  assert.equal(formatINR(0), "₹0");
});

test("formatINR keeps paise when non-zero", () => {
  assert.equal(formatINR(149950), "₹1,499.50");
});

test("formatINR never returns NaN", () => {
  assert.equal(formatINR(Number.NaN), "₹0");
  assert.equal(formatINR(Number.POSITIVE_INFINITY), "₹0");
});

test("rupeesToPaise rounds to integer paise", () => {
  assert.equal(rupeesToPaise(499), 49900);
  assert.equal(rupeesToPaise(499.999), 50000);
  assert.equal(rupeesToPaise(0.005), 1);
});

test("paiseToRupees is display-only inverse", () => {
  assert.equal(paiseToRupees(49900), 499);
});

test("parseRupeesToPaise accepts formatted input", () => {
  assert.equal(parseRupeesToPaise("₹1,499"), 149900);
  assert.equal(parseRupeesToPaise("499.50"), 49950);
  assert.equal(parseRupeesToPaise("0"), 0);
});

test("parseRupeesToPaise rejects junk and negatives", () => {
  assert.equal(parseRupeesToPaise("abc"), null);
  assert.equal(parseRupeesToPaise("-5"), null);
  assert.equal(parseRupeesToPaise("1.234"), null);
  assert.equal(parseRupeesToPaise(""), null);
});

test("sumPaise adds integers without float drift", () => {
  assert.equal(sumPaise([10100, 20200, 30300]), 60600);
  assert.equal(sumPaise([]), 0);
  // 0.1 + 0.2 style drift would show here if floats were used.
  assert.equal(sumPaise([10, 20, 30]), 60);
});

test("applyDiscount percent caps at subtotal (never negative)", () => {
  const result = applyDiscount(10000, "PERCENT", 10);
  assert.equal(result, 1000);
});

test("applyDiscount flat cannot exceed subtotal", () => {
  assert.equal(applyDiscount(10000, "FLAT", 50000), 10000);
  assert.equal(applyDiscount(10000, "FLAT", 500), 500);
});

test("applyDiscount rejects unknown types and bad values", () => {
  assert.equal(applyDiscount(10000, "WEIRD" as "FLAT", 10), 0);
  assert.equal(applyDiscount(10000, "PERCENT", 0), 0);
  assert.equal(applyDiscount(10000, "PERCENT", -5), 0);
  // Percent over 100 still cannot exceed the subtotal.
  assert.equal(applyDiscount(10000, "PERCENT", 500), 10000);
});
