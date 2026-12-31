import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { customerGenerationDto } from "@/lib/ai/engine";
import {
  derivePlanState,
  getOwnedPlan,
  getPlanPaymentInstructions,
  getPlanPreview,
} from "@/lib/ai/plans";
import { parseQuestions } from "@/lib/ai/schemas";
import { AI_STATUS_LABELS } from "@/lib/ai/types";
import { Badge, SectionHeading } from "@/components/shop/ui";
import {
  PlanJourney,
  type CustomerGenerationDto,
  type GuidanceHistoryItem,
} from "@/components/ai/PlanJourney";

export const dynamic = "force-dynamic";

/**
 * The single plan surface: questionnaire -> locked preview -> payment ->
 * unlocked plan. Everything except the allow-listed preview is rendered from
 * server-side records, so locking is enforced by what is sent, not by CSS.
 */
export default async function AccountGuidanceDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account");

  const entitlement = await getOwnedPlan(customer.id, params.id);
  if (!entitlement) notFound();

  const state = derivePlanState(entitlement);
  const config = entitlement.config;
  const questionnaire = config?.questionnaire ?? null;
  const questions = questionnaire ? parseQuestions(questionnaire.questionsJson) ?? [] : [];

  const history: GuidanceHistoryItem[] = entitlement.generations
    .flatMap((generation) =>
      generation.results.map((result) => ({
        id: result.id,
        generationId: generation.id,
        version: result.version,
        kind: result.kind,
        label: result.label,
        title: result.title,
        createdAt: result.createdAt.toISOString(),
        isCurrent: result.isCurrent,
      }))
    )
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  // Latest generation for the active questionnaire version, falling back to
  // the newest saved generation so results remain visible after a version bump.
  const currentQuestionnaireVersion = questionnaire?.version ?? null;
  const matchingGeneration =
    currentQuestionnaireVersion !== null
      ? entitlement.generations.find(
          (g) => g.questionnaireVersion === currentQuestionnaireVersion
        )
      : undefined;
  const relevantGeneration = matchingGeneration ?? entitlement.generations[0];
  const dto: CustomerGenerationDto | null = relevantGeneration
    ? (customerGenerationDto(relevantGeneration, {
        unlocked: entitlement.unlockedAt != null,
      }) as CustomerGenerationDto)
    : null;

  // Pre-payment output only: built by the allow-list in lib/ai/preview.ts.
  const preview =
    state.step === "PREVIEW" || state.step === "PAYMENT" || state.step === "VERIFICATION"
      ? await getPlanPreview(customer.id, entitlement.id)
      : null;

  const paymentInstructions =
    state.step === "PREVIEW" || state.step === "PAYMENT" || state.step === "VERIFICATION"
      ? await getPlanPaymentInstructions(state.order?.totalPaise ?? state.pricePaise)
      : null;

  const draftAnswers = (() => {
    if (!entitlement.answersJson) return {};
    try {
      const parsed = JSON.parse(entitlement.answersJson);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  })();

  const title = entitlement.programTitle
    ? `${entitlement.serviceTitle} — ${entitlement.programTitle}`
    : entitlement.serviceTitle;

  const draftCount = Object.values(draftAnswers).filter(
    (v) => v !== "" && v !== false && !(Array.isArray(v) && v.length === 0)
  ).length;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/my-account/guidance"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#104D38] hover:underline mb-4"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to my plans
        </Link>
        <SectionHeading
          eyebrow={state.step === "UNLOCKED" ? "Your unlocked plan" : "Your plan"}
          title={title}
          description={entitlement.deliverable}
        />
        <div className="flex items-center gap-2 flex-wrap mt-3 text-xs text-[#6A716B]">
          {entitlement.order && (
            <Link
              href={`/my-account/orders/${entitlement.order.id}`}
              className="underline hover:text-[#104D38]"
            >
              Order #{entitlement.order.orderNumber}
            </Link>
          )}
          <Badge tone={state.unlocked ? "green" : "gray"}>
            {state.unlocked ? "Unlocked" : "Locked"}
          </Badge>
          <Badge tone="gray">{state.stepLabel}</Badge>
          {state.requiresPayment && <Badge tone="sand">{state.priceLabel}</Badge>}
          {relevantGeneration && (
            <Badge tone="sand">
              {AI_STATUS_LABELS[relevantGeneration.status] ?? relevantGeneration.status}
            </Badge>
          )}
          {entitlement.source === "PLAN_REQUEST" && draftCount > 0 && !relevantGeneration && (
            <Badge tone="gray">Draft saved</Badge>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-[#F8F9F6] border border-black/5 px-4 py-3 flex items-start gap-2.5 text-xs text-[#5C635C] leading-relaxed">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#104D38]" aria-hidden="true" />
        <span>
          Plans are general wellness information only — not diagnosis, treatment, medication, or
          a personalized therapeutic diet. Your answers are used only to prepare this plan and
          can be deleted at any time. Nothing is unlocked until your payment is verified;
          verified payments unlock the plan automatically.
        </span>
      </div>

      <PlanJourney
        planId={entitlement.id}
        planTitle={title}
        deliverable={entitlement.deliverable}
        questionnaireTitle={questionnaire?.title ?? "Your questions"}
        questionnaireDescription={questionnaire?.description ?? ""}
        questions={questions}
        consentText={questionnaire?.consentText ?? ""}
        draftAnswers={draftAnswers}
        state={state}
        generation={dto}
        preview={preview?.preview ?? null}
        paymentInstructions={paymentInstructions}
        history={history}
      />
    </div>
  );
}
