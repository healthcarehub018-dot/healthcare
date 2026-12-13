"use client";

/**
 * Booking wizard — 7 steps:
 *   1 Service → 2 Doctor → 3 Type → 4 Date & time → 5 Patient → 6 Review → 7 Success
 *
 * Availability is ALWAYS fetched from /api/booking/availability (server-side
 * computation from DoctorSchedule + DoctorTimeOff + existing appointments);
 * the calendar here never invents slots. The final booking is a POST to
 * /api/booking which re-validates everything inside a locked transaction —
 * a stale UI slot simply returns 409 `slot_taken` and the wizard refreshes
 * availability.
 *
 * Auth: guests may book (spec §7). If a customer session exists the patient
 * step is prefilled; booking is then linked via PatientProfile on the server.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Stethoscope,
  User,
} from "lucide-react";

/* ------------------------------------------------------------------ Types */

interface ServiceOption {
  id: string;
  title: string;
  summary: string;
  feePaise: number | null;
  durationMinutes: number | null;
}

interface DoctorOption {
  id: string;
  name: string;
  photoUrl: string | null;
  qualification: string | null;
  specialization: string | null;
  yearsExperience: number | null;
}

interface CustomerPrefill {
  name: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
}

export interface BookingSnapshot {
  bookingEnabled: boolean;
  advanceDays: number;
  minNoticeHours: number;
  services: ServiceOption[];
  doctors: DoctorOption[];
  customer: CustomerPrefill | null;
  whatsappNumber: string | null;
  supportPhone: string | null;
}

interface Slot {
  time: string;
  available: boolean;
  reason?: "booked" | "break" | "notice";
}

interface DayAvailability {
  dateKey: string;
  slots: Slot[];
  closedReason?: "booking_disabled" | "past" | "outside_window" | "no_schedule" | "time_off";
}

interface SuccessInfo {
  reference: string;
  status: string;
  dateKey: string;
  time: string;
  serviceName: string;
  doctorName: string;
}

const STEPS = [
  "Service",
  "Doctor",
  "Type",
  "Date & time",
  "Details",
  "Review",
  "Done",
] as const;

const APPOINTMENT_TYPES = [
  {
    id: "IN_PERSON",
    title: "In-person consultation",
    body: "Visit the clinic and meet your doctor face to face.",
  },
] as const;

/* ------------------------------------------------------------- Date helpers */

const IST_OFFSET = 330 * 60_000;

function todayKeyIst(): string {
  const ist = new Date(Date.now() + IST_OFFSET);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(
    ist.getUTCDate()
  ).padStart(2, "0")}`;
}

function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(
    next.getUTCDate()
  ).padStart(2, "0")}`;
}

function formatLongDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function format12h(time: string): string {
  const [hRaw, m] = time.split(":").map(Number);
  const suffix = hRaw >= 12 ? "PM" : "AM";
  const h = hRaw % 12 || 12;
  return `${h}:${String(m).padStart(2, "0")} ${suffix}`;
}

function formatFee(paise: number | null): string | null {
  if (paise === null) return null;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

/* ------------------------------------------------------------------ Wizard */

interface Props {
  snapshot: BookingSnapshot;
}

export function BookingWizard({ snapshot }: Props) {
  const [step, setStep] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [appointmentType, setAppointmentType] = useState<string>("IN_PERSON");
  const [dateKey, setDateKey] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [name, setName] = useState(snapshot.customer?.name ?? "");
  const [email, setEmail] = useState(snapshot.customer?.email ?? "");
  const [phone, setPhone] = useState(snapshot.customer?.phone ?? "");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessInfo | null>(null);
  const [availability, setAvailability] = useState<DayAvailability | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [monthOffset, setMonthOffset] = useState(0);
  const idempotencyKey = useRef<string>(
    `bk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
  const headingRef = useRef<HTMLHeadingElement>(null);

  const service = useMemo(
    () => snapshot.services.find((s) => s.id === serviceId) ?? null,
    [snapshot.services, serviceId]
  );
  const doctor = useMemo(
    () => snapshot.doctors.find((d) => d.id === doctorId) ?? null,
    [snapshot.doctors, doctorId]
  );

  /* Focus the step heading on navigation (a11y). */
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  /* Fetch availability whenever the doctor/date changes. */
  useEffect(() => {
    if (!doctorId || !dateKey) {
      setAvailability(null);
      return;
    }
    let cancelled = false;
    setLoadingSlots(true);
    const controller = new AbortController();
    fetch(`/api/booking/availability?doctorId=${encodeURIComponent(doctorId)}&date=${dateKey}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load failed"))))
      .then((data: DayAvailability) => {
        if (!cancelled) setAvailability(data);
      })
      .catch(() => {
        if (!cancelled) setAvailability(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [doctorId, dateKey]);

  const goto = useCallback((next: number) => {
    setErrors({});
    setSubmitError(null);
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  /* ------------------------------------------------------------ Validation */

  function validateDetails(): boolean {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Please enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      next.email = "Enter a valid email address.";
    if (!/^[+0-9()\-\s]{7,20}$/.test(phone.trim()))
      next.phone = "Enter a valid mobile number.";
    if (reason.length > 300) next.reason = "Please keep the reason under 300 characters.";
    if (notes.length > 500) next.notes = "Please keep notes under 500 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  /* ---------------------------------------------------------------- Submit */

  async function submitBooking() {
    if (!service || !doctor || !dateKey || !time) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateKey,
          time,
          doctorId: doctor.id,
          serviceId: service.id,
          appointmentType,
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          reason: reason.trim() || null,
          notes: notes.trim() || null,
          idempotencyKey: idempotencyKey.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.error || "Could not complete the booking. Please try again.");
        // Slot conflicts: refresh availability so the patient sees reality.
        if (res.status === 409) {
          setTime(null);
          setAvailability(null);
          if (dateKey && doctorId) {
            setLoadingSlots(true);
            fetch(`/api/booking/availability?doctorId=${encodeURIComponent(doctorId)}&date=${dateKey}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((d: DayAvailability | null) => d && setAvailability(d))
              .catch(() => undefined)
              .finally(() => setLoadingSlots(false));
          }
        }
        return;
      }
      setSuccess({ ...data.appointment, dateKey, time });
      setStep(6);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setSubmitError("Network error — please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  /* --------------------------------------------------------------- Calendar */

  const calendarDays = useMemo(() => {
    const today = todayKeyIst();
    const firstOfWindow = today;
    const lastOfWindow = addDaysKey(today, snapshot.advanceDays);
    // Build the visible month grid (monthOffset from the current IST month).
    const base = new Date(Date.now() + IST_OFFSET);
    const viewYear = base.getUTCFullYear();
    const viewMonth = base.getUTCMonth() + monthOffset;
    const first = new Date(Date.UTC(viewYear, viewMonth, 1));
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const leading = first.getUTCDay();
    const cells: (string | null)[] = [];
    for (let i = 0; i < leading; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const key = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push(key >= firstOfWindow && key <= lastOfWindow ? key : null);
    }
    return { cells, label: first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) };
  }, [monthOffset, snapshot.advanceDays]);

  const canGoPrevMonth = monthOffset > 0;
  const canGoNextMonth = monthOffset < 2;

  /* --------------------------------------------------------------- Render */

  const stepTitle = STEPS[step];

  return (
    <div className="rounded-2xl border border-black/10 bg-white shadow-sm">
      {/* Progress rail */}
      <ol
        className="flex gap-1 overflow-x-auto border-b border-black/10 px-4 py-4 sm:px-6"
        aria-label="Booking progress"
      >
        {STEPS.map((label, i) => {
          const state = i === step ? "current" : i < step ? "done" : "todo";
          return (
            <li key={label} className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => i < step && goto(i)}
                disabled={i > step}
                aria-current={state === "current" ? "step" : undefined}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  state === "current"
                    ? "bg-[#104D38] text-white"
                    : state === "done"
                      ? "bg-[#E9F1E8] text-[#104D38]"
                      : "text-black/35"
                } ${i < step ? "hover:bg-[#DCEAD8]" : ""}`}
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-[10px]">
                  {state === "done" ? <Check className="h-2.5 w-2.5" /> : i + 1}
                </span>
                <span className="hidden sm:inline">{label}</span>
              </button>
              {i < STEPS.length - 1 && (
                <span className="h-px w-3 bg-black/10 sm:w-5" aria-hidden />
              )}
            </li>
          );
        })}
      </ol>

      <div className="px-4 py-6 sm:px-6 sm:py-8">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-bold text-[#242824] outline-none sm:text-2xl"
        >
          {step === 6 ? "Booking confirmed" : `Step ${step + 1} · ${stepTitle}`}
        </h2>

        {/* ---------------------------------------------------- Step 1: service */}
        {step === 0 && (
          <div className="mt-5">
            <p className="mb-4 text-sm text-black/60">
              Choose the service you&apos;d like to book. Fees and durations are
              shown only when configured by our team.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {snapshot.services.map((s) => {
                const selected = s.id === serviceId;
                const fee = formatFee(s.feePaise);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setServiceId(s.id)}
                    aria-pressed={selected}
                    className={`rounded-xl border p-4 text-left transition ${
                      selected
                        ? "border-[#104D38] bg-[#F3F8F2] ring-1 ring-[#104D38]"
                        : "border-black/10 hover:border-black/25"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[#242824]">{s.title}</span>
                      {selected && (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-[#104D38]" aria-hidden />
                      )}
                    </div>
                    {s.summary && (
                      <p className="mt-1 line-clamp-2 text-sm text-black/55">{s.summary}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      {fee && (
                        <span className="rounded-full bg-[#E9F1E8] px-2 py-0.5 font-semibold text-[#104D38]">
                          {fee}
                        </span>
                      )}
                      {s.durationMinutes && (
                        <span className="rounded-full bg-black/5 px-2 py-0.5 text-black/60">
                          {s.durationMinutes} min
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
            <StepNav
              onBack={() => goto(-1)}
              backLabel="Home"
              backHref="/"
              onNext={() => serviceId && goto(1)}
              nextDisabled={!serviceId}
              nextLabel="Continue"
            />
          </div>
        )}

        {/* ----------------------------------------------------- Step 2: doctor */}
        {step === 1 && (
          <div className="mt-5">
            <p className="mb-4 text-sm text-black/60">
              Select your doctor. Only clinicians accepting online bookings are
              shown.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {snapshot.doctors.map((d) => {
                const selected = d.id === doctorId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDoctorId(d.id)}
                    aria-pressed={selected}
                    className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                      selected
                        ? "border-[#104D38] bg-[#F3F8F2] ring-1 ring-[#104D38]"
                        : "border-black/10 hover:border-black/25"
                    }`}
                  >
                    {d.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={d.photoUrl}
                        alt=""
                        className="h-12 w-12 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#E9F1E8]">
                        <Stethoscope className="h-6 w-6 text-[#104D38]" aria-hidden />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#242824]">{d.name}</span>
                        {selected && (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#104D38]" aria-hidden />
                        )}
                      </span>
                      {d.specialization && (
                        <span className="mt-0.5 block text-sm text-[#104D38]">
                          {d.specialization}
                        </span>
                      )}
                      <span className="mt-0.5 block text-xs text-black/55">
                        {[d.qualification, d.yearsExperience ? `${d.yearsExperience} yrs experience` : null]
                          .filter(Boolean)
                          .join(" · ") || "Suzzmed clinician"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <StepNav onBack={() => goto(0)} onNext={() => doctorId && goto(2)} nextDisabled={!doctorId} />
          </div>
        )}

        {/* ----------------------------------------------- Step 3: appt type */}
        {step === 2 && (
          <div className="mt-5">
            <p className="mb-4 text-sm text-black/60">
              Choose how you&apos;d like to be seen.
            </p>
            <div className="grid gap-3">
              {APPOINTMENT_TYPES.map((t) => {
                const selected = t.id === appointmentType;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAppointmentType(t.id)}
                    aria-pressed={selected}
                    className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                      selected
                        ? "border-[#104D38] bg-[#F3F8F2] ring-1 ring-[#104D38]"
                        : "border-black/10 hover:border-black/25"
                    }`}
                  >
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#104D38]" aria-hidden />
                    <span className="flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#242824]">{t.title}</span>
                        {selected && (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#104D38]" aria-hidden />
                        )}
                      </span>
                      <span className="mt-0.5 block text-sm text-black/55">{t.body}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <StepNav onBack={() => goto(1)} onNext={() => goto(3)} />
          </div>
        )}

        {/* --------------------------------------------- Step 4: date & time */}
        {step === 3 && (
          <div className="mt-5">
            <p className="mb-4 text-sm text-black/60">
              All times are shown in Indian Standard Time (Asia/Kolkata).
            </p>
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Calendar */}
              <div className="rounded-xl border border-black/10 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setMonthOffset((m) => Math.max(0, m - 1))}
                    disabled={!canGoPrevMonth}
                    aria-label="Previous month"
                    className="rounded-lg border border-black/10 p-1.5 transition hover:border-black/30 disabled:opacity-30"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                  </button>
                  <span className="text-sm font-semibold text-[#242824]">
                    {calendarDays.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMonthOffset((m) => Math.min(2, m + 1))}
                    disabled={!canGoNextMonth}
                    aria-label="Next month"
                    className="rounded-lg border border-black/10 p-1.5 transition hover:border-black/30 disabled:opacity-30"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-black/40">
                  {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                    <div key={`${d}-${i}`} aria-hidden>
                      {d}
                    </div>
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-7 gap-1">
                  {calendarDays.cells.map((key, i) => {
                    if (!key) return <div key={`pad-${i}`} />;
                    const selected = key === dateKey;
                    const isToday = key === todayKeyIst();
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setDateKey(key);
                          setTime(null);
                        }}
                        aria-pressed={selected}
                        aria-label={formatLongDate(key)}
                        className={`aspect-square rounded-lg text-sm font-medium transition ${
                          selected
                            ? "bg-[#104D38] text-white"
                            : isToday
                              ? "border border-[#104D38] text-[#104D38] hover:bg-[#E9F1E8]"
                              : "text-[#242824] hover:bg-black/5"
                        }`}
                      >
                        {Number(key.slice(8))}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-black/45">
                  <Calendar className="h-3.5 w-3.5" aria-hidden />
                  Booking window: next {snapshot.advanceDays} days
                </p>
              </div>

              {/* Slots */}
              <div className="rounded-xl border border-black/10 p-4">
                <p className="mb-3 text-sm font-semibold text-[#242824]">
                  {dateKey ? formatLongDate(dateKey) : "Pick a date to see times"}
                </p>
                {!dateKey && (
                  <p className="py-8 text-center text-sm text-black/45">
                    Select a date from the calendar.
                  </p>
                )}
                {dateKey && loadingSlots && (
                  <p className="py-8 text-center text-sm text-black/45">
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin" aria-hidden />
                    Loading available times…
                  </p>
                )}
                {dateKey && !loadingSlots && availability?.closedReason && (
                  <p className="py-8 text-center text-sm text-black/50">
                    {availability.closedReason === "time_off"
                      ? "The doctor is away on this date."
                      : availability.closedReason === "no_schedule"
                        ? "The doctor isn't consulting on this day."
                        : availability.closedReason === "outside_window"
                          ? "This date is outside the booking window."
                          : availability.closedReason === "booking_disabled"
                            ? "Online booking is currently paused."
                            : "This date is unavailable."}
                  </p>
                )}
                {dateKey && !loadingSlots && availability && availability.slots.length === 0 && !availability.closedReason && (
                  <p className="py-8 text-center text-sm text-black/50">
                    No consultation hours configured for this day.
                  </p>
                )}
                {dateKey && !loadingSlots && availability && availability.slots.length > 0 && (
                  <>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {availability.slots.map((slot) => {
                        const selected = slot.time === time;
                        return (
                          <button
                            key={slot.time}
                            type="button"
                            disabled={!slot.available}
                            onClick={() => setTime(slot.time)}
                            aria-pressed={selected}
                            title={
                              slot.reason === "booked"
                                ? "Already booked"
                                : slot.reason === "break"
                                  ? "Break time"
                                  : slot.reason === "notice"
                                    ? "Too soon to book"
                                    : undefined
                            }
                            className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                              selected
                                ? "border-[#104D38] bg-[#104D38] text-white"
                                : slot.available
                                  ? "border-black/15 text-[#242824] hover:border-[#104D38] hover:bg-[#F3F8F2]"
                                  : "cursor-not-allowed border-black/5 bg-black/[0.03] text-black/25 line-through"
                            }`}
                          >
                            {format12h(slot.time)}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-black/45">
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-sm border border-black/15" aria-hidden />
                        Available
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-sm bg-black/[0.06]" aria-hidden />
                        Unavailable
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
            <StepNav onBack={() => goto(2)} onNext={() => dateKey && time && goto(4)} nextDisabled={!dateKey || !time} />
          </div>
        )}

        {/* ------------------------------------------------ Step 5: details */}
        {step === 4 && (
          <div className="mt-5 max-w-xl">
            {snapshot.customer && (
              <p className="mb-4 rounded-lg bg-[#E9F1E8] px-3 py-2 text-xs text-[#104D38]">
                Signed in as {snapshot.customer.email}
                {!snapshot.customer.emailVerified &&
                  " — your verified details will be linked after booking."}
              </p>
            )}
            <div className="space-y-4">
              <Field label="Full name" error={errors.name} required>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  maxLength={120}
                  className="input-base"
                  placeholder="Your full name"
                />
              </Field>
              <Field label="Mobile number" error={errors.phone} required>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  maxLength={20}
                  className="input-base"
                  placeholder="+91 98765 43210"
                />
              </Field>
              <Field
                label="Email address"
                error={errors.email}
                required
                hint="Used for your booking reference and updates."
              >
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={200}
                  className="input-base"
                  placeholder="you@example.com"
                />
              </Field>
              <Field label="Reason for appointment" error={errors.reason} optional>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={300}
                  className="input-base"
                  placeholder="e.g. follow-up consultation"
                />
              </Field>
              <Field label="Additional notes" error={errors.notes} optional>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  rows={3}
                  className="input-base"
                  placeholder="Anything the clinic should know (optional)"
                />
              </Field>
              <p className="text-xs leading-relaxed text-black/45">
                Please don&apos;t share sensitive medical details here — our team
                will collect what&apos;s needed during your visit.
              </p>
            </div>
            <StepNav onBack={() => goto(3)} onNext={() => validateDetails() && goto(5)} />
          </div>
        )}

        {/* --------------------------------------------------- Step 6: review */}
        {step === 5 && (
          <div className="mt-5 max-w-xl">
            <dl className="divide-y divide-black/10 rounded-xl border border-black/10">
              <ReviewRow icon={<Stethoscope className="h-4 w-4" aria-hidden />} label="Service">
                {service?.title}
              </ReviewRow>
              <ReviewRow icon={<User className="h-4 w-4" aria-hidden />} label="Doctor">
                {doctor?.name}
                {doctor?.specialization ? (
                  <span className="block text-xs font-normal text-black/50">
                    {doctor.specialization}
                  </span>
                ) : null}
              </ReviewRow>
              <ReviewRow icon={<MapPin className="h-4 w-4" aria-hidden />} label="Type">
                In-person consultation
              </ReviewRow>
              <ReviewRow icon={<Calendar className="h-4 w-4" aria-hidden />} label="Date">
                {dateKey ? formatLongDate(dateKey) : "—"}
              </ReviewRow>
              <ReviewRow icon={<Clock className="h-4 w-4" aria-hidden />} label="Time">
                {time ? `${format12h(time)} (IST)` : "—"}
              </ReviewRow>
              {service?.durationMinutes ? (
                <ReviewRow icon={<Clock className="h-4 w-4" aria-hidden />} label="Duration">
                  {service.durationMinutes} minutes
                </ReviewRow>
              ) : null}
              {formatFee(service?.feePaise ?? null) ? (
                <ReviewRow icon={<Check className="h-4 w-4" aria-hidden />} label="Consultation fee">
                  {formatFee(service?.feePaise ?? null)} — payable at the clinic
                </ReviewRow>
              ) : null}
              <ReviewRow icon={<User className="h-4 w-4" aria-hidden />} label="Patient">
                {name}
                <span className="block text-xs font-normal text-black/50">
                  {phone} · {email}
                </span>
              </ReviewRow>
            </dl>

            <label className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-black/55">
              <input type="checkbox" checked readOnly className="mt-0.5" />
              <span>
                I understand this is a booking <em>request</em> — the clinic
                confirms every appointment, and I&apos;ll receive a reference ID
                to track it. Cancellations are free up to{" "}
                {snapshot.minNoticeHours}+ hours before the visit.
              </span>
            </label>

            {submitError && (
              <p
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {submitError}
              </p>
            )}

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => goto(4)}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-4 py-2.5 text-sm font-semibold text-[#242824] transition hover:border-black/30 disabled:opacity-50"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
              </button>
              <button
                type="button"
                onClick={submitBooking}
                disabled={submitting}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#104D38] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0C3D2C] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Confirming…
                  </>
                ) : (
                  <>
                    Confirm booking
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ------------------------------------------------ Step 7: success */}
        {step === 6 && success && (
          <div className="mt-5 max-w-xl text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#E9F1E8]">
              <CheckCircle2 className="h-7 w-7 text-[#104D38]" aria-hidden />
            </div>
            <h3 className="mt-4 text-lg font-bold text-[#242824]">
              Your appointment request is in
            </h3>
            <p className="mt-1 text-sm text-black/60">
              Our team will confirm it shortly. Keep this reference for support.
            </p>

            <div className="mt-5 rounded-xl border border-dashed border-[#104D38]/40 bg-[#F3F8F2] p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#104D38]">
                Appointment reference
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-[#242824]">
                {success.reference}
              </p>
              <p className="mt-1 text-xs font-medium text-[#104D38]">
                Status: {success.status === "REQUESTED" ? "Pending confirmation" : success.status}
              </p>
            </div>

            <dl className="mt-5 divide-y divide-black/10 rounded-xl border border-black/10 text-left">
              <ReviewRow icon={<Stethoscope className="h-4 w-4" aria-hidden />} label="Service">
                {success.serviceName}
              </ReviewRow>
              <ReviewRow icon={<User className="h-4 w-4" aria-hidden />} label="Doctor">
                {success.doctorName}
              </ReviewRow>
              <ReviewRow icon={<Calendar className="h-4 w-4" aria-hidden />} label="When">
                {formatLongDate(success.dateKey)} · {format12h(success.time)} IST
              </ReviewRow>
            </dl>

            <div className="mt-5 rounded-xl bg-black/[0.04] p-4 text-left text-sm leading-relaxed text-black/60">
              <p className="font-semibold text-[#242824]">Next steps</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>Wait for our confirmation call or message.</li>
                <li>Arrive 10 minutes early with a valid ID.</li>
                <li>Need to change it? Manage it from your dashboard.</li>
              </ul>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Link
                href="/my-account/appointments"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#104D38] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0C3D2C]"
              >
                View my appointments
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-black/15 px-5 py-2.5 text-sm font-semibold text-[#242824] transition hover:border-black/30"
              >
                Back to website
              </Link>
            </div>

            {snapshot.whatsappNumber && (
              <p className="mt-4 text-xs text-black/45">
                Questions?{" "}
                <a
                  href={`https://wa.me/${snapshot.whatsappNumber.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(
                    `Hello Suzzmed, I have a booking question. Reference ${success.reference}.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#104D38] hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                  Message us on WhatsApp
                </a>{" "}
                — please include your reference, not medical details.
              </p>
            )}
          </div>
        )}
      </div>

      <style jsx global>{`
        .input-base {
          width: 100%;
          border-radius: 0.625rem;
          border: 1px solid rgba(0, 0, 0, 0.12);
          background: #fff;
          padding: 0.625rem 0.875rem;
          font-size: 0.875rem;
          color: #242824;
          outline: none;
          transition: border-color 0.15s ease;
        }
        .input-base:focus {
          border-color: #104d38;
          box-shadow: 0 0 0 3px rgba(16, 77, 56, 0.12);
        }
        .input-base::placeholder {
          color: rgba(0, 0, 0, 0.3);
        }
      `}</style>
    </div>
  );
}

/* ------------------------------------------------------------- Sub-components */

function StepNav({
  onBack,
  onNext,
  nextDisabled,
  backLabel = "Back",
  backHref,
  nextLabel = "Continue",
}: {
  onBack: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
  backLabel?: string;
  backHref?: string;
  nextLabel?: string;
}) {
  const back =
    backHref !== undefined ? (
      <a
        href={backHref}
        className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-4 py-2.5 text-sm font-semibold text-[#242824] transition hover:border-black/30"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {backLabel}
      </a>
    ) : (
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-4 py-2.5 text-sm font-semibold text-[#242824] transition hover:border-black/30"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {backLabel}
      </button>
    );

  return (
    <div className="mt-6 flex items-center gap-3">
      {back}
      <button
        type="button"
        onClick={onNext}
        disabled={nextDisabled}
        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#104D38] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0C3D2C] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none sm:px-8"
      >
        {nextLabel}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

function Field({
  label,
  error,
  hint,
  required,
  optional,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-semibold text-[#242824]">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
        {optional && <span className="ml-1 text-xs font-normal text-black/40">(optional)</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-black/45">{hint}</p>}
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

function ReviewRow({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span className="mt-0.5 text-[#104D38]" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs font-medium text-black/45">{label}</dt>
        <dd className="mt-0.5 text-sm font-semibold text-[#242824]">{children}</dd>
      </div>
    </div>
  );
}
