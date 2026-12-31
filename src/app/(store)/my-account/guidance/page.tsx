import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ClipboardList, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { listCustomerEntitlements } from "@/lib/ai/engine";
import { AI_LABELS, AI_STATUS_LABELS } from "@/lib/ai/types";
import { Badge, EmptyState, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

function statusTone(status: string): "green" | "sand" | "gray" {
  if (status === "COMPLETED") return "green";
  if (status === "RETRYABLE" || status === "SAFETY_REVIEW_REQUIRED" || status === "REFERRED") return "sand";
  return "gray";
}

export default async function AccountGuidancePage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account");

  const entitlements = await listCustomerEntitlements(customer.id);

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow="Your personalised plans"
        title="My Plans"
        description="Every plan you have started or unlocked, with its payment status. Locked plans show a preview until the payment is verified."
      />

      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/plans"
          className="inline-flex items-center gap-2 rounded-full bg-[#104D38] px-5 py-3 text-sm font-semibold text-white hover:bg-[#175840]"
        >
          Choose a new goal
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <Link
          href="/my-account/orders"
          className="text-sm font-semibold text-[#104D38] hover:underline"
        >
          View orders
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-black/5 p-4 flex items-start gap-3">
          <span className="w-8 h-8 rounded-full bg-[#104D38] text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#242824]">{AI_LABELS.AI_GENERATED}</p>
            <p className="text-xs text-[#6A716B] leading-relaxed">
              Produced by AI and checked against Suzzmed safety rules.
            </p>
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-black/5 p-4 flex items-start gap-3">
          <span className="w-8 h-8 rounded-full bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
            <ClipboardList className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#242824]">{AI_LABELS.GENERAL_GUIDANCE}</p>
            <p className="text-xs text-[#6A716B] leading-relaxed">
              Deterministic guidance from service information — no AI required.
            </p>
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-black/5 p-4 flex items-start gap-3">
          <span className="w-8 h-8 rounded-full bg-[#FBF3DD] text-[#7A5E12] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#242824]">Safety first</p>
            <p className="text-xs text-[#6A716B] leading-relaxed">
              Clinical, medication, pregnancy, allergy and emergency topics are referred to qualified professionals.
            </p>
          </div>
        </div>
      </div>

      {entitlements.length === 0 ? (
        <EmptyState
          title="No plans yet"
          description="Choose a goal to answer a few questions and preview your personalised plan before paying. Purchases that need a qualified professional remain with the care team."
          action={
            <Link
              href="/plans"
              className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              Choose a goal
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {entitlements.map((entitlement) => {
            const latest = entitlement.generations[0] ?? null;
            const currentResult = latest?.results[0] ?? null;
            const gated =
              !entitlement.config ||
              entitlement.config.requiresProfessional ||
              !entitlement.config.enabled;
            const unlocked = entitlement.unlockedAt != null;
            const paymentStatus = entitlement.order?.paymentStatus ?? null;
            const pricePaise = entitlement.config?.pricePaise ?? 0;
            const hasResult = Boolean(currentResult);

            let accessBadge: { label: string; tone: "green" | "sand" | "gray" } | null = null;
            if (gated) accessBadge = { label: "Professional involvement", tone: "sand" };
            else if (unlocked) accessBadge = { label: "Unlocked", tone: "green" };
            else if (hasResult && paymentStatus === "SUBMITTED")
              accessBadge = { label: "Payment verification", tone: "sand" };
            else if (hasResult && pricePaise > 0)
              accessBadge = { label: "Payment required", tone: "sand" };
            else if (hasResult) accessBadge = { label: "Ready to unlock", tone: "green" };
            else accessBadge = { label: "Questionnaire", tone: "gray" };

            const cta = gated
              ? "View details"
              : unlocked
                ? "View plan"
                : hasResult
                  ? "Preview plan"
                  : "Start questionnaire";

            return (
              <Link
                key={entitlement.id}
                href={`/my-account/guidance/${entitlement.id}`}
                className="block bg-white rounded-3xl p-6 border border-black/5 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-semibold text-[#242824]">
                        {entitlement.programTitle
                          ? `${entitlement.serviceTitle} — ${entitlement.programTitle}`
                          : entitlement.serviceTitle}
                      </h2>
                      <Badge tone={accessBadge.tone}>{accessBadge.label}</Badge>
                      {!unlocked && !gated && pricePaise > 0 && (
                        <Badge tone="sand">₹{(pricePaise / 100).toLocaleString("en-IN")}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-[#6A716B]">{entitlement.deliverable}</p>
                    <p className="text-[11px] text-[#6A716B]">
                      {entitlement.order
                        ? `Order #${entitlement.order.orderNumber}${
                            paymentStatus ? ` · payment ${paymentStatus.toLowerCase()}` : ""
                          } · `
                        : ""}
                      Started {new Date(entitlement.grantedAt).toLocaleDateString()}
                    </p>
                    {latest && (
                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <Badge tone={statusTone(latest.status)}>
                          {AI_STATUS_LABELS[latest.status] ?? latest.status}
                        </Badge>
                        {currentResult && !unlocked && (
                          <span className="text-[11px] text-[#6A716B] inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Preview available
                          </span>
                        )}
                        {currentResult && unlocked && (
                          <span className="text-xs text-[#3F463F]">
                            {currentResult.label}: {currentResult.title}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#104D38] shrink-0">
                    {cta}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
