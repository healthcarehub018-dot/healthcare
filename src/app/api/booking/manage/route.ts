/**
 * POST /api/booking/manage — patient cancellation and reschedule requests.
 *
 * Requires a signed-in customer; ownership is re-checked server-side against
 * PatientProfile linkage or a VERIFIED email match (never an unverified
 * guess). Actions: "cancel" | "reschedule".
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { cancelOwnAppointment, requestReschedule } from "@/lib/booking/manage";
import { isValidDateKey, isValidTimeKey } from "@/lib/booking/time";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ManageSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("cancel"),
    appointmentId: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal("reschedule"),
    appointmentId: z.string().min(1).max(64),
    dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^\d{2}:\d{2}$/),
    note: z.string().trim().max(300).optional(),
  }),
]);

export async function POST(request: NextRequest) {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_booking",
      limit: 10,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json(
        { error: "Please sign in to manage your appointments.", code: "auth_required" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = ManageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const result =
      data.action === "cancel"
        ? await cancelOwnAppointment(data.appointmentId, customer)
        : isValidDateKey(data.dateKey) && isValidTimeKey(data.time)
          ? await requestReschedule(data.appointmentId, customer, {
              dateKey: data.dateKey,
              time: data.time,
              note: data.note,
            })
          : { ok: false, error: "Invalid date or time." };

    if (!result.ok) {
      const notFound = result.error === "Appointment not found.";
      return NextResponse.json(
        { error: result.error },
        { status: notFound ? 404 : 409 }
      );
    }

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("booking manage failed:", error);
    return NextResponse.json(
      { error: "Could not update the appointment. Please try again." },
      { status: 500 }
    );
  }
}
