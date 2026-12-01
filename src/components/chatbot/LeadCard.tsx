"use client";

import React, { useState } from "react";
import { ArrowLeft, CircleCheck, LoaderCircle, Send } from "lucide-react";
import { submitLead } from "./api";
import type { PublicChatbotConfig } from "@/lib/chatbot/types";

/**
 * In-chat lead card: form -> explicit confirmation -> submission.
 * Nothing is sent until the visitor presses "Confirm & send".
 */
export function LeadCard({ config }: { config: PublicChatbotConfig }) {
  const [step, setStep] = useState<"form" | "confirm" | "done">("form");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const formValid =
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    emailValid &&
    consent;

  const submit = async () => {
    if (!formValid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitLead({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        message: message.trim() || undefined,
        consent: true,
        confirmed: true,
      });
      setReference(result.referenceCode || null);
      setDuplicate(Boolean(result.duplicate));
      setStep("done");
    } catch (caught) {
      const messageText =
        caught instanceof Error && caught.message
          ? caught.message
          : "We couldn't send that just now. Please try again.";
      setError(messageText);
      setStep("form");
    } finally {
      setSubmitting(false);
    }
  };

  const labelClass = "block text-[10px] font-bold uppercase tracking-wider text-[#242824]";
  const inputClass =
    "mt-1 w-full rounded-xl border border-black/[0.08] bg-[#F8F9F6] px-3 py-2 text-[13px] text-[#242824] placeholder:text-[#A7AEA8] focus:border-[#2E936F]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2E936F]/15";

  if (step === "done") {
    return (
      <div className="max-w-full rounded-2xl rounded-bl-md border border-black/[0.06] bg-white p-4 shadow-[0_1px_3px_rgba(16,33,17,0.05)]">
        <div className="flex items-start gap-3">
          <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#2E936F]" strokeWidth={1.75} />
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold text-[#242824]">
              {duplicate
                ? "We already have your recent enquiry"
                : `Thanks, ${firstName.trim()}. Your enquiry has been sent.`}
            </p>
            <p className="mt-1 text-[12.5px] leading-[19px] text-[#6F7770]">
              {duplicate
                ? "There's no need to send it again — the Suzzmed team already has your details on file."
                : "The Suzzmed care team has your details and can follow up by email."}
            </p>
            {reference && (
              <p className="mt-2 inline-block rounded-full bg-[#E9F1E8] px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#1B6549]">
                Reference {reference}
              </p>
            )}
            {config.contact?.email && (
              <p className="mt-2 text-[11.5px] text-[#8B928C]">
                You can also reach us at {config.contact.email}
                {config.contact.phone ? ` or ${config.contact.phone}` : ""}.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (step === "confirm") {
    return (
      <div className="max-w-full rounded-2xl rounded-bl-md border border-black/[0.06] bg-white p-4 shadow-[0_1px_3px_rgba(16,33,17,0.05)]">
        <p className="text-[13.5px] font-semibold text-[#242824]">Confirm your details</p>
        <dl className="mt-3 space-y-2 text-[12.5px]">
          <div className="flex justify-between gap-3">
            <dt className="text-[#8B928C]">Name</dt>
            <dd className="text-right font-medium text-[#242824]">
              {firstName.trim()} {lastName.trim()}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#8B928C]">Email</dt>
            <dd className="break-all text-right font-medium text-[#242824]">{email.trim()}</dd>
          </div>
          {phone.trim() && (
            <div className="flex justify-between gap-3">
              <dt className="text-[#8B928C]">Phone</dt>
              <dd className="text-right font-medium text-[#242824]">{phone.trim()}</dd>
            </div>
          )}
          {message.trim() && (
            <div className="flex justify-between gap-3">
              <dt className="shrink-0 text-[#8B928C]">Message</dt>
              <dd className="text-right font-medium text-[#242824]">{message.trim()}</dd>
            </div>
          )}
        </dl>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-[#FDF3F2] px-3 py-2 text-[11.5px] leading-4 text-[#A85B4C]"
          >
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStep("form")}
            disabled={submitting}
            className="flex items-center gap-1.5 rounded-full border border-black/[0.1] px-3.5 py-2 text-[12px] font-semibold text-[#6F7770] transition-colors hover:bg-[#F8F9F6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2E936F] disabled:opacity-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            Back
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#104D38] px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#175840] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
            ) : (
              <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            {submitting ? "Sending…" : "Confirm & send"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-full rounded-2xl rounded-bl-md border border-black/[0.06] bg-white p-4 shadow-[0_1px_3px_rgba(16,33,17,0.05)]">
      <p className="text-[13.5px] font-semibold text-[#242824]">
        Connect with the Suzzmed team
      </p>
      <p className="mt-1 text-[12px] leading-[18px] text-[#6F7770]">
        Share your contact details and our care team can follow up. Please don't include
        medical information.
      </p>

      <div className="mt-3 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="chat-lead-first">
              First name
            </label>
            <input
              id="chat-lead-first"
              type="text"
              autoComplete="given-name"
              className={inputClass}
              value={firstName}
              onChange={(event) => setFirstName(event.target.value.slice(0, 60))}
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="chat-lead-last">
              Last name
            </label>
            <input
              id="chat-lead-last"
              type="text"
              autoComplete="family-name"
              className={inputClass}
              value={lastName}
              onChange={(event) => setLastName(event.target.value.slice(0, 60))}
              required
            />
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="chat-lead-email">
            Email
          </label>
          <input
            id="chat-lead-email"
            type="email"
            autoComplete="email"
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value.slice(0, 200))}
            required
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="chat-lead-phone">
            Phone <span className="font-medium normal-case tracking-normal text-[#9AA39C]">(optional)</span>
          </label>
          <input
            id="chat-lead-phone"
            type="tel"
            autoComplete="tel"
            className={inputClass}
            value={phone}
            onChange={(event) => setPhone(event.target.value.slice(0, 30))}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="chat-lead-message">
            How can we help? <span className="font-medium normal-case tracking-normal text-[#9AA39C]">(optional)</span>
          </label>
          <textarea
            id="chat-lead-message"
            rows={2}
            className={`${inputClass} resize-none`}
            value={message}
            onChange={(event) => setMessage(event.target.value.slice(0, 600))}
            placeholder="e.g. I'd like to learn about your weight management program"
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2 text-[11.5px] leading-4 text-[#6F7770]">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-[1px] h-3.5 w-3.5 shrink-0 rounded border-gray-300 accent-[#104D38] focus:ring-[#104D38]"
          />
          <span>
            I consent to Suzzmed contacting me about my enquiry, as described in the privacy
            policy.
          </span>
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-[#FDF3F2] px-3 py-2 text-[11.5px] leading-4 text-[#A85B4C]"
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => {
          setError(null);
          setStep("confirm");
        }}
        disabled={!formValid}
        className="mt-4 w-full rounded-full bg-[#104D38] px-4 py-2.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#175840] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F] disabled:cursor-not-allowed disabled:bg-[#C9D2CB]"
      >
        Review enquiry
      </button>
    </div>
  );
}
