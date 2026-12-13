"use client";

/**
 * Honest fallback shown when booking cannot proceed server-side (booking
 * disabled, no active services, or no doctors configured). Never pretends a
 * slot exists — offers direct contact channels instead.
 */
import React from "react";
import { CalendarX2, MessageCircle, Phone } from "lucide-react";

interface Props {
  reason: "disabled" | "no_services" | "no_doctors";
  supportPhone?: string | null;
  whatsappNumber?: string | null;
}

const COPY: Record<Props["reason"], { title: string; body: string }> = {
  disabled: {
    title: "Online booking is currently paused",
    body: "We're not taking bookings online right now. Please contact us and we'll schedule your visit directly.",
  },
  no_services: {
    title: "No services available for booking yet",
    body: "Our service list is being updated. Please contact us and we'll help you find the right consultation.",
  },
  no_doctors: {
    title: "No doctors available for booking yet",
    body: "Our clinician schedule is being set up. Please contact us and we'll arrange your appointment.",
  },
};

export function BookAppointmentCta({ reason, supportPhone, whatsappNumber }: Props) {
  const copy = COPY[reason];
  const waHref = whatsappNumber
    ? `https://wa.me/${whatsappNumber.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(
        "Hello Suzzmed, I'd like to book an appointment."
      )}`
    : null;

  return (
    <div className="rounded-2xl border border-black/10 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E9F1E8]">
        <CalendarX2 className="h-6 w-6 text-[#104D38]" aria-hidden />
      </div>
      <h2 className="mt-4 text-lg font-bold text-[#242824]">{copy.title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-black/60">
        {copy.body}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {supportPhone && (
          <a
            href={`tel:${supportPhone.replace(/\s/g, "")}`}
            className="inline-flex items-center gap-2 rounded-lg bg-[#104D38] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0C3D2C]"
          >
            <Phone className="h-4 w-4" aria-hidden />
            {supportPhone}
          </a>
        )}
        {waHref && (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-black/15 bg-white px-4 py-2.5 text-sm font-semibold text-[#242824] transition hover:border-black/30"
          >
            <MessageCircle className="h-4 w-4" aria-hidden />
            Chat on WhatsApp
          </a>
        )}
        {!supportPhone && !waHref && (
          <a
            href="/contact"
            className="inline-flex items-center gap-2 rounded-lg bg-[#104D38] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0C3D2C]"
          >
            Contact us
          </a>
        )}
      </div>
    </div>
  );
}
