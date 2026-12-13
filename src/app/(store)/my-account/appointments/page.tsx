import React from "react";
import Link from "next/link";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { prisma } from "@/lib/db";
import { Badge, EmptyState, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, "green" | "amber" | "gray" | "sand"> = {
  CONFIRMED: "green",
  COMPLETED: "gray",
  REQUESTED: "sand",
  RESCHEDULE_REQUESTED: "amber",
  CANCELLED: "amber",
};

export default async function AppointmentsPage() {
  const customer = await getCurrentCustomer();
  if (!customer) return null; // layout gates

  // Read-only match: appointments booked with this email (or already linked
  // through a patient profile). No records are modified here.
  const profiles = await prisma.patientProfile.findMany({
    where: {
      OR: [
        { customerId: customer.id },
        { email: { equals: customer.email, mode: "insensitive" } },
      ],
    },
    include: {
      appointments: {
        orderBy: { preferredDate: "desc" },
        include: { doctor: { select: { name: true } } },
      },
    },
  });
  const appointments = profiles.flatMap((profile) => profile.appointments);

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
          description="Book a consultation and it will appear here with its status."
          action={
            <Link
              href="/assessment"
              className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              Start an assessment
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {appointments.map((appointment) => (
            <div
              key={appointment.id}
              className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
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
                  {appointment.preferredDate} at {appointment.preferredTime}
                  {appointment.doctor
                    ? ` · Dr. ${appointment.doctor.name}`
                    : ""}
                </p>
              </div>
              <span className="text-xs text-[#6A716B] self-start sm:self-auto">
                Booked {new Date(appointment.createdAt).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
