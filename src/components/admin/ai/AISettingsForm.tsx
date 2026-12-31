"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, LoaderCircle, Save, ShieldAlert } from "lucide-react";
import { saveAIEngineSettingsAction } from "@/actions/ai";
import type { AIEngineSettings } from "@/lib/ai/settings";

export function AISettingsForm({ settings }: { settings: AIEngineSettings }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{ kind: "success" | "error"; message: string } | null>(
    null
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setStatus(null);
    startTransition(async () => {
      const result = await saveAIEngineSettingsAction(formData);
      setStatus(
        result.success
          ? { kind: "success", message: result.message || "AI engine settings saved." }
          : { kind: "error", message: result.error || "Could not save settings." }
      );
      if (result.success) router.refresh();
    });
  };

  const labelClass = "block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5";
  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]";
  const hintClass = "mt-1 text-[11px] text-[#6A716B]";

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-6"
    >
      <div className="flex items-start justify-between gap-4 border-b border-black/5 pb-3">
        <div>
          <h2 className="text-base font-bold text-[#242824]">Global AI Controls</h2>
          <p className="text-xs text-[#6A716B] mt-0.5">
            Controls apply immediately after saving. The API key is never editable here — it
            lives only in server environment variables.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#104D38] bg-[#E9F1E8] px-3 py-1 rounded-full shrink-0">
          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
          Admin only
        </span>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-[#F8F9F6] border border-black/5 p-4">
        <input
          type="checkbox"
          name="globalEnabled"
          value="true"
          defaultChecked={settings.globalEnabled}
          className="mt-0.5 h-4 w-4 accent-[#104D38]"
        />
        <span>
          <span className="block text-sm font-semibold text-[#242824]">
            Allow live AI generation
          </span>
          <span className="block text-[11.5px] leading-4 text-[#6A716B]">
            This is the global kill switch. When unchecked, no model calls are made for any
            service; customers automatically receive General Guidance instead and their
            purchases are unaffected. General Guidance still works even when this is checked
            but no API key is configured.
          </span>
        </span>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className={labelClass} htmlFor="modelOverride">
            Model override (optional)
          </label>
          <input
            id="modelOverride"
            name="modelOverride"
            type="text"
            defaultValue={settings.modelOverride ?? ""}
            maxLength={120}
            placeholder="Leave empty to use OPENAI_MODEL or engine default"
            className={inputClass}
          />
          <p className={hintClass}>
            Empty = follow server <code className="font-mono">OPENAI_MODEL</code> (or the
            built-in default model). This override takes precedence when set.
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="perCustomerDailyLimit">
            Customer daily generation limit
          </label>
          <input
            id="perCustomerDailyLimit"
            name="perCustomerDailyLimit"
            type="number"
            min={1}
            max={100}
            required
            defaultValue={settings.perCustomerDailyLimit}
            className={inputClass}
          />
          <p className={hintClass}>
            New guidance generations per customer per UTC day (retries reuse the same row).
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="inputCostPerMillionUsd">
            Input cost (USD / 1M tokens)
          </label>
          <input
            id="inputCostPerMillionUsd"
            name="inputCostPerMillionUsd"
            type="number"
            min={0}
            max={1000}
            step="0.01"
            required
            defaultValue={settings.inputCostPerMillionUsd}
            className={inputClass}
          />
          <p className={hintClass}>Used to estimate token cost in analytics (not billed here).</p>
        </div>
        <div>
          <label className={labelClass} htmlFor="outputCostPerMillionUsd">
            Output cost (USD / 1M tokens)
          </label>
          <input
            id="outputCostPerMillionUsd"
            name="outputCostPerMillionUsd"
            type="number"
            min={0}
            max={1000}
            step="0.01"
            required
            defaultValue={settings.outputCostPerMillionUsd}
            className={inputClass}
          />
          <p className={hintClass}>Used to estimate token cost in analytics (not billed here).</p>
        </div>
        <div>
          <label className={labelClass} htmlFor="retentionDays">
            Data retention (days)
          </label>
          <input
            id="retentionDays"
            name="retentionDays"
            type="number"
            min={30}
            max={3650}
            required
            defaultValue={settings.retentionDays}
            className={inputClass}
          />
          <p className={hintClass}>
            Questionnaire answers, results and consents older than this are removed during
            retention cleanup. Orders, payments and entitlement records are never deleted.
          </p>
        </div>
      </div>

      {status && (
        <p
          role={status.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm border ${
            status.kind === "success"
              ? "bg-[#E9F1E8] text-[#104D38] border-[#104D38]/10"
              : "bg-[#FDECEC] text-[#8A2B2B] border-[#8A2B2B]/10"
          }`}
        >
          {status.kind === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{status.message}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-full bg-[#104D38] px-6 py-3 text-sm font-semibold text-white hover:bg-[#175840] disabled:opacity-60"
      >
        {pending ? (
          <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : (
          <Save className="w-4 h-4" aria-hidden="true" />
        )}
        {pending ? "Saving…" : "Save engine settings"}
      </button>
    </form>
  );
}
