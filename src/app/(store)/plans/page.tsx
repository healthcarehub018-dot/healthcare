import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ClipboardList, ShieldCheck, Sparkles } from "lucide-react";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { ensureAIConfigs } from "@/lib/ai/catalog";
import { listGoalCatalogue, type GoalOption } from "@/lib/ai/plans";
import { Badge, SectionHeading } from "@/components/shop/ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Choose your plan",
  description:
    "Pick the Suzzmed personalised plan you want, answer a few questions and preview your plan before you pay.",
};

function GoalCard({ goal, signedIn }: { goal: GoalOption; signedIn: boolean }) {
  const href = signedIn
    ? `/plans/${goal.slug}`
    : `/account?next=${encodeURIComponent(`/plans/${goal.slug}`)}`;

  return (
    <article className="flex flex-col bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
      <div className="p-6 sm:p-7 space-y-4 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold text-[#242824] tracking-tight">{goal.title}</h2>
          <span
            className={`shrink-0 inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
              goal.requiresPayment
                ? "bg-[#104D38] text-white"
                : "bg-[#E9F1E8] text-[#104D38]"
            }`}
          >
            {goal.priceLabel}
          </span>
        </div>

        {goal.description && (
          <p className="text-sm text-[#5C635C] leading-relaxed">{goal.description}</p>
        )}

        <div className="rounded-2xl bg-[#F8F9F6] border border-black/5 p-4 space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#104D38]">
            You receive
          </p>
          <p className="text-sm text-[#3F463F] leading-relaxed">{goal.deliverable}</p>
          <p className="text-[11px] text-[#6A716B]">
            {goal.questionCount} tailored question{goal.questionCount === 1 ? "" : "s"} ·{" "}
            {goal.questionnaireTitle}
          </p>
        </div>

        <ul className="space-y-1.5">
          {goal.limitations.map((line) => (
            <li key={line} className="flex items-start gap-2 text-[11px] text-[#6A716B] leading-relaxed">
              <span className="mt-1.5 h-1 w-1 rounded-full bg-[#A7ADA8] shrink-0" aria-hidden="true" />
              <span>{line}</span>
            </li>
          ))}
        </ul>

        {goal.priceNote && (
          <p className="text-[11px] text-[#6A716B]">{goal.priceNote}</p>
        )}
      </div>

      <div className="px-6 sm:px-7 pb-6 sm:pb-7">
        <Link
          href={href}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#104D38] px-6 py-3 text-sm font-semibold text-white hover:bg-[#175840] transition-colors"
        >
          {goal.requiresPayment ? "Start and preview" : "Start this plan"}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export default async function PlansPage({
  searchParams,
}: {
  searchParams?: { goal?: string };
}) {
  const customer = await getCurrentCustomer();

  // Seed missing configurations so the catalogue reflects the admin's actual
  // services/programs. Never creates a service, program or price. The seed is
  // only attempted when nothing is configured yet, so a normal page view does
  // no writes.
  let goals: GoalOption[] = [];
  try {
    goals = await listGoalCatalogue();
    if (goals.length === 0 && customer) {
      await ensureAIConfigs();
      goals = await listGoalCatalogue();
    }
  } catch {
    goals = [];
  }

  // Deep links from marketing CTAs (/plans?goal=slug) jump straight into the
  // chosen goal's journey. Unknown goals simply land on the catalogue.
  const requestedGoal = searchParams?.goal;
  if (requestedGoal && goals.some((g) => g.slug === requestedGoal)) {
    const next = `/plans/${requestedGoal}`;
    redirect(customer ? next : `/account?next=${encodeURIComponent(next)}`);
  }

  return (
    <div className="bg-[#F8F9F6] min-h-screen">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-10 sm:py-14 space-y-10">
        <SectionHeading
          eyebrow="Personalised plans"
          title="Choose what you want"
          description="Pick a goal, answer a short set of questions, and see your personalised plan before you pay. Only Suzzmed-configured services are listed."
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white border border-black/5 p-4 flex items-start gap-3">
            <span className="w-8 h-8 rounded-full bg-[#104D38] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#242824]">Preview first</p>
              <p className="text-xs text-[#6A716B] leading-relaxed">
                See the title, sections and scope of your plan before any payment.
              </p>
            </div>
          </div>
          <div className="rounded-2xl bg-white border border-black/5 p-4 flex items-start gap-3">
            <span className="w-8 h-8 rounded-full bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#242824]">Only what is needed</p>
              <p className="text-xs text-[#6A716B] leading-relaxed">
                Each goal asks its own questions, and your progress is saved as you go.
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
                Clinical, medication, pregnancy and emergency topics are referred to a
                qualified professional instead of a plan.
              </p>
            </div>
          </div>
        </div>

        {goals.length === 0 ? (
          <div className="bg-white rounded-3xl border border-black/5 p-8 text-center space-y-3">
            <h2 className="text-lg font-bold text-[#242824]">No goals available yet</h2>
            <p className="text-sm text-[#6A716B] max-w-md mx-auto leading-relaxed">
              Personalised plans are not enabled right now. Please check back soon or contact
              the Suzzmed care team.
            </p>
            <Link
              href="/contact"
              className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              Contact Suzzmed
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {goals.map((goal) => (
              <GoalCard key={goal.scopeKey} goal={goal} signedIn={Boolean(customer)} />
            ))}
          </div>
        )}

        <div className="rounded-2xl bg-white border border-black/5 px-5 py-4 flex items-start gap-2.5 text-xs text-[#5C635C] leading-relaxed">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#104D38]" aria-hidden="true" />
          <span>
            Plans are general wellness guidance, not medical advice, diagnosis or treatment,
            and they do not replace a registered medical practitioner or qualified nutritionist.
            Payments are verified before your plan unlocks automatically — no one needs to
            send it to you.
          </span>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <Badge tone="gray">{goals.length} goal{goals.length === 1 ? "" : "s"} available</Badge>
          <Link href="/how-it-works" className="text-sm font-semibold text-[#104D38] hover:underline">
            How it works
          </Link>
        </div>
      </div>
    </div>
  );
}
