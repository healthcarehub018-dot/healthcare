/**
 * Shared address/contact validation — pure, dependency-free.
 *
 * One source of truth used by BOTH the checkout form (inline field errors,
 * focus management) and the server zod schemas, so the client can never be
 * more permissive than the server. Phone numbers are normalised here before
 * anything is stored.
 */

/** Field names shared by the checkout form and `validateAddress`. */
export interface AddressFields {
  fullName: string;
  phone: string;
  email: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string;
}

export type AddressErrors = Partial<Record<keyof AddressFields, string>>;

/**
 * Normalise an Indian mobile number to the 10-digit national format.
 * Accepts: "9876543210", "98765 43210", "+91 9876543210", "919876543210",
 * "09876543210" (and common separators). Returns null when the input is not
 * a valid Indian mobile number — callers must treat that as invalid rather
 * than silently altering the value.
 */
export function normalizeIndianMobile(raw: string): string | null {
  let digits = (raw || "").trim().replace(/[\s\-().]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  // Indian mobile series all begin with 6–9.
  if (!/^[6-9][0-9]{9}$/.test(digits)) return null;
  return digits;
}

/** Display form for a normalised 10-digit number: "+91 98765 43210". */
export function formatIndianMobileDisplay(raw: string): string {
  const normalized = normalizeIndianMobile(raw);
  if (normalized) return `+91 ${normalized.slice(0, 5)} ${normalized.slice(5)}`;
  return (raw || "").trim();
}

export function validatePhone(raw: string): string | null {
  if (!normalizeIndianMobile(raw)) {
    return "Enter a valid 10-digit mobile number (e.g. 9876543210 or +91 9876543210).";
  }
  return null;
}

/**
 * Unicode letter test. Built via the RegExp constructor because the project
 * compiles to an ES5 target (regex literals with the `u` flag are rejected
 * by tsc there); all supported browsers/Node handle `\p{L}` at runtime.
 */
const HAS_LETTER = new RegExp("\\p{L}", "u");

export function validateFullName(raw: string): string | null {
  const value = (raw || "").trim();
  if (value.length < 2) return "Enter your full name.";
  if (value.length > 80) return "Name must be 80 characters or fewer.";
  if (!HAS_LETTER.test(value)) return "Enter a valid full name.";
  return null;
}

export function validateEmail(raw: string): string | null {
  const value = (raw || "").trim();
  if (!value) return "Enter your email address.";
  if (value.length > 254) return "Enter a valid email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function validatePincode(raw: string): string | null {
  if (!/^[1-9][0-9]{5}$/.test((raw || "").trim())) {
    return "Enter a valid 6-digit PIN code.";
  }
  return null;
}

function validateLine(raw: string | undefined, min: number, max: number, label: string) {
  const value = (raw || "").trim();
  if (value.length < min) return `Enter your ${label}.`;
  if (value.length > max) return `${label} must be ${max} characters or fewer.`;
  return null;
}

export function validateAddress(fields: AddressFields): AddressErrors {
  const errors: AddressErrors = {};

  const fullName = validateFullName(fields.fullName);
  if (fullName) errors.fullName = fullName;

  const phone = validatePhone(fields.phone);
  if (phone) errors.phone = phone;

  const email = validateEmail(fields.email);
  if (email) errors.email = email;

  const line1 = validateLine(fields.line1, 3, 120, "address line 1");
  if (line1) errors.line1 = line1;

  const line2 = (fields.line2 || "").trim();
  if (line2.length > 120) errors.line2 = "Address line 2 must be 120 characters or fewer.";

  const city = validateLine(fields.city, 2, 60, "city");
  if (city) errors.city = city;

  const state = validateLine(fields.state, 2, 60, "state");
  if (state) errors.state = state;

  const pincode = validatePincode(fields.pincode);
  if (pincode) errors.pincode = pincode;

  const landmark = (fields.landmark || "").trim();
  if (landmark.length > 100) errors.landmark = "Landmark must be 100 characters or fewer.";

  return errors;
}
