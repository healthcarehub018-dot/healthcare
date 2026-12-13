/**
 * POST /api/booking — create a patient booking.
 *
 * Public (guest bookings allowed per spec §7): the appointment is stored with
 * contact details and a reference, but never attached to an account unless a
 * verified customer session exists. All availability / double-booking
 * protection lives in createBooking() — this layer only validates input and
 * applies rate limiting.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createBooking } from "@/lib/booking/create";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BookingSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Invalid time"),
  doctorId: z.string().min(1),
  serviceId: z.string().max(100).optional().nullable(),
  appointmentType: z.enum(["IN_PERSON"]).optional(),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9()\-\s]{7,20}$/, "Enter a valid phone number"),
  reason: z.string().trim().max(300).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  idempotencyKey: z.string().min(8).max(64).optional().nullable(),
});

/** Minimal HTML/script stripping — defence in depth beyond Zod limits. */
function sanitize(value: string | null | undefined): string | null {
  if (!value) return null;
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, 500);
}

export async function POST(request: NextRequest) {
  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_booking",
      limit: 6,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many booking attempts. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = BookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid booking details." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const customer = await getCurrentCustomer();

    // Resolve the service name/fee from the CMS — never from client input.
    let serviceName: string | null = null;
    if (data.serviceId) {
      const service = await prismaServiceLookup(data.serviceId);
      if (!service) {
        return NextResponse.json(
          { error: "That service is no longer available." },
          { status: 400 }
        );
      }
      serviceName = service;
    }

    const result = await createBooking({
      dateKey: data.dateKey,
      time: data.time,
      doctorId: data.doctorId,
      serviceId: data.serviceId ?? null,
      serviceName,
      appointmentType: data.appointmentType ?? "IN_PERSON",
      name: sanitize(data.name) ?? "",
      email: sanitize(data.email) ?? "",
      phone: sanitize(data.phone) ?? "",
      reason: sanitize(data.reason),
      notes: sanitize(data.notes),
      customerId: customer?.id ?? null,
      idempotencyKey: data.idempotencyKey ?? null,
    });

    if (!result.ok) {
      const status =
        result.code === "slot_taken" || result.code === "invalid_slot"
          ? 409
          : result.code === "unknown_doctor" ||
              result.code === "outside_window" ||
              result.code === "past" ||
              result.code === "time_off" ||
              result.code === "no_schedule"
            ? 400
            : 503;
      return NextResponse.json(
        { error: result.message, code: result.code },
        { status }
      );
    }

    return NextResponse.json(
      {
        appointment: {
          reference: result.appointment.reference,
          status: result.appointment.status,
          dateKey: data.dateKey,
          time: data.time,
          serviceName: result.appointment.serviceName,
          doctorName: result.appointment.doctorName,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("booking POST failed:", error);
    return NextResponse.json(
      { error: "Could not complete the booking. Please try again." },
      { status: 500 }
    );
  }
}

/** Server-side service lookup — returns the title or null. */
async function prismaServiceLookup(serviceId: string): Promise<string | null> {
  const { prisma } = await import("@/lib/db");
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: { title: true, status: true },
  });
  if (!service || service.status !== "ACTIVE") return null;
  return service.title;
}
