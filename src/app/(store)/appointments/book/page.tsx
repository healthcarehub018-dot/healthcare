import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { getBookingConfig } from "@/lib/booking/config";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { BookingWizard } from "@/components/booking/BookingWizard";
import { BookAppointmentCta } from "@/components/booking/BookAppointmentCta";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Book an Appointment | Suzzmed Healthcare",
  description:
    "Book an in-person consultation with a Suzzmed doctor. Pick a service, choose your doctor, select an available time slot and confirm.",
  robots: { index: false, follow: true },
};

/**
 * Server component: loads the real CMS services, active doctors and the
 * signed-in customer (for prefill), then hands a plain data snapshot to the
 * client wizard. No availability is computed here — the wizard fetches it
 * per doctor/day from /api/booking/availability so it is always fresh.
 */
export default async function BookAppointmentPage() {
  const [config, customer, services, doctors] = await Promise.all([
    getBookingConfig(),
    getCurrentCustomer(),
    prisma.service.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        title: true,
        summary: true,
        consultationFeePaise: true,
        durationMinutes: true,
      },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.adminUser.findMany({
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
    }),
  ]);

  const doctorList = doctors.map((user) => ({
    id: user.id,
    name: user.name,
    photoUrl: user.doctorProfile?.photoUrl ?? null,
    qualification: user.doctorProfile?.qualification ?? null,
    specialization: user.doctorProfile?.specialization ?? null,
    yearsExperience: user.doctorProfile?.yearsExperience ?? null,
  }));

  const snapshot = {
    bookingEnabled: config.enabled,
    advanceDays: config.advanceDays,
    minNoticeHours: config.minNoticeHours,
    services: services.map((s) => ({
      id: s.id,
      title: s.title,
      summary: s.summary,
      feePaise: s.consultationFeePaise,
      durationMinutes: s.durationMinutes,
    })),
    doctors: doctorList,
    customer: customer
      ? {
          name: customer.name,
          email: customer.email,
          phone: customer.phone ?? null,
          emailVerified: customer.emailVerified,
        }
      : null,
    whatsappNumber: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || null,
    supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || null,
  };

  return (
    <div className="min-h-screen bg-[#F8F9F6]">
      <main className="mx-auto max-w-medvi px-4 py-10 sm:py-14">
        <nav className="mb-6 text-sm text-black/50" aria-label="Breadcrumb">
          <a href="/" className="hover:text-[#104D38]">
            Home
          </a>
          <span className="mx-2">/</span>
          <span className="text-black/70">Book an Appointment</span>
        </nav>

        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#104D38]">
            Appointments
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#242824] sm:text-4xl">
            Book an Appointment
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-black/60 sm:text-base">
            Choose a service, pick your doctor and select an available time.
            You&apos;ll get a reference ID right away — our team confirms every
            booking.
          </p>
        </header>

        {!config.enabled || services.length === 0 || doctorList.length === 0 ? (
          <BookAppointmentCta
            reason={!config.enabled ? "disabled" : services.length === 0 ? "no_services" : "no_doctors"}
            supportPhone={snapshot.supportPhone}
            whatsappNumber={snapshot.whatsappNumber}
          />
        ) : (
          <BookingWizard snapshot={snapshot} />
        )}
      </main>
    </div>
  );
}
