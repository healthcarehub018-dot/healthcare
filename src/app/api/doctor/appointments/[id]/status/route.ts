import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentAdmin } from "@/lib/auth";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import {
  APPOINTMENT_STATUSES,
  canTransitionAppointmentStatus,
} from "@/lib/doctor/access";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  status: z.enum(APPOINTMENT_STATUSES),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const doctor = await getCurrentDoctor();
  if (!doctor) {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    return NextResponse.json({ error: "Doctor Panel access denied." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status payload." }, { status: 400 });
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: params.id },
    select: { id: true, doctorId: true, status: true },
  });
  if (!appointment) {
    return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
  }
  if (!doctor.isSuperAdmin && appointment.doctorId !== doctor.id) {
    return NextResponse.json({ error: "Not assigned to you." }, { status: 403 });
  }
  if (!canTransitionAppointmentStatus(appointment.status, parsed.data.status)) {
    return NextResponse.json(
      { error: `Cannot change ${appointment.status} to ${parsed.data.status}.` },
      { status: 409 }
    );
  }

  const updated = await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status: parsed.data.status },
    select: { id: true, status: true, updatedAt: true },
  });

  await prisma.auditLog.create({
    data: {
      adminUserId: doctor.id,
      adminName: doctor.name,
      entityType: "APPOINTMENT",
      entityId: appointment.id,
      action: "STATUS_CHANGE",
      summary: `Appointment status changed from ${appointment.status} to ${parsed.data.status} (API)`,
    },
  });

  return NextResponse.json(updated, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
