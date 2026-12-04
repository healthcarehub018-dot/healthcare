import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUpiUri, isValidUpiId } from "../../src/lib/shop/upi";

test("buildUpiUri encodes merchant VPA, amount and order reference", () => {
  const uri = buildUpiUri({
    upiId: "suzzmed@okaxis",
    amountPaise: 123450,
    orderNumber: "SZ-2026-ABC123",
  });
  assert.equal(
    uri,
    "upi://pay?pa=suzzmed%40okaxis&am=1234.50&cu=INR&tn=SZ-2026-ABC123"
  );
});

test("buildUpiUri formats paise with exactly two decimals", () => {
  const uri = buildUpiUri({
    upiId: "shop@upi",
    amountPaise: 999,
    orderNumber: "X",
  });
  assert.ok(uri!.includes("am=9.99"));
  const whole = buildUpiUri({ upiId: "shop@upi", amountPaise: 100000, orderNumber: "X" });
  assert.ok(whole!.includes("am=1000.00"));
});

test("buildUpiUri rejects missing/invalid VPA or non-positive amounts", () => {
  assert.equal(
    buildUpiUri({ upiId: "", amountPaise: 100, orderNumber: "X" }),
    null
  );
  assert.equal(
    buildUpiUri({ upiId: "no-at-sign", amountPaise: 100, orderNumber: "X" }),
    null
  );
  assert.equal(
    buildUpiUri({ upiId: "a@b", amountPaise: 0, orderNumber: "X" }),
    null
  );
  assert.equal(
    buildUpiUri({ upiId: "a@b", amountPaise: -500, orderNumber: "X" }),
    null
  );
});

test("buildUpiUri never invents a payee name", () => {
  const uri = buildUpiUri({ upiId: "shop@upi", amountPaise: 100, orderNumber: "X" });
  assert.ok(uri);
  assert.ok(!uri!.includes("pn="));
});

test("isValidUpiId trims and rejects whitespace", () => {
  assert.ok(isValidUpiId(" shop@upi "));
  assert.ok(!isValidUpiId("bad vpa@upi"));
  assert.ok(!isValidUpiId("@upi"));
  assert.ok(!isValidUpiId("shop@"));
});
