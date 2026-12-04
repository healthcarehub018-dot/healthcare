import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canTransition,
  ORDER_TRANSITIONS,
  ORDER_STATUS_META,
  FULFILLED_STATUSES,
} from "../../src/lib/shop/orders";

test("every transition target has a status label", () => {
  for (const [from, targets] of Object.entries(ORDER_TRANSITIONS)) {
    assert.ok(ORDER_STATUS_META[from], `missing label for ${from}`);
    for (const target of targets) {
      assert.ok(ORDER_STATUS_META[target], `missing label for ${target}`);
    }
  }
});

test("payment verification can branch to Rx or straight to confirmed", () => {
  assert.ok(canTransition("payment_verification", "prescription_pending"));
  assert.ok(canTransition("payment_verification", "confirmed"));
  assert.ok(canTransition("payment_verification", "payment_pending")); // rejection
  assert.ok(!canTransition("payment_verification", "delivered"));
});

test("an Rx order cannot skip pharmacist review", () => {
  // confirmed must only be reachable from payment_verification (no Rx),
  // prescription_approved (Rx reviewed), or pending_confirmation (WhatsApp
  // orders where admin confirms directly after manual payment check).
  const predecessors = Object.entries(ORDER_TRANSITIONS)
    .filter(([, targets]) => targets.includes("confirmed"))
    .map(([from]) => from);
  assert.deepEqual(predecessors.sort(), ["payment_verification", "pending_confirmation", "prescription_approved"]);
});

test("rejected prescription allows re-upload flow", () => {
  assert.ok(canTransition("prescription_rejected", "prescription_pending"));
  assert.ok(!canTransition("prescription_rejected", "confirmed"));
});

test("delivered order cannot go back to preparing", () => {
  assert.ok(!canTransition("delivered", "preparing"));
  assert.ok(!canTransition("cancelled", "confirmed"));
});

test("fulfilled statuses list excludes cancellations and payment states", () => {
  for (const status of FULFILLED_STATUSES) {
    assert.ok(
      ["confirmed", "preparing", "packed", "shipped", "out_for_delivery", "delivered"].includes(
        status
      )
    );
  }
  assert.ok(!FULFILLED_STATUSES.includes("cancelled"));
  assert.ok(!FULFILLED_STATUSES.includes("payment_pending"));
});

test("unknown status has no transitions", () => {
  assert.ok(!canTransition("not_a_status", "confirmed"));
});
