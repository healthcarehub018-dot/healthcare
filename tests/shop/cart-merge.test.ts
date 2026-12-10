/**
 * Guest-cart merge planner tests (P1-4).
 *
 * `planCartMerge` is the pure decision core of `claimGuestCart`: it decides
 * which existing lines get their quantity increased (capped) and which guest
 * lines are created fresh. The DB wrapper in src/lib/shop/cart.ts only
 * executes the plan inside a transaction, so these tests cover every merge
 * rule without needing a database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  planCartMerge,
  MAX_LINE_QUANTITY,
} from "../../src/lib/shop/cart";

type Row = { id: string; itemType: string; itemId: string; quantity: number };

const row = (id: string, itemType: string, itemId: string, quantity: number): Row => ({
  id,
  itemType,
  itemId,
  quantity,
});

test("empty guest cart produces no operations", () => {
  const plan = planCartMerge([], [row("o1", "MEAL", "m1", 2)]);
  assert.deepEqual(plan, { updates: [], creates: [] });
});

test("guest lines missing from owned cart are created", () => {
  const plan = planCartMerge(
    [row("g1", "MEAL", "m1", 3), row("g2", "PRODUCT", "p1", 1)],
    []
  );
  assert.deepEqual(plan.updates, []);
  assert.equal(plan.creates.length, 2);
  assert.deepEqual(plan.creates[0], { itemType: "MEAL", itemId: "m1", quantity: 3 });
  assert.deepEqual(plan.creates[1], { itemType: "PRODUCT", itemId: "p1", quantity: 1 });
});

test("duplicate lines are merged by summing quantities", () => {
  const plan = planCartMerge(
    [row("g1", "MEAL", "m1", 2)],
    [row("o1", "MEAL", "m1", 5)]
  );
  assert.deepEqual(plan.creates, []);
  assert.deepEqual(plan.updates, [{ id: "o1", quantity: 7 }]);
});

test("merged quantity is capped at MAX_LINE_QUANTITY", () => {
  const plan = planCartMerge(
    [row("g1", "MEAL", "m1", 10)],
    [row("o1", "MEAL", "m1", 15)]
  );
  assert.equal(plan.updates[0].quantity, MAX_LINE_QUANTITY);
});

test("no update is emitted when the cap keeps the existing quantity", () => {
  const plan = planCartMerge(
    [row("g1", "MEAL", "m1", 4)],
    [row("o1", "MEAL", "m1", MAX_LINE_QUANTITY)]
  );
  assert.deepEqual(plan.updates, []);
  assert.deepEqual(plan.creates, []);
});

test("itemType distinguishes lines: same itemId different type is a create", () => {
  const plan = planCartMerge(
    [row("g1", "PRODUCT", "x1", 1)],
    [row("o1", "MEAL", "x1", 2)]
  );
  assert.deepEqual(plan.updates, []);
  assert.deepEqual(plan.creates, [{ itemType: "PRODUCT", itemId: "x1", quantity: 1 }]);
});

test("mixed plan: creates, updates and untouched lines coexist", () => {
  const plan = planCartMerge(
    [
      row("g1", "MEAL", "shared", 1),
      row("g2", "MEAL", "new-meal", 2),
      row("g3", "PRODUCT", "new-product", 3),
    ],
    [
      row("o1", "MEAL", "shared", 4),
      row("o2", "PRODUCT", "untouched", 9),
    ]
  );
  assert.deepEqual(plan.updates, [{ id: "o1", quantity: 5 }]);
  assert.deepEqual(plan.creates, [
    { itemType: "MEAL", itemId: "new-meal", quantity: 2 },
    { itemType: "PRODUCT", itemId: "new-product", quantity: 3 },
  ]);
});

test("guest quantities are clamped to at least 1 and at most the cap", () => {
  const plan = planCartMerge(
    [row("g1", "MEAL", "a", 0), row("g2", "MEAL", "b", 999)],
    []
  );
  assert.equal(plan.creates[0].quantity, 1);
  assert.equal(plan.creates[1].quantity, MAX_LINE_QUANTITY);
});

test("guest quantities are clamped when merging into an existing line too", () => {
  const plan = planCartMerge(
    [row("g1", "MEAL", "a", 999)],
    [row("o1", "MEAL", "a", 1)]
  );
  assert.deepEqual(plan.updates, [{ id: "o1", quantity: MAX_LINE_QUANTITY }]);
});
