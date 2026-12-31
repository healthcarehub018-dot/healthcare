import { NextRequest, NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { AIEngineError, deleteCustomerAIData } from "@/lib/ai/engine";
import { enforceRateLimit } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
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
      prefix: "rl_ai_delete",
      limit: 10,
      windowSec: 3600,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
    }
    const result = await deleteCustomerAIData({
      customerId: customer.id,
      entitlementId: params.id,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof AIEngineError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("AI delete failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not delete your guidance data." }, { status: 500 });
  }
}
