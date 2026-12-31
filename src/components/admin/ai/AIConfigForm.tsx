"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, LoaderCircle, Save } from "lucide-react";
import { saveAIConfigAction } from "@/actions/ai";
import type { AIActionResult } from "@/actions/ai";

export interface AIConfigFormValues {
  enabled: boolean;
  requiresProfessional: boolean;
  safetyMode: "STANDARD" | "STRICT";
  deliverable: string;
  systemInstructions: string;
  promptVersion: string;
  safetyRestrictions: string;
  generalTemplateJson: string;
  maxGenerationsPerDay: number;
  autoGrantItemTypes: string;
  priceRs: number;
  priceNote: string;
  questionnaireTitle: string;
  questionnaireDescription: string;
  questionnaireQuestionsJson: string;
  consentText: string;
}

export function AIConfigForm({
  configId,
  values,
  questionnaireVersion,
}: {
  configId: string;
  values: AIConfigFormValues;
  questionnaireVersion: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<AIActionResult | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setResult(null);
    startTransition(async () => {
      const response = await saveAIConfigAction(configId, formData);
      setResult(response);
      if (response.success) router.refresh();
    });
  };

  const labelClass = "block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5";
  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]";
  const hintClass = "mt-1 text-[11px] text-[#6A716B]";
  const codeClass =
    "w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38] bg-[#FBFCFA]";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Availability & scope */}
      <section className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-5">
        <h2 className="text-base font-bold text-[#242824] border-b border-black/5 pb-3">
          Availability &amp; Scope
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-[#F8F9F6] border border-black/5 p-4">
            <input
              type="checkbox"
              name="enabled"
              value="true"
              defaultChecked={values.enabled}
              className="mt-0.5 h-4 w-4 accent-[#104D38]"
            />
            <span>
              <span className="block text-sm font-semibold text-[#242824]">
                Automated guidance enabled
              </span>
              <span className="block text-[11px] leading-4 text-[#6A716B]">
                When disabled, customers see a safe referral message and keep their purchase.
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-[#FBF3DD]/50 border border-[#8A6D1A]/15 p-4">
            <input
              type="checkbox"
              name="requiresProfessional"
              value="true"
              defaultChecked={values.requiresProfessional}
              className="mt-0.5 h-4 w-4 accent-[#8A6D1A]"
            />
            <span>
              <span className="block text-sm font-semibold text-[#5C4A16]">
                Requires professional involvement
              </span>
              <span className="block text-[11px] leading-4 text-[#6A716B]">
                Clinical assessment, prescribing or other qualified-professional work. Cannot be
                enabled for automated guidance.
              </span>
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className={labelClass} htmlFor="deliverable">
              Deliverable
            </label>
            <input
              id="deliverable"
              name="deliverable"
              type="text"
              required
              defaultValue={values.deliverable}
              maxLength={200}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="safetyMode">
              Safety mode
            </label>
            <select
              id="safetyMode"
              name="safetyMode"
              defaultValue={values.safetyMode}
              className={inputClass}
            >
              <option value="STANDARD">STANDARD — general wellness</option>
              <option value="STRICT">STRICT — no weight-loss / fasting / detox topics</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="promptVersion">
              Prompt version
            </label>
            <input
              id="promptVersion"
              name="promptVersion"
              type="text"
              required
              defaultValue={values.promptVersion}
              maxLength={20}
              className={inputClass}
            />
            <p className={hintClass}>
              Stored with every result snapshot so older generations stay traceable.
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="maxGenerationsPerDay">
              Max new generations per day (this customer, this service)
            </label>
            <input
              id="maxGenerationsPerDay"
              name="maxGenerationsPerDay"
              type="number"
              min={1}
              max={20}
              required
              defaultValue={values.maxGenerationsPerDay}
              className={inputClass}
            />
            <p className={hintClass}>
              Retries reuse the existing generation and do not count toward this limit.
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="autoGrantItemTypes">
              Auto-grant item types
            </label>
            <input
              id="autoGrantItemTypes"
              name="autoGrantItemTypes"
              type="text"
              defaultValue={values.autoGrantItemTypes}
              placeholder="e.g. MEAL (leave blank for admin-grant only)"
              className={inputClass}
            />
            <p className={hintClass}>
              Only comma-separated <code className="font-mono">MEAL</code> and/or{" "}
              <code className="font-mono">PRODUCT</code>. Grants access automatically only after
              an admin verifies the order payment. Blank = manual admin grant only.
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="priceRs">
              Plan price (₹)
            </label>
            <input
              id="priceRs"
              name="priceRs"
              type="number"
              min={0}
              step={1}
              required
              defaultValue={values.priceRs}
              className={inputClass}
            />
            <p className={hintClass}>
              What the customer pays to unlock the full plan. <strong>0 = included</strong> — no
              separate order or payment is created. This is the only price used by the goal
              catalogue; it never changes consultation fees or program prices.
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="priceNote">
              Price note
            </label>
            <input
              id="priceNote"
              name="priceNote"
              type="text"
              maxLength={200}
              defaultValue={values.priceNote}
              placeholder="e.g. One-time payment"
              className={inputClass}
            />
            <p className={hintClass}>Optional line shown under the price on the goal card.</p>
          </div>
        </div>
        {values.requiresProfessional && (
          <p className="flex items-start gap-2 rounded-2xl bg-[#FBF3DD] border border-[#8A6D1A]/20 px-4 py-3 text-xs text-[#6B5414] leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              This config currently requires qualified professional involvement. Automated
              generation stays disabled and customers are referred safely. To enable automated
              guidance, uncheck professional involvement only if the deliverable is genuinely
              general wellness guidance.
            </span>
          </p>
        )}
      </section>

      {/* AI instructions */}
      <section className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-5">
        <div>
          <h2 className="text-base font-bold text-[#242824] border-b border-black/5 pb-3">
            AI Instructions &amp; Restrictions
          </h2>
          <p className="text-xs text-[#6A716B] mt-2">
            The deterministic safety layer always runs before and after the model. Instructions
            guide tone and structure; they never override healthcare safety rules.
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="systemInstructions">
            System instructions
          </label>
          <textarea
            id="systemInstructions"
            name="systemInstructions"
            required
            rows={7}
            defaultValue={values.systemInstructions}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="safetyRestrictions">
            Safety restrictions
          </label>
          <textarea
            id="safetyRestrictions"
            name="safetyRestrictions"
            rows={4}
            defaultValue={values.safetyRestrictions}
            className={inputClass}
          />
        </div>
      </section>

      {/* General template */}
      <section className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#242824] border-b border-black/5 pb-3">
            General Guidance Template
          </h2>
          <p className="text-xs text-[#6A716B] mt-2">
            Used when no API key is configured, when the AI kill switch is on, or when an AI
            attempt fails. Placeholders <code className="font-mono">{"{{service}}"}</code> and{" "}
            <code className="font-mono">{"{{deliverable}}"}</code> are filled from existing
            service/program data. The canonical disclaimer is added automatically. Never label
            this output as AI-generated.
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="generalTemplateJson">
            Template JSON
          </label>
          <textarea
            id="generalTemplateJson"
            name="generalTemplateJson"
            rows={18}
            spellCheck={false}
            defaultValue={values.generalTemplateJson}
            className={codeClass}
          />
          <p className={hintClass}>
            Validated as JSON with title, summary, sections (1–8), recommendations,
            practicalSteps, limitations, whenToSeekHelp and nextSteps. The deterministic safety
            validator also checks the filled result.
          </p>
        </div>
      </section>

      {/* Questionnaire */}
      <section className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-5">
        <div>
          <h2 className="text-base font-bold text-[#242824] border-b border-black/5 pb-3">
            Questionnaire &amp; Consent
          </h2>
          <p className="text-xs text-[#6A716B] mt-2">
            Current questionnaire version: <strong>v{questionnaireVersion}</strong>. Changing
            questions or consent text automatically bumps the version; bumping manually lets
            existing customers submit a fresh questionnaire.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className={labelClass} htmlFor="questionnaireTitle">
              Questionnaire title
            </label>
            <input
              id="questionnaireTitle"
              name="questionnaireTitle"
              type="text"
              required
              defaultValue={values.questionnaireTitle}
              maxLength={160}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="questionnaireDescription">
              Questionnaire description
            </label>
            <input
              id="questionnaireDescription"
              name="questionnaireDescription"
              type="text"
              defaultValue={values.questionnaireDescription}
              maxLength={400}
              className={inputClass}
            />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="consentText">
            Consent text
          </label>
          <textarea
            id="consentText"
            name="consentText"
            rows={3}
            required
            defaultValue={values.consentText}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="questionnaireQuestionsJson">
            Questions JSON
          </label>
          <textarea
            id="questionnaireQuestionsJson"
            name="questionnaireQuestionsJson"
            rows={18}
            spellCheck={false}
            defaultValue={values.questionnaireQuestionsJson}
            className={codeClass}
          />
          <p className={hintClass}>
            Array of 1–15 questions with id (lowercase snake_case), label, type
            (single_choice, multi_choice, short_text, long_text, boolean), required, options,
            helpText, placeholder and maxLength. Health-condition screening answer values are
            detected deterministically and referred to a professional.
          </p>
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-[#F8F9F6] border border-black/5 p-4">
          <input
            type="checkbox"
            name="bumpQuestionnaireVersion"
            value="true"
            className="mt-0.5 h-4 w-4 accent-[#104D38]"
          />
          <span>
            <span className="block text-sm font-semibold text-[#242824]">
              Bump questionnaire version even if questions are unchanged
            </span>
            <span className="block text-[11px] text-[#6A716B]">
              Allows new questionnaire submissions for customers who already completed the
              current version. Existing saved results remain unchanged as versioned snapshots.
            </span>
          </span>
        </label>
      </section>

      {result && (
        <p
          role={result.success ? "status" : "alert"}
          className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm border ${
            result.success
              ? "bg-[#E9F1E8] text-[#104D38] border-[#104D38]/10"
              : "bg-[#FDECEC] text-[#8A2B2B] border-[#8A2B2B]/10"
          }`}
        >
          {result.success ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{result.success ? result.message || "Configuration saved." : result.error}</span>
        </p>
      )}

      <div className="sticky bottom-4 flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur border border-black/5 shadow-lg px-5 py-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-full bg-[#104D38] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#175840] disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="w-4 h-4" aria-hidden="true" />
          )}
          {pending ? "Saving…" : "Save configuration"}
        </button>
        <span className="text-[11px] text-[#6A716B]">
          Every change is recorded in the audit log.
        </span>
      </div>
    </form>
  );
}
