import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { AIEngineError } from "@/lib/ai/engine";
import { createOrResumePlan } from "@/lib/ai/plans";
import { enforceRateLimit } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ slug: z.string().trim().min(1).max(160) });

/** Step A -> Step B: choose a goal and open (or resume) its plan record. */
export async function POST(request: NextRequest) {
  try {
    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }
    const limit = await enforceRateLimit({
      identifier: customer.id,
      prefix: "rl_ai_plan_start",
      limit: 20,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please choose a goal." }, { status: 400 });
    }

    const plan = await createOrResumePlan(customer.id, parsed.data.slug);
    return NextResponse.json(plan);
  } catch (error) {
    if (error instanceof AIEngineError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("plan start failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not start this plan." }, { status: 500 });
  }
}
