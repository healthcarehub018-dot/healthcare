import { NextRequest, NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { AIEngineError } from "@/lib/ai/engine";
import { createPlanOrder } from "@/lib/ai/plans";
import { enforceRateLimit } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Step D -> Step E: turn a generated preview into an unlock attempt.
 * Price 0 unlocks immediately; otherwise one idempotent order is created for
 * the existing manual UPI/UTR verification flow. Payment itself is never
 * accepted here — only the server-side verification path unlocks a plan.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }
    const limit = await enforceRateLimit({
      identifier: customer.id,
      prefix: "rl_ai_order",
      limit: 10,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: "Too many attempts. Please wait." }, { status: 429 });
    }

    const result = await createPlanOrder({ customerId: customer.id, planId: params.id });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AIEngineError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("plan order failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not start checkout for this plan." }, { status: 500 });
  }
}
