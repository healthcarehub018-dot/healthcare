"use client";

import React, { useState } from "react";
import { ArrowRight, AlertCircle, CheckCircle2 } from "lucide-react";
import { submitContactMessage } from "@/actions/contact";

/**
 * The only interactive part of /contact — the inquiry form and its status.
 * The page shell around it (header, hero, coordination channels, footer) is
 * a server component so it can read the CMS and be ISR-cached.
 */
export function ContactForm() {
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus("loading");
    setErrorMessage("");

    const formData = new FormData(e.currentTarget);
    const res = await submitContactMessage(formData);

    if (res.success) {
      setStatus("success");
    } else {
      setStatus("error");
      setErrorMessage(res.error || "Failed to send message.");
    }
  };

  return (
    <div className="bg-white rounded-3xl p-8 sm:p-10 border border-black/5 shadow-sm">
      <h3 className="text-2xl font-bold text-[#242824] mb-2">Send a Message</h3>
      <p className="text-sm text-[#6A716B] mb-8">
        Please complete all required fields. We will follow up via your preferred channel.
      </p>

      {status === "success" ? (
        <div className="p-8 rounded-2xl bg-[#E9F1E8] text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-[#104D38] text-white flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8 text-[#5C775F]" />
          </div>
          <h4 className="text-xl font-bold text-[#104D38]">Thank you for reaching out!</h4>
          <p className="text-sm text-[#242824] max-w-md mx-auto leading-relaxed">
            Your message has been safely delivered to our care coordination desk. A representative
            will contact you shortly.
          </p>
          <button
            type="button"
            onClick={() => setStatus("idle")}
            className="px-6 py-2.5 rounded-full bg-[#104D38] text-white font-semibold text-sm"
          >
            Send Another Note
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {status === "error" && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-3">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Full Name *
              </label>
              <input
                type="text"
                name="name"
                required
                placeholder="e.g. Jane Doe"
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Email Address *
              </label>
              <input
                type="email"
                name="email"
                required
                placeholder="jane@example.com"
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Phone Number (Optional)
              </label>
              <input
                type="tel"
                name="phone"
                placeholder="+1 (555) 000-0000"
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Subject *
              </label>
              <input
                type="text"
                name="subject"
                required
                placeholder="Inquiry regarding weight care"
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
              Message *
            </label>
            <textarea
              name="message"
              rows={5}
              required
              placeholder="How can our care team assist you today?"
              className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#104D38] text-sm"
            />
          </div>

          <div className="flex items-start gap-3">
            <input
              type="checkbox"
              id="consent"
              name="consent"
              required
              className="mt-1 h-4 w-4 rounded border-gray-300 text-[#104D38] focus:ring-[#104D38]"
            />
            <label htmlFor="consent" className="text-xs text-[#6A716B] leading-relaxed">
              I consent to Suzzmed contacting me regarding my healthcare inquiry at the email or
              phone number provided. I acknowledge that this form is not intended for medical
              emergencies.
            </label>
          </div>

          <button
            type="submit"
            disabled={status === "loading"}
            className="w-full py-4 px-6 rounded-full bg-[#104D38] hover:bg-[#175840] disabled:bg-gray-400 text-white font-bold text-base transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2"
          >
            <span>{status === "loading" ? "Sending..." : "Submit Message"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
}
