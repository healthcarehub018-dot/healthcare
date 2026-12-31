import React from "react";
import { CheckCircle2, Lock, ListChecks } from "lucide-react";
import type { PlanPreview } from "@/lib/ai/preview";

/**
 * Locked preview. Renders only the allow-listed projection built on the
 * server — no section body, bullets or recommendations are available here,
 * because they were never sent to the browser.
 */
export function PlanPreviewCard({
  preview,
  planTitle,
  deliverable,
  priceLabel,
  requiresPayment,
  cta,
  note,
}: {
  preview: PlanPreview;
  planTitle: string;
  deliverable: string;
  priceLabel: string;
  requiresPayment: boolean;
  cta?: React.ReactNode;
  note?: React.ReactNode;
}) {
  const isReferral = preview.kind === "SAFETY_REFERRAL";

  return (
    <article className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
      <div className="p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="space-y-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F8F9F6] border border-black/5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#5C635C]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              {isReferral ? "Outcome" : "Preview"}
            </span>
            {/* What unlocks is labelled honestly up front: real provider output
                vs the deterministic fallback — never claimed as AI otherwise. */}
            {!isReferral && (
              <span className="inline-flex items-center rounded-full bg-[#104D38]/5 border border-[#104D38]/15 px-3 py-1 text-[11px] font-bold tracking-wide text-[#104D38]">
                {preview.label}
              </span>
            )}
            <h2 className="text-xl sm:text-2xl font-bold text-[#242824] tracking-tight">
              {preview.title}
            </h2>
            <p className="text-sm text-[#5C635C] leading-relaxed">{preview.summary}</p>
          </div>
          <div className="text-[11px] text-[#6A716B] shrink-0">
            <p>Version {preview.version}</p>
            <p>{new Date(preview.createdAt).toLocaleDateString()}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F8F9F6] border border-black/5 p-5 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#104D38]">
            Prepared for
          </p>
          <p className="text-sm text-[#3F463F] leading-relaxed">
            <span className="font-semibold text-[#242824]">{planTitle}</span> — {deliverable}
          </p>
        </div>

        {preview.sectionHeadings.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[#242824] flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-[#104D38]" aria-hidden="true" />
              Main sections included
            </h3>
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {preview.sectionHeadings.map((heading, index) => (
                <li
                  key={heading + index}
                  className="flex items-start gap-2 rounded-2xl border border-black/5 px-3.5 py-2.5 text-sm text-[#3F463F]"
                >
                  <span className="text-[11px] font-bold text-[#104D38] mt-0.5 shrink-0">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{heading}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {preview.included.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[#242824]">What you unlock</h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {preview.included.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center gap-2 rounded-2xl bg-[#E9F1E8]/60 px-3.5 py-2.5 text-sm text-[#104D38]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="font-medium">
                    {item.count} {item.label.toLowerCase()}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-black/5 px-5 py-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#6A716B] font-bold">
              {requiresPayment ? "Full plan" : "Access"}
            </p>
            <p className="text-lg font-bold text-[#242824]">{priceLabel}</p>
          </div>
          {!requiresPayment && (
            <span className="text-[11px] font-semibold text-[#104D38] bg-[#E9F1E8] rounded-full px-3 py-1">
              Included — no payment needed
            </span>
          )}
        </div>

        {note && <div className="text-xs text-[#6A716B] leading-relaxed">{note}</div>}

        {cta}
      </div>
    </article>
  );
}
