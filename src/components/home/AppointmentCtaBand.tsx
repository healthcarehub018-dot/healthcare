import React from "react";
import Link from "next/link";
import { CalendarCheck, Clock, Stethoscope } from "lucide-react";

/**
 * Homepage appointment CTA band — links to the real booking wizard at
 * /appointments/book. Static copy only; no availability claims are made
 * here (the wizard shows live slots from the server).
 */
export function AppointmentCtaBand() {
  return (
    <section
      aria-label="Book an appointment"
      className="bg-[#104D38] text-white"
    >
      <div className="mx-auto flex max-w-medvi flex-col items-start gap-6 px-4 py-12 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-14">
        <div className="max-w-xl">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-white/70">
            <CalendarCheck className="h-4 w-4" aria-hidden />
            Appointments
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            See a Suzzmed doctor at a time that works for you
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-white/75 sm:text-base">
            Pick a service, choose your clinician and book an open slot in
            under a minute — you&apos;ll get a reference ID instantly and our
            team confirms every visit.
          </p>
          <div className="mt-4 flex flex-wrap gap-4 text-xs text-white/60">
            <span className="flex items-center gap-1.5">
              <Stethoscope className="h-3.5 w-3.5" aria-hidden />
              Doctor-led care
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden />
              Real-time availability
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
          <Link
            href="/appointments/book"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-bold text-[#104D38] transition hover:bg-[#E9F1E8]"
          >
            Book an appointment
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-white/30 px-7 py-3.5 text-sm font-semibold text-white transition hover:border-white/60"
          >
            Talk to us first
          </Link>
        </div>
      </div>
    </section>
  );
}
