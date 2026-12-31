import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentCustomer } from "@/lib/shop/customers";
import {
  AIEngineError,
  retryCustomerGeneration,
} from "@/lib/ai/engine";
import { enforceRateLimit } from "@/lib/chatbot/rateLimit";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const bodySchema = z.object({
  generationId: z.string().min(1).max(64),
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
      identifier: customer.id,
      prefix: "rl_ai_retry",
      limit: 6,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many retry attempts. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Missing generation reference." }, { status: 400 });
    }

    // Verify the generation belongs to both the signed-in customer and the
    // entitlement in the URL before doing any work.
    const owned = await prisma.aIGeneration.findFirst({
      where: {
        id: parsed.data.generationId,
        customerId: customer.id,
        entitlementId: params.id,
      },
      select: { id: true },
    });
    if (!owned) {
      return NextResponse.json({ error: "Result not found." }, { status: 404 });
    }

    const generation = await retryCustomerGeneration({
      customerId: customer.id,
      generationId: owned.id,
    });
    return NextResponse.json({ generation });
  } catch (error) {
    if (error instanceof AIEngineError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("AI retry failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { error: "We could not retry right now. Your saved result is unchanged — please try again." },
      { status: 500 }
    );
  }
}
