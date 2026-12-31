import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentCustomer } from "@/lib/shop/customers";
import {
  AIEngineError,
  submitQuestionnaireAndGenerate,
} from "@/lib/ai/engine";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const bodySchema = z.object({
  answers: z.record(z.string(), z.unknown()),
  consentGiven: z.boolean(),
});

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
      identifier: `${customer.id}:${getClientIdentifier(request.headers)}`,
      prefix: "rl_ai_submit",
      limit: 8,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a few minutes and try again." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please complete the questionnaire and consent before submitting." },
        { status: 400 }
      );
    }

    const generation = await submitQuestionnaireAndGenerate({
      customerId: customer.id,
      entitlementId: params.id,
      answers: parsed.data.answers,
      consentGiven: parsed.data.consentGiven,
    });
    return NextResponse.json({ generation });
  } catch (error) {
    if (error instanceof AIEngineError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          fieldErrors: error.fieldErrors,
        },
        { status: error.status }
      );
    }
    console.error("AI submit failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { error: "We could not prepare your guidance right now. Your order is safe — please try again." },
      { status: 500 }
    );
  }
}
