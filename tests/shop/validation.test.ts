import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeIndianMobile,
  formatIndianMobileDisplay,
  validateAddress,
  validateFullName,
  validateEmail,
  validatePhone,
  validatePincode,
} from "../../src/lib/shop/validation";

test("normalizeIndianMobile accepts a plain 10-digit number", () => {
  assert.equal(normalizeIndianMobile("9876543210"), "9876543210");
});

test("normalizeIndianMobile accepts +91, 91- and 0-prefixed forms", () => {
  assert.equal(normalizeIndianMobile("+91 98765 43210"), "9876543210");
  assert.equal(normalizeIndianMobile("+919876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("91-9876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("09876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("98765 43210"), "9876543210");
});

test("normalizeIndianMobile rejects malformed input instead of guessing", () => {
  assert.equal(normalizeIndianMobile(""), null);
  assert.equal(normalizeIndianMobile("   "), null);
  assert.equal(normalizeIndianMobile("12345"), null);
  assert.equal(normalizeIndianMobile("987654321"), null); // 9 digits
  assert.equal(normalizeIndianMobile("98765432100"), null); // 11 digits
  assert.equal(normalizeIndianMobile("5876543210"), null); // starts with 5
  assert.equal(normalizeIndianMobile("abcdefghij"), null);
  assert.equal(normalizeIndianMobile("+1 555 123 4567"), null); // not Indian
});

test("formatIndianMobileDisplay renders +91 XXXXX XXXXX", () => {
  assert.equal(formatIndianMobileDisplay("9876543210"), "+91 98765 43210");
  assert.equal(formatIndianMobileDisplay("+919876543210"), "+91 98765 43210");
  // Un-normalisable input is shown untouched.
  assert.equal(formatIndianMobileDisplay("011-4000100"), "011-4000100");
});

test("validateFullName accepts Indian and international names", () => {
  assert.equal(validateFullName("Priya Sharma"), null);
  assert.equal(validateFullName("राम कुमार"), null);
  assert.equal(validateFullName("José Álvarez"), null);
  assert.equal(validateFullName("O'Neil-Smith"), null);
});

test("validateFullName rejects empty, whitespace-only and digit-only names", () => {
  assert.ok(validateFullName(""));
  assert.ok(validateFullName("   "));
  assert.ok(validateFullName("12345"));
  assert.ok(validateFullName("1 2 3"));
  assert.ok(validateFullName("A")); // single character
});

test("validateEmail checks format", () => {
  assert.equal(validateEmail("user@example.com"), null);
  assert.ok(validateEmail(""));
  assert.ok(validateEmail("not-an-email"));
  assert.ok(validateEmail("a@b"));
  assert.ok(validateEmail("a b@c.com"));
});

test("validatePhone requires a valid Indian mobile", () => {
  assert.equal(validatePhone("+91 98765 43210"), null);
  assert.ok(validatePhone("12345"));
  assert.ok(validatePhone("98765432100"));
});

test("validatePincode enforces 6 digits without a leading zero", () => {
  assert.equal(validatePincode("110001"), null);
  assert.ok(validatePincode("012345"));
  assert.ok(validatePincode("11001"));
  assert.ok(validatePincode("1100012"));
  assert.ok(validatePincode("11000a"));
  assert.ok(validatePincode(""));
});

test("validateAddress returns one message per invalid field", () => {
  const errors = validateAddress({
    fullName: "123",
    phone: "abc",
    email: "bad",
    line1: "",
    city: "",
    state: "",
    pincode: "000000",
  });
  assert.ok(errors.fullName);
  assert.ok(errors.phone);
  assert.ok(errors.email);
  assert.ok(errors.line1);
  assert.ok(errors.city);
  assert.ok(errors.state);
  assert.ok(errors.pincode);
  assert.equal(errors.line2, undefined);
});

test("validateAddress passes a fully valid address with no errors", () => {
  const errors = validateAddress({
    fullName: "Asha Nair",
    phone: "+91 91234 56789",
    email: "asha@example.com",
    line1: "14, MG Road",
    line2: "Flat 3B",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    landmark: "Near metro",
  });
  assert.deepEqual(errors, {});
});
