import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Bot, KeyRound, ShieldAlert } from "lucide-react";
import { getCurrentContentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ensureAIConfigs, getAIConfigById } from "@/lib/ai/catalog";
import {
  getAIEngineSettings,
  readAIEnv,
  resolveAIMode,
} from "@/lib/ai/settings";
import { Badge } from "@/components/shop/ui";
import { AIConfigForm, type AIConfigFormValues } from "@/components/admin/ai/AIConfigForm";

export const dynamic = "force-dynamic";

function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export default async function AdminAIConfigPage({
  params,
}: {
  params: { configId: string };
}) {
  const admin = await getCurrentContentAdmin();
  if (!admin) redirect("/admin");

  await ensureAIConfigs();
  const config = await getAIConfigById(params.configId);
  if (!config) notFound();

  const [settings, generationCounts] = await Promise.all([
    getAIEngineSettings(),
    prisma.aIGeneration.groupBy({
      by: ["status"],
      where: { configId: config.id },
      _count: { _all: true },
    }),
  ]);
  const env = readAIEnv();
  const resolved = resolveAIMode(env, settings);

  const name = config.program
    ? config.program.title
    : config.service?.title ?? "Service";
  const kindLabel = config.program ? "Program" : "Service";
  const parentTitle = config.program
    ? null
    : config.service?.title ?? null;

  const values: AIConfigFormValues = {
    enabled: config.enabled,
    requiresProfessional: config.requiresProfessional,
    safetyMode: config.safetyMode === "STRICT" ? "STRICT" : "STANDARD",
    deliverable: config.deliverable,
    systemInstructions: config.systemInstructions,
    promptVersion: config.promptVersion,
    safetyRestrictions: config.safetyRestrictions,
    generalTemplateJson: prettyJson(config.generalTemplateJson),
    maxGenerationsPerDay: config.maxGenerationsPerDay,
    autoGrantItemTypes: config.autoGrantItemTypes,
    priceRs: Math.round(config.pricePaise / 100),
    priceNote: config.priceNote,
    questionnaireTitle: config.questionnaire?.title ?? `${name} Guidance Questionnaire`,
    questionnaireDescription:
      config.questionnaire?.description ??
      "A few questions so we can prepare useful, safe guidance for your service.",
    questionnaireQuestionsJson: prettyJson(config.questionnaire?.questionsJson ?? "[]"),
    consentText:
      config.questionnaire?.consentText ??
      "I consent to Suzzmed processing my answers to prepare this guidance.",
  };

  const counts = Object.fromEntries(
    generationCounts.map((row) => [row.status, row._count._all])
  ) as Record<string, number>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <Link
            href="/admin/ai"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6A716B] hover:text-[#104D38] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            AI Management
          </Link>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            {kindLabel.toUpperCase()} CONFIG
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            {name}
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            {parentTitle ? `${parentTitle} · ` : ""}
            {config.scopeKey}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {config.requiresProfessional ? (
              <Badge tone="red">Professional involvement required</Badge>
            ) : config.enabled ? (
              <Badge tone="green">Automated guidance enabled</Badge>
            ) : (
              <Badge tone="gray">Automated guidance disabled</Badge>
            )}
            <Badge tone={config.safetyMode === "STRICT" ? "sand" : "blue"}>
              Safety mode: {config.safetyMode}
            </Badge>
            <Badge tone="gray">
              Questionnaire v{config.questionnaire?.version ?? 0}
            </Badge>
          </div>
        </div>

        <div className="rounded-2xl border border-black/5 bg-white shadow-sm p-4 text-xs space-y-1.5 min-w-[240px]">
          <p className="flex items-center gap-1.5 font-semibold text-[#242824]">
            <Bot className="w-4 h-4 text-[#104D38]" aria-hidden="true" />
            Current engine mode
          </p>
          <p className="text-[#5C635C]">
            {resolved.mode === "live"
              ? `Live AI via OpenAI (${resolved.model})`
              : resolved.reason === "global_disabled"
                ? "General Guidance — live AI paused by kill switch"
                : "General Guidance — no API key configured"}
          </p>
          <p className="flex items-center gap-1.5 text-[11px] text-[#6A716B]">
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            API key {env.apiKey ? "configured on server" : "not configured"}
          </p>
          <p className="text-[11px] text-[#6A716B]">
            Generations: {counts.COMPLETED ?? 0} completed · {counts.RETRYABLE ?? 0} retryable ·{" "}
            {counts.SAFETY_REVIEW_REQUIRED ?? 0} safety review · {counts.REFERRED ?? 0} referred
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-[#FBF3DD]/60 border border-[#8A6D1A]/15 px-4 py-3 flex items-start gap-2.5 text-xs text-[#5C4A16] leading-relaxed">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Healthcare safety rules are enforced deterministically outside these prompts:
          diagnosis, treatment, medication/dosage, pregnancy, allergy, eating-disorder, emergency
          and disease-specific diet requests are referred to qualified professionals before any
          model call, and generated output is validated again before it is shown. The OpenAI API
          key is never stored in the database or displayed here.
        </span>
      </div>

      <AIConfigForm
        configId={config.id}
        values={values}
        questionnaireVersion={config.questionnaire?.version ?? 0}
      />
    </div>
  );
}
