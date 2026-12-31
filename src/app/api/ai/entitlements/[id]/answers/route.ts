import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { AIEngineError } from "@/lib/ai/engine";
import { savePlanAnswers } from "@/lib/ai/plans";
import { enforceRateLimit } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ answers: z.record(z.string(), z.unknown()) });

/** Draft autosave: persists questionnaire progress before submission. */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }
    const limit = await enforceRateLimit({
      identifier: customer.id,
      prefix: "rl_ai_draft",
      limit: 60,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: "Too many saves. Please wait." }, { status: 429 });
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid answers." }, { status: 400 });
    }

    const result = await savePlanAnswers({
      customerId: customer.id,
      planId: params.id,
      answers: parsed.data.answers,
    });
    if (!result.ok) {
      return NextResponse.json({ error: "Please review your answers.", fieldErrors: result.errors }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AIEngineError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("draft save failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not save your progress." }, { status: 500 });
  }
}
