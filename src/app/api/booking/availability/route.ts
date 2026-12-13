/**
 * GET /api/booking/availability?doctorId=...&date=YYYY-MM-DD
 *
 * Public availability lookup for the booking widget. Returns the real slot
 * list for one doctor/day computed from DoctorSchedule + DoctorTimeOff +
 * existing appointments. No private doctor data is exposed — only whether
 * each configured slot is open.
 */
import { NextRequest, NextResponse } from "next/server";
import { getDoctorDayAvailability } from "@/lib/booking/availability";
import { isValidDateKey } from "@/lib/booking/time";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_booking",
      limit: 60,
      windowSec: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a moment." },
        { status: 429 }
      );
    }

    const doctorId = request.nextUrl.searchParams.get("doctorId")?.trim();
    const date = request.nextUrl.searchParams.get("date")?.trim();
    if (!doctorId || !date || !isValidDateKey(date)) {
      return NextResponse.json(
        { error: "doctorId and a valid date are required." },
        { status: 400 }
      );
    }

    const availability = await getDoctorDayAvailability(doctorId, date);
    return NextResponse.json(availability, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("availability lookup failed:", error);
    return NextResponse.json(
      { error: "Could not load availability." },
      { status: 500 }
    );
  }
}
