import React from "react";
import Link from "next/link";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { prisma } from "@/lib/db";
import { Badge, EmptyState, SectionHeading } from "@/components/shop/ui";
import { AppointmentActions } from "@/components/booking/AppointmentActions";
import { canPatientCancel, canPatientReschedule } from "@/lib/booking/policy";
import { getBookingConfig } from "@/lib/booking/config";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, "green" | "amber" | "gray" | "sand"> = {
  CONFIRMED: "green",
  COMPLETED: "gray",
  REQUESTED: "sand",
  RESCHEDULE_REQUESTED: "amber",
  CANCELLED: "amber",
  REJECTED: "amber",
  NO_SHOW: "gray",
};

function isPast(appointment: {
  startAt: Date | null;
  preferredDate: string;
  preferredTime: string;
}): boolean {
  if (appointment.startAt) return appointment.startAt.getTime() < Date.now();
  // Legacy free-text rows: compare the IST date string.
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return appointment.preferredDate < today;
}

export default async function AppointmentsPage() {
  const customer = await getCurrentCustomer();
  if (!customer) return null; // layout gates

  const config = await getBookingConfig();

  // Ownership: an appointment shows here when its PatientProfile is linked to
  // this account, OR when the booking email matches a VERIFIED account email.
  // Unverified matches never surface guest bookings (spec §6).
  const profiles = await prisma.patientProfile.findMany({
    where: {
      OR: [
        { customerId: customer.id },
        ...(customer.emailVerified
          ? [{ email: { equals: customer.email, mode: "insensitive" as const } }]
          : []),
      ],
    },
    include: {
      appointments: {
        orderBy: [{ startAt: "desc" }, { preferredDate: "desc" }],
        include: { doctor: { select: { name: true } } },
      },
    },
  });
  const appointments = profiles.flatMap((profile) => profile.appointments);

  const now = new Date();
  const upcoming = appointments.filter(
    (a) => !isPast(a) && !["CANCELLED", "COMPLETED", "REJECTED", "NO_SHOW"].includes(a.status)
  );
  const past = appointments.filter(
    (a) => isPast(a) || ["CANCELLED", "COMPLETED", "REJECTED", "NO_SHOW"].includes(a.status)
  );

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Care"
        title="Your Appointments"
        description="Consultations booked with the Suzzmed clinical team."
      />

      {appointments.length === 0 ? (
        <EmptyState
          title="No appointments yet"
          description="Book a consultation and it will appear here with its reference and status."
          action={
            <Link
              href="/appointments/book"
              className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              Book an appointment
            </Link>
          }
        />
      ) : (
        <div className="space-y-8">
          {upcoming.length > 0 && (
            <section aria-label="Upcoming appointments">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.14em] text-[#104D38]">
                Upcoming
              </h2>
              <div className="space-y-4">
                {upcoming.map((appointment) => {
                  const cancelRule = canPatientCancel(appointment, now, config);
                  const rescheduleRule = canPatientReschedule(appointment, now);
                  return (
                    <div
                      key={appointment.id}
                      className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-[#242824]">
                              {appointment.service || "Consultation"}
                            </span>
                            <Badge tone={STATUS_TONE[appointment.status] ?? "sand"}>
                              {appointment.status.replace(/_/g, " ")}
                            </Badge>
                          </div>
                          <p className="text-xs text-[#6A716B]">
                            {appointment.startAt
                              ? appointment.startAt.toLocaleString("en-IN", {
                                  dateStyle: "full",
                                  timeStyle: "short",
                                  timeZone: "Asia/Kolkata",
                                })
                              : `${appointment.preferredDate} at ${appointment.preferredTime}`}
                            {appointment.doctor ? ` · Dr. ${appointment.doctor.name}` : ""}
                          </p>
                          {appointment.reference && (
                            <p className="text-xs font-mono text-[#104D38]">
                              Ref: {appointment.reference}
                            </p>
                          )}
                          {appointment.status === "RESCHEDULE_REQUESTED" &&
                            appointment.rescheduleRequest && (
                              <p className="text-xs text-blue-700">
                                Requested: {appointment.rescheduleRequest}
                              </p>
                            )}
                        </div>
                        <span className="text-xs text-[#6A716B] self-start sm:self-auto">
                          Booked {new Date(appointment.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <AppointmentActions
                        appointmentId={appointment.id}
                        canCancel={cancelRule.allowed}
                        canReschedule={rescheduleRule.allowed}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {past.length > 0 && (
            <section aria-label="Past appointments">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.14em] text-black/40">
                Past &amp; history
              </h2>
              <div className="space-y-4">
                {past.map((appointment) => (
                  <div
                    key={appointment.id}
                    className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm opacity-80"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[#242824]">
                            {appointment.service || "Consultation"}
                          </span>
                          <Badge tone={STATUS_TONE[appointment.status] ?? "sand"}>
                            {appointment.status.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <p className="text-xs text-[#6A716B]">
                          {appointment.startAt
                            ? appointment.startAt.toLocaleDateString("en-IN", {
                                dateStyle: "full",
                                timeZone: "Asia/Kolkata",
                              })
                            : appointment.preferredDate}
                          {appointment.doctor ? ` · Dr. ${appointment.doctor.name}` : ""}
                        </p>
                        {appointment.reference && (
                          <p className="text-xs font-mono text-[#104D38]">
                            Ref: {appointment.reference}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
