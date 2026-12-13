/**
 * Historical guest-order linking policy — the classifier decides what may be
 * auto-linked (clear match) and what must stay unlinked for an explicit
 * customer claim (ambiguous).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { classifyGuestOrder } from "../../src/lib/shop/orders";

test("same name (case/space-insensitive) is a clear match", () => {
  assert.equal(
    classifyGuestOrder(
      { contactName: "  ram  kumar ", contactPhone: "" },
      { name: "Ram Kumar", phone: null }
    ),
    "clear"
  );
});

test("same phone (ignoring formatting) is a clear match", () => {
  assert.equal(
    classifyGuestOrder(
      { contactName: "Someone Else", contactPhone: "+91 98765-43210" },
      { name: "Ram Kumar", phone: "9876543210" }
    ),
    "clear"
  );
});

test("conflicting name AND phone is ambiguous — never auto-linked", () => {
  assert.equal(
    classifyGuestOrder(
      { contactName: "Someone Else", contactPhone: "9000000000" },
      { name: "Ram Kumar", phone: "9876543210" }
    ),
    "ambiguous"
  );
});

test("name match wins even when the phone differs", () => {
  assert.equal(
    classifyGuestOrder(
      { contactName: "Ram Kumar", contactPhone: "9000000000" },
      { name: "ram kumar", phone: "9876543210" }
    ),
    "clear"
  );
});

test("no customer phone + different name is ambiguous (conservative)", () => {
  assert.equal(
    classifyGuestOrder(
      { contactName: "Someone Else", contactPhone: "9876543210" },
      { name: "Ram Kumar", phone: null }
    ),
    "ambiguous"
  );
});

test("digits-only phone comparison tolerates +91 and separators", () => {
  assert.equal(
    classifyGuestOrder(
      { contactName: "A B", contactPhone: "+91-98765 43210" },
      { name: "C D", phone: "9876543210" }
    ),
    "clear"
  );
});
