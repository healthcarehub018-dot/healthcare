/**
 * Prescription upload — multipart/form-data with a single `file` field.
 * Optional `orderId` links the file to an existing order (ownership checked).
 *
 * Validation: MIME whitelist (JPEG/PNG/WebP/PDF), 5 MB cap, non-empty.
 * Stored privately as base64 in Postgres — never exposed publicly.
 */
import { NextRequest, NextResponse } from "next/server";
import { uploadPrescription, PrescriptionError } from "@/lib/shop/prescriptions";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_rx",
      limit: 12,
      windowSec: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many upload attempts. Please wait a moment." },
        { status: 429 }
      );
    }

    // Guest checkout is disabled — uploads are part of checkout, so the API
    // enforces the same signed-in requirement as /api/checkout server-side.
    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json(
        {
          error: "Please sign in to upload a prescription.",
          code: "auth_required",
        },
        { status: 401 }
      );
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ error: "Upload a prescription file." }, { status: 400 });
    }

    const file = formData.get("file");
    const orderIdRaw = formData.get("orderId");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Upload a prescription file." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const result = await uploadPrescription({
      file: {
        filename: file.name,
        mimeType: file.type,
        sizeBytes: buffer.length,
        dataBase64: buffer.toString("base64"),
      },
      customerId: customer.id,
      orderId: typeof orderIdRaw === "string" && orderIdRaw ? orderIdRaw : null,
    });

    return NextResponse.json({ prescription: result }, { status: 201 });
  } catch (error) {
    if (error instanceof PrescriptionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("prescription upload error:", error);
    return NextResponse.json(
      { error: "Could not upload the prescription." },
      { status: 500 }
    );
  }
}
