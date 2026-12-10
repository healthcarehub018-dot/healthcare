import { NextRequest, NextResponse } from "next/server";
import { leadSubmissionSchema } from "@/lib/chatbot/schemas";
import { createChatLead } from "@/lib/chatbot/leads";
import { getChatbotSettings } from "@/lib/chatbot/settings";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";
import type { LeadSubmission } from "@/lib/chatbot/types";

export const dynamic = "force-dynamic";

function jsonError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * Confirmed chat lead submission.
 * The client must send `confirmed: true` and `consent: true`; validation runs
 * again on the server before anything is written.
 */
export async function POST(request: NextRequest) {
  try {
    const settings = await getChatbotSettings();

    if (!settings.enabled) {
      return jsonError(403, "chatbot_disabled", "The assistant is currently turned off.");
    }
    if (!settings.leadGeneration) {
      return jsonError(403, "lead_disabled", "Enquiries are not available right now.");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(400, "invalid_request", "Invalid request.");
    }

    const decision = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      limit: settings.leadRateLimitPerHour,
      windowSec: 60 * 60,
      prefix: "rl_lead_",
    });
    if (!decision.allowed) {
      return jsonError(
        429,
        "rate_limited",
        "You've submitted several enquiries recently. Please try again later or contact us directly."
      );
    }

    const parsed = leadSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        400,
        "validation",
        parsed.error.issues[0]?.message || "Please check the form and try again."
      );
    }

    const result = await createChatLead(parsed.data as LeadSubmission);
    if (!result.success) {
      return jsonError(400, "lead_failed", result.error || "Unable to submit your enquiry.");
    }

    return NextResponse.json(
      {
        success: true,
        referenceCode: result.referenceCode,
        duplicate: Boolean(result.duplicate),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (_error) {
    console.error("Chat lead submission failed.");
    return jsonError(500, "server_error", "We couldn't send that just now. Please try again.");
  }
}
