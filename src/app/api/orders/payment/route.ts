/**
 * Payment reference submission — POST { orderId, utr, proof? }.
 * The proof field carries a data URL / base64 payload (max 2 MB).
 */
import { NextRequest, NextResponse } from "next/server";
import { paymentSubmitSchema } from "@/lib/shop/schemas";
import { submitPaymentReference, MAX_PROOF_BYTES } from "@/lib/shop/payments";
import { OrderError } from "@/lib/shop/orders";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 3 * 1024 * 1024; // 2 MB proof + JSON overhead

export async function POST(request: NextRequest) {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_payment",
      limit: 10,
      windowSec: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a moment." },
        { status: 429 }
      );
    }

    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Request too large." }, { status: 413 });
    }

    const body = await request.json().catch(() => null);
    const parsed = paymentSubmitSchema.safeParse(
      body && typeof body === "object"
        ? { orderId: body.orderId, utr: body.utr }
        : null
    );
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return NextResponse.json(
        { error: first?.message ?? "Invalid payment details." },
        { status: 400 }
      );
    }

    // Optional proof: { filename, mimeType, data } base64 (no data: prefix).
    let proof: { filename: string; mimeType: string; dataBase64: string } | null = null;
    const rawProof = (body as { proof?: unknown }).proof;
    if (rawProof && typeof rawProof === "object") {
      const p = rawProof as { filename?: unknown; mimeType?: unknown; data?: unknown };
      if (typeof p.data === "string" && typeof p.mimeType === "string") {
        const dataBase64 = p.data.replace(/^data:[^,]+,/, "");
        if (dataBase64.length * 0.75 <= MAX_PROOF_BYTES) {
          proof = {
            filename: String(p.filename ?? "payment-proof").slice(0, 120),
            mimeType: p.mimeType,
            dataBase64,
          };
        } else {
          return NextResponse.json({ error: "Payment proof must be 2 MB or smaller." }, { status: 413 });
        }
      }
    }

    const customer = await getCurrentCustomer();
    await submitPaymentReference({
      orderId: parsed.data.orderId,
      utr: parsed.data.utr,
      proof,
      customerId: customer?.id ?? null,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof OrderError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("payment submit error:", error);
    return NextResponse.json(
      { error: "Could not submit your payment reference." },
      { status: 500 }
    );
  }
}
