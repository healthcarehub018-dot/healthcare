"use client";

import React, { useState, useTransition } from "react";
import { LoaderCircle, MessageCircle, Save } from "lucide-react";
import { saveChatbotSettings } from "@/actions/chatbot";
import type { ChatbotSettings } from "@/lib/chatbot/settings";

export function ChatbotSettingsForm({ settings }: { settings: ChatbotSettings }) {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{ kind: "success" | "error"; message: string } | null>(
    null
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setStatus(null);
    startTransition(async () => {
      const result = await saveChatbotSettings(formData);
      setStatus(
        result.success
          ? { kind: "success", message: "Chatbot settings saved." }
          : { kind: "error", message: result.error || "Could not save settings." }
      );
    });
  };

  const labelClass = "block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5";
  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]";
  const hintClass = "mt-1 text-[11px] text-[#6A716B]";

  const toggle = (
    name: "enabled" | "demo_mode" | "lead_generation",
    defaultChecked: boolean,
    label: string,
    hint: string
  ) => (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input
        type="checkbox"
        name={name}
        value="true"
        defaultChecked={defaultChecked}
        className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-[#104D38] focus:ring-[#104D38]"
      />
      <span>
        <span className="block text-sm font-semibold text-[#242824]">{label}</span>
        <span className="block text-[11.5px] leading-4 text-[#6A716B]">{hint}</span>
      </span>
    </label>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* Availability */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-5">
        <div className="flex items-center gap-2 border-b border-black/5 pb-3">
          <div className="w-8 h-8 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center">
            <MessageCircle className="w-4 h-4" />
          </div>
          <h2 className="text-base font-bold text-[#242824]">Availability & Mode</h2>
        </div>

        <div className="space-y-4">
          {toggle(
            "enabled",
            settings.enabled,
            "Show the chat assistant on the website",
            "Turns the floating chat widget on or off for visitors."
          )}
          {toggle(
            "demo_mode",
            settings.demoMode,
            "Demo mode",
            "Answers are assembled from published website content and labelled as demo answers. Used automatically when no AI provider is configured."
          )}
          {toggle(
            "lead_generation",
            settings.leadGeneration,
            "Enable lead capture",
            "Lets visitors share their contact details through the chat after explicit confirmation."
          )}
        </div>
      </div>

      {/* Copy */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-6">
        <h2 className="text-base font-bold text-[#242824] border-b border-black/5 pb-3">
          Assistant Copy
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className={labelClass} htmlFor="assistant_name">
              Assistant name
            </label>
            <input
              id="assistant_name"
              name="assistant_name"
              type="text"
              defaultValue={settings.assistantName}
              maxLength={40}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="greeting">
              Welcome greeting
            </label>
            <input
              id="greeting"
              name="greeting"
              type="text"
              defaultValue={settings.greeting}
              maxLength={120}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="welcome_message">
            Welcome message
          </label>
          <input
            id="welcome_message"
            name="welcome_message"
            type="text"
            defaultValue={settings.welcomeMessage}
            maxLength={140}
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="disclaimer">
            Disclaimer (shown under the composer)
          </label>
          <input
            id="disclaimer"
            name="disclaimer"
            type="text"
            defaultValue={settings.disclaimer}
            maxLength={300}
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="privacy_notice">
            Privacy notice (shown on the welcome screen)
          </label>
          <input
            id="privacy_notice"
            name="privacy_notice"
            type="text"
            defaultValue={settings.privacyNotice}
            maxLength={300}
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="suggestions">
            Suggested questions (one per line)
          </label>
          <textarea
            id="suggestions"
            name="suggestions"
            rows={4}
            defaultValue={settings.suggestions.join("\n")}
            placeholder={"What services do you offer?\nHow do your programs work?"}
            className={`${inputClass} resize-y`}
          />
          <p className={hintClass}>
            Leave empty to build suggestions automatically from your published services,
            programs and pages.
          </p>
        </div>
      </div>

      {/* Limits */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-6">
        <h2 className="text-base font-bold text-[#242824] border-b border-black/5 pb-3">
          Limits & Protection
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <label className={labelClass} htmlFor="rate_limit_per_minute">
              Messages / minute
            </label>
            <input
              id="rate_limit_per_minute"
              name="rate_limit_per_minute"
              type="number"
              min={1}
              max={120}
              defaultValue={settings.rateLimitPerMinute}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="lead_rate_limit_per_hour">
              Enquiries / hour
            </label>
            <input
              id="lead_rate_limit_per_hour"
              name="lead_rate_limit_per_hour"
              type="number"
              min={1}
              max={60}
              defaultValue={settings.leadRateLimitPerHour}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="max_message_length">
              Max message length
            </label>
            <input
              id="max_message_length"
              name="max_message_length"
              type="number"
              min={100}
              max={4000}
              step={50}
              defaultValue={settings.maxMessageLength}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="maintenance_message">
            Maintenance message (optional)
          </label>
          <input
            id="maintenance_message"
            name="maintenance_message"
            type="text"
            defaultValue={settings.maintenanceMessage || ""}
            maxLength={400}
            placeholder="e.g. Our assistant is being updated — please contact the care team directly."
            className={inputClass}
          />
          <p className={hintClass}>
            When set, visitors see this message instead of AI answers. Leave empty to disable.
          </p>
        </div>

        <p className="rounded-xl bg-[#F8F9F6] border border-black/5 px-4 py-3 text-[11.5px] leading-5 text-[#6A716B]">
          AI provider credentials (AI_PROVIDER, AI_API_KEY, AI_MODEL, AI_BASE_URL) are
          environment variables only. They are never shown or stored on this page.
        </p>
      </div>

      <div className="flex flex-col items-end gap-3">
        {status && (
          <p
            role="status"
            className={`text-xs font-semibold ${
              status.kind === "success" ? "text-[#1B6549]" : "text-[#A85B4C]"
            }`}
          >
            {status.message}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="px-8 py-3.5 rounded-full bg-[#104D38] hover:bg-[#175840] text-white text-sm font-bold transition-all shadow-md hover:shadow-lg flex items-center gap-2 disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="w-4 h-4 animate-spin" strokeWidth={2} />
          ) : (
            <Save className="w-4 h-4" />
          )}
          <span>{pending ? "Saving…" : "Save Chatbot Settings"}</span>
        </button>
      </div>
    </form>
  );
}
