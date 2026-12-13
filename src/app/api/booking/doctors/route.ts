/**
 * GET /api/booking/doctors?serviceId=... (optional filter)
 *
 * Public list of doctors eligible for booking: active DOCTOR accounts with
 * panel access enabled. Exposes only what a patient may see (name,
 * qualification, specialization, photo, experience) — never emails, roles or
 * internal notes.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { findNextAvailable } from "@/lib/booking/availability";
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

    const users = await prisma.adminUser.findMany({
      where: { role: "DOCTOR", active: true, doctorProfile: { accessEnabled: true } },
      select: {
        id: true,
        name: true,
        doctorProfile: {
          select: {
            photoUrl: true,
            qualification: true,
            specialization: true,
            yearsExperience: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    // "Next available" hint per doctor — bounded read, stops at first slot.
    const doctors = await Promise.all(
      users.map(async (user) => {
        const next = await findNextAvailable(user.id).catch(() => null);
        return {
          id: user.id,
          name: user.name,
          photoUrl: user.doctorProfile?.photoUrl ?? null,
          qualification: user.doctorProfile?.qualification ?? null,
          specialization: user.doctorProfile?.specialization ?? null,
          yearsExperience: user.doctorProfile?.yearsExperience ?? null,
          nextAvailable: next,
        };
      })
    );

    return NextResponse.json(
      { doctors },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("doctor list failed:", error);
    return NextResponse.json(
      { error: "Could not load doctors." },
      { status: 500 }
    );
  }
}
