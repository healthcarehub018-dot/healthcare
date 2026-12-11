/**
 * Prescription upload validation tests (P1-8).
 *
 * `uploadPrescription` validates MIME, emptiness and the 5 MB cap BEFORE any
 * database write, so invalid inputs exercise the real production code paths
 * here without touching a database. Every rejection must throw
 * PrescriptionError with the exact status the API route maps to its JSON
 * response (415/400/413). Deliberately no "valid file" case: that path
 * persists to Postgres and belongs to an integration environment.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  uploadPrescription,
  PrescriptionError,
  type UploadInput,
} from "../../src/lib/shop/prescriptions";
import { PRESCRIPTION_MIME_TYPES, MAX_PRESCRIPTION_BYTES } from "../../src/lib/shop/schemas";

function fileInput(overrides: Partial<UploadInput["file"]> = {}): UploadInput {
  return {
    file: {
      filename: "rx.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 2048,
      dataBase64: "aGVsbG8td29ybGQ=",
      ...overrides,
    },
  };
}

async function expectRejection(input: UploadInput, status: number, messagePattern: RegExp) {
  await assert.rejects(
    () => uploadPrescription(input),
    (error: unknown) => {
      assert.ok(
        error instanceof PrescriptionError,
        `expected PrescriptionError, got ${String(error)}`
      );
      assert.equal(error.status, status, `expected status ${status}`);
      assert.match(error.message, messagePattern);
      return true;
    }
  );
}

test("whitelist covers exactly JPEG, PNG, WebP and PDF", () => {
  const allowed: string[] = [...PRESCRIPTION_MIME_TYPES].sort();
  assert.deepEqual(allowed, ["image/jpeg", "image/png", "image/webp", "application/pdf"].sort());
  // SVG and HTML must never be accepted: they can carry active content.
  assert.ok(!allowed.includes("image/svg+xml"));
  assert.ok(!allowed.includes("text/html"));
});

test("non-whitelisted MIME types are rejected with 415", async () => {
  for (const mimeType of [
    "application/x-msdownload",
    "text/html",
    "image/svg+xml",
    "application/zip",
    "application/javascript",
  ]) {
    await expectRejection(fileInput({ mimeType }), 415, /JPEG, PNG, WebP/);
  }
});

test("MIME is checked before size, so bad MIME wins with 415", async () => {
  await expectRejection(fileInput({ mimeType: "text/html", sizeBytes: 0 }), 415, /JPEG/);
});

test("empty upload is rejected with 400", async () => {
  await expectRejection(fileInput({ sizeBytes: 0 }), 400, /empty/i);
});

test("files over the 5 MB cap are rejected with 413", async () => {
  assert.equal(MAX_PRESCRIPTION_BYTES, 5 * 1024 * 1024);
  await expectRejection(fileInput({ sizeBytes: MAX_PRESCRIPTION_BYTES + 1 }), 413, /5 MB/);
});
