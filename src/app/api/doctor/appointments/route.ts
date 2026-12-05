import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getCurrentDoctor } from "@/lib/doctor/auth";
import { getAppointments } from "@/lib/doctor/data";

export const dynamic = "force-dynamic";

/**
 * Doctor-scoped appointment list.
 *
 * The UI uses server components, but this endpoint exists so any future
 * client/API consumer is protected by the same server-side checks. It never
 * returns records outside the signed-in doctor's scope.
 */
export async function GET(request: NextRequest) {
  const doctor = await getCurrentDoctor();
  if (!doctor) {
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    return NextResponse.json({ error: "Doctor Panel access denied." }, { status: 403 });
  }

  const { searchParams } = request.nextUrl;
  const result = await getAppointments(doctor, {
    q: searchParams.get("q") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    date: searchParams.get("date") ?? undefined,
    doctorId: searchParams.get("doctorId") ?? undefined,
    page: Number(searchParams.get("page")) || 1,
  });

  return NextResponse.json(
    {
      total: result.total,
      page: result.page,
      pageCount: result.pageCount,
      appointments: result.appointments.map((appointment) => ({
        id: appointment.id,
        patientName: appointment.name,
        preferredDate: appointment.preferredDate,
        preferredTime: appointment.preferredTime,
        service: appointment.service,
        status: appointment.status,
        doctor: appointment.doctor
          ? { id: appointment.doctor.id, name: appointment.doctor.name }
          : null,
      })),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
