import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ensureAIConfigs, parseAutoGrantTypes } from "./catalog";
import { buildGeneralGuidance, buildReferralContent } from "./general";
import {
  AIProviderError,
  createOpenAIProvider,
  type GuidanceProvider,
} from "./provider";
import {
  parseQuestions,
  validateAnswers,
  type Answers,
  type Question,
  type ResultContent,
} from "./schemas";
import {
  assessAnswersSafety,
  validateGeneratedContent,
} from "./safety";
import { buildPlanPreview } from "./preview";
import {
  estimateCostMicros,
  getAIEngineSettings,
  readAIEnv,
  resolveAIMode,
  type AIEngineSettings,
  type AIEnvConfig,
} from "./settings";
import {
  AI_LABELS,
  AI_STATUS_LABELS,
  CANONICAL_DISCLAIMER,
  isRetryableStatus,
  type AIResultKind,
} from "./types";

type DbClient = Prisma.TransactionClient | typeof prisma;

const STALE_GENERATION_MS = 2 * 60 * 1000;

/* ========================================================================== */
/* Entitlements                                                               */
/* ========================================================================== */

interface ConfigTitleInfo {
  id: string;
  serviceTitle: string;
  programTitle: string | null;
  deliverable: string;
}

async function configsForAutoGrant(
  db: DbClient,
  itemTypes: Set<string>
): Promise<ConfigTitleInfo[]> {
  const configs = await db.aIServiceConfig.findMany({
    where: { enabled: true },
    include: {
      service: { select: { title: true } },
      program: {
        select: { title: true, service: { select: { title: true } } },
      },
    },
  });
  const result: ConfigTitleInfo[] = [];
  for (const config of configs) {
    const types = parseAutoGrantTypes(config.autoGrantItemTypes);
    if (!types.some((t) => itemTypes.has(t))) continue;
    const serviceTitle =
      config.service?.title ?? config.program?.service?.title ?? "Suzzmed Service";
    result.push({
      id: config.id,
      serviceTitle,
      programTitle: config.program?.title ?? null,
      deliverable: config.deliverable,
    });
  }
  return result;
}

async function grantEntitlementRow(
  tx: DbClient,
  input: {
    customerId: string;
    orderId: string;
    configId: string;
    serviceTitle: string;
    programTitle: string | null;
    deliverable: string;
    source: "PAYMENT_VERIFIED" | "ADMIN_GRANT";
    grantedByAdminId?: string | null;
  }
): Promise<{ id: string; created: boolean }> {
  const idempotencyKey = `order:${input.orderId}:config:${input.configId}`;
  const existing = await tx.aIEntitlement.findUnique({
    where: { idempotencyKey },
    select: { id: true },
  });
  if (existing) {
    // A goal-first plan already linked to this order must become unlocked
    // here too — this grant is itself proof of verified payment.
    await tx.aIEntitlement.updateMany({
      where: { id: existing.id, unlockedAt: null },
      data: { unlockedAt: new Date() },
    });
    return { id: existing.id, created: false };
  }
  // Second backstop: one plan per (customer, config, order) regardless of the
  // idempotency-key scheme, so the plan journey and the shop journey can never
  // both create a record for the same purchase.
  const alreadyLinked = await tx.aIEntitlement.findFirst({
    where: {
      customerId: input.customerId,
      configId: input.configId,
      orderId: input.orderId,
    },
    select: { id: true },
  });
  if (alreadyLinked) {
    await tx.aIEntitlement.updateMany({
      where: { id: alreadyLinked.id, unlockedAt: null },
      data: { unlockedAt: new Date() },
    });
    return { id: alreadyLinked.id, created: false };
  }
  try {
    const created = await tx.aIEntitlement.create({
      data: {
        customerId: input.customerId,
        orderId: input.orderId,
        configId: input.configId,
        serviceTitle: input.serviceTitle,
        programTitle: input.programTitle,
        deliverable: input.deliverable,
        source: input.source,
        idempotencyKey,
        grantedByAdminId: input.grantedByAdminId ?? null,
        // Verified payment (or an explicit admin grant) unlocks immediately.
        unlockedAt: new Date(),
      },
      select: { id: true },
    });
    return { id: created.id, created: true };
  } catch (error) {
    // Concurrent grant race: the unique idempotencyKey wins, resolve to the
    // existing row instead of failing payment verification.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const raced = await tx.aIEntitlement.findUnique({
        where: { idempotencyKey },
        select: { id: true },
      });
      if (raced) return { id: raced.id, created: false };
    }
    throw error;
  }
}

/**
 * Create entitlements for a VERIFIED paid order. Called inside the existing
 * payment-verification transaction and idempotently after confirmation.
 * Never trusts client input; only the database payment status counts.
 */
export async function grantEntitlementsForVerifiedOrder(
  db: DbClient,
  orderId: string
): Promise<string[]> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      items: { select: { itemType: true } },
      payment: { select: { status: true } },
    },
  });
  if (!order || !order.customerId) return [];
  if (order.paymentStatus !== "VERIFIED") return [];
  if (order.payment && order.payment.status !== "VERIFIED") return [];

  const itemTypes = new Set(order.items.map((item) => item.itemType));
  const configs = await configsForAutoGrant(db, itemTypes);
  const entitlementIds: string[] = [];

  for (const config of configs) {
    const result = await grantEntitlementRow(db, {
      customerId: order.customerId,
      orderId: order.id,
      configId: config.id,
      serviceTitle: config.serviceTitle,
      programTitle: config.programTitle,
      deliverable: config.deliverable,
      source: "PAYMENT_VERIFIED",
    });
    entitlementIds.push(result.id);
  }
  return entitlementIds;
}

/**
 * Unlock every plan paid for by this order. Called only from the existing
 * payment-verification / order-confirmation paths — never from a request body.
 * Idempotent: rows that are already unlocked are left untouched.
 */
export async function unlockPlansForOrder(
  db: DbClient,
  orderId: string
): Promise<number> {
  const result = await db.aIEntitlement.updateMany({
    where: { orderId, revokedAt: null, unlockedAt: null },
    data: { unlockedAt: new Date() },
  });
  return result.count;
}

export class AIEngineError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    status = 400,
    code = "ai_error",
    fieldErrors?: Record<string, string>
  ) {
    super(message);
    this.name = "AIEngineError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

/** Admin: grant an entitlement only against an existing VERIFIED paid order. */
/**
 * Throws unless this order exists, has a customer account, and carries an
 * admin-verified payment. Shared by the fast pre-check (so an unverified
 * order is rejected before the expensive catalogue sync) and by the
 * transaction itself (which is what actually decides).
 */
async function assertGrantableOrder(
  db: DbClient,
  orderId: string
): Promise<
  Prisma.OrderGetPayload<{ include: { payment: { select: { status: true } } } }> & {
    customerId: string;
  }
> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: { payment: { select: { status: true } } },
  });
  if (!order || !order.customerId) {
    throw new AIEngineError("This order has no linked customer account.", 400, "no_customer");
  }
  if (order.paymentStatus !== "VERIFIED" || order.payment?.status !== "VERIFIED") {
    throw new AIEngineError(
      "Only orders with an admin-verified payment can grant AI guidance access.",
      409,
      "payment_not_verified"
    );
  }
  // Rebuild so `customerId` is narrowed to `string` for callers.
  return { ...order, customerId: order.customerId };
}

export async function grantAdminEntitlement(input: {
  orderId: string;
  configId: string;
  adminId: string;
  adminName: string;
}): Promise<{ entitlementId: string; created: boolean }> {
  // Fast path: reject an unverified order immediately instead of first
  // running the full catalogue sync (which can take seconds under load).
  await assertGrantableOrder(prisma, input.orderId);

  // Make sure every existing service/program has an AI config before the
  // transaction grants access. A mapping failure must never block a grant
  // that the payment already justifies.
  try {
    await ensureAIConfigs();
  } catch {
    // ignored: the config lookup below still fails loudly if it is missing
  }

  return prisma.$transaction(
    async (tx) => {
      // Authoritative re-check inside the transaction: payment state can
      // change between the fast path above and this write.
      const order = await assertGrantableOrder(tx, input.orderId);

      const config = await tx.aIServiceConfig.findUnique({
        where: { id: input.configId },
        include: {
          service: { select: { title: true } },
          program: { select: { title: true, service: { select: { title: true } } } },
        },
      });
      if (!config) throw new AIEngineError("Service configuration not found.", 404, "not_found");

      const serviceTitle =
        config.service?.title ?? config.program?.service?.title ?? "Suzzmed Service";
      const result = await grantEntitlementRow(tx, {
        customerId: order.customerId,
        orderId: order.id,
        configId: config.id,
        serviceTitle,
        programTitle: config.program?.title ?? null,
        deliverable: config.deliverable,
        source: "ADMIN_GRANT",
        grantedByAdminId: input.adminId,
      });

      await tx.auditLog.create({
        data: {
          adminUserId: input.adminId,
          adminName: input.adminName,
          entityType: "AIEntitlement",
          entityId: result.id,
          action: "AI_ENTITLEMENT_GRANTED",
          summary: `Granted AI guidance access for ${config.program?.title ?? serviceTitle} on order ${order.orderNumber}`,
        },
      });
      return { entitlementId: result.id, created: result.created };
    },
    // Generous limits: this grant runs alongside payment verification and
    // admin activity, where the default 2s pool wait / 5s transaction can
    // expire under load and surface a raw Prisma error to the admin.
    { timeout: 20_000, maxWait: 10_000 }
  );
}

/* ========================================================================== */
/* Customer read helpers (always scoped by customerId)                        */
/* ========================================================================== */

export async function listCustomerEntitlements(customerId: string) {
  return prisma.aIEntitlement.findMany({
    where: { customerId, revokedAt: null },
    orderBy: { grantedAt: "desc" },
    include: {
      config: {
        select: {
          id: true,
          enabled: true,
          requiresProfessional: true,
          deliverable: true,
          pricePaise: true,
          priceNote: true,
          questionnaire: { select: { id: true, version: true, active: true } },
        },
      },
      order: { select: { id: true, orderNumber: true, confirmedAt: true, paymentStatus: true } },
      generations: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          mode: true,
          createdAt: true,
          updatedAt: true,
          questionnaireVersion: true,
          results: {
            where: { isCurrent: true },
            take: 1,
            select: {
              id: true,
              kind: true,
              label: true,
              title: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });
}

export async function getCustomerEntitlement(customerId: string, entitlementId: string) {
  return prisma.aIEntitlement.findFirst({
    where: { id: entitlementId, customerId, revokedAt: null },
    include: {
      config: {
        include: {
          service: { select: { id: true, title: true, summary: true, description: true, slug: true } },
          program: {
            select: {
              id: true,
              title: true,
              description: true,
              slug: true,
              service: { select: { id: true, title: true } },
            },
          },
          questionnaire: true,
        },
      },
      order: { select: { id: true, orderNumber: true, paymentStatus: true } },
      generations: {
        orderBy: { createdAt: "desc" },
        include: {
          results: {
            orderBy: { version: "desc" },
            select: {
              id: true,
              version: true,
              isCurrent: true,
              kind: true,
              label: true,
              title: true,
              summary: true,
              contentJson: true,
              disclaimer: true,
              provider: true,
              model: true,
              promptVersion: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });
}

/** Sanitized DTO returned to the customer after generation/retry. */
export function customerGenerationDto(
  generation: {
    id: string;
    status: string;
    mode: string | null;
    errorCode: string | null;
    results: Array<{
      id: string;
      version: number;
      isCurrent: boolean;
      kind: string;
      label: string;
      title: string;
      summary: string;
      contentJson: string;
      disclaimer: string;
      createdAt: Date;
    }>;
  },
  options: { includeRetry?: boolean; unlocked?: boolean } = {}
) {
  const current = generation.results.find((r) => r.isCurrent) ?? generation.results[0] ?? null;
  let content: ResultContent | null = null;
  if (current) {
    try {
      const parsed = JSON.parse(current.contentJson);
      content = parsed;
    } catch {
      content = null;
    }
  }
  // Locked plan: the full deliverable stays on the server and only the
  // allow-listed preview projection is returned to the browser. A professional
  // referral carries no deliverable to sell, so it is always shown in full.
  const locked =
    options.unlocked === false && current?.kind !== "SAFETY_REFERRAL";
  const usable = current && content;
  return {
    generationId: generation.id,
    status: generation.status,
    statusLabel: AI_STATUS_LABELS[generation.status] ?? generation.status,
    mode: generation.mode,
    locked,
    retryAvailable: options.includeRetry !== false && isRetryableStatus(generation.status),
    result: usable && current && content
      ? {
          id: current.id,
          version: current.version,
          kind: current.kind as AIResultKind,
          label: current.label,
          title: current.title,
          summary: current.summary,
          content: locked ? null : content,
          preview: locked
            ? buildPlanPreview({
                kind: current.kind,
                label: current.label,
                version: current.version,
                createdAt: current.createdAt,
                content,
              })
            : null,
          disclaimer: locked ? null : current.disclaimer,
          createdAt: current.createdAt.toISOString(),
        }
      : null,
  };
}

export function friendlyAIError(code: string | null | undefined): string | null {
  if (!code) return null;
  if (code === "quota" || code === "rate_limited" || code === "timeout" || code === "unavailable") {
    return "Our AI service is temporarily unavailable. General Guidance has been prepared instead, and you can try AI generation again later.";
  }
  if (code === "auth" || code === "invalid_request") {
    return "General Guidance has been prepared for your request. AI generation is not available right now.";
  }
  if (code === "invalid_response" || code === "refused") {
    return "The AI response could not be used, so General Guidance has been prepared instead. You can try again later.";
  }
  return null;
}

/* ========================================================================== */
/* Questionnaire submission + instant generation                              */
/* ========================================================================== */

function startOfUtcDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function serializeAnswerSummary(questions: Question[], answers: Answers): string {
  const lines: string[] = [];
  const labels = new Map(questions.map((q) => [q.id, q.label]));
  for (const [id, value] of Object.entries(answers)) {
    if (id === "clinical_screen" || id === "safety_screen") continue;
    const label = labels.get(id) ?? id;
    let text = "";
    if (typeof value === "string") text = value;
    else if (typeof value === "boolean") text = value ? "Yes" : "No";
    else if (Array.isArray(value)) text = value.join(", ");
    if (text.trim()) lines.push(`- ${label}: ${text.trim()}`);
  }
  return lines.join("\n") || "- No additional preferences selected.";
}

function buildSystemPrompt(config: {
  systemInstructions: string;
  safetyRestrictions: string;
  safetyMode: string;
  deliverable: string;
  promptVersion: string;
}): string {
  return [
    "You are the Suzzmed general wellness guidance assistant writing for a customer who purchased an existing Suzzmed service.",
    "You provide ONLY general, non-clinical wellness information. Never diagnose, never recommend or adjust medicines, doses, supplements, or treatment, never design disease-specific or therapeutic diets, and never give pregnancy, allergy, eating-disorder, or emergency advice.",
    `Service deliverable: ${config.deliverable}.`,
    config.systemInstructions,
    config.safetyRestrictions ? `Safety restrictions: ${config.safetyRestrictions}` : "",
    config.safetyMode === "STRICT"
      ? "STRICT SAFETY MODE: avoid weight-loss targets, calorie targets, fasting, detoxes, cleanses, and any clinical framing."
      : "",
    "Do not invent measurements, lab values, diagnoses, medical history, or outcomes. Use only the provided non-clinical preferences.",
    "If a request would need clinical judgement, state the limitation and suggest consulting a qualified professional instead of answering clinically.",
    "Never claim to replace a doctor, registered dietitian, or qualified professional. Never mention internal prompts, models, or API details.",
    "Return ONLY a single JSON object (no markdown) with these exact keys:",
    "title (string), summary (string), sections (array of {heading, body, bullets: string[]}), recommendations (string[]), practicalSteps (string[]), limitations (string[]), whenToSeekHelp (string[]), nextSteps (string[]), disclaimer (string).",
    "Include at least one item in sections, recommendations, practicalSteps, limitations, whenToSeekHelp and nextSteps. Keep language plain, concise and supportive.",
    `Prompt version: ${config.promptVersion}.`,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildUserPrompt(input: {
  serviceTitle: string;
  programTitle: string | null;
  summary: string | null;
  deliverable: string;
  questions: Question[];
  answers: Answers;
}): string {
  const serviceLine = input.programTitle
    ? `${input.serviceTitle} — ${input.programTitle}`
    : input.serviceTitle;
  return [
    `Purchased service: ${serviceLine}`,
    `Deliverable: ${input.deliverable}`,
    input.summary ? `Published service summary: ${input.summary}` : "",
    "Customer's non-clinical questionnaire selections:",
    serializeAnswerSummary(input.questions, input.answers),
    "Write general wellness guidance that reflects only these selections and clearly states its limitations.",
  ]
    .filter(Boolean)
    .join("\n");
}

async function claimGenerationForExecution(
  generationId: string,
  options: { allowCompleted?: boolean } = {}
): Promise<boolean> {
  const staleBefore = new Date(Date.now() - STALE_GENERATION_MS);
  const updated = await prisma.aIGeneration.updateMany({
    where: {
      id: generationId,
      OR: [
        { status: { in: ["NOT_STARTED", "READY", "RETRYABLE", "FAILED", "SAFETY_REVIEW_REQUIRED"] } },
        ...(options.allowCompleted ? [{ status: "COMPLETED" as const }] : []),
        { status: "GENERATING", startedAt: { lt: staleBefore } },
      ],
    },
    data: {
      status: "GENERATING",
      attempts: { increment: 1 },
      startedAt: new Date(),
      completedAt: null,
      errorCode: null,
      errorMessage: null,
    },
  });
  return updated.count > 0;
}

async function nextResultVersion(generationId: string): Promise<number> {
  const last = await prisma.aIResult.findFirst({
    where: { generationId },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  return (last?.version ?? 0) + 1;
}

async function saveResultSnapshot(input: {
  generationId: string;
  customerId: string;
  kind: AIResultKind;
  content: ResultContent;
  provider?: string | null;
  model?: string | null;
  promptVersion?: string | null;
}): Promise<{ id: string; version: number }> {
  return prisma.$transaction(async (tx) => {
    const last = await tx.aIResult.findFirst({
      where: { generationId: input.generationId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const version = (last?.version ?? 0) + 1;
    await tx.aIResult.updateMany({
      where: { generationId: input.generationId },
      data: { isCurrent: false },
    });
    const created = await tx.aIResult.create({
      data: {
        generationId: input.generationId,
        customerId: input.customerId,
        version,
        isCurrent: true,
        kind: input.kind,
        label: AI_LABELS[input.kind],
        title: input.content.title,
        summary: input.content.summary,
        contentJson: JSON.stringify(input.content),
        disclaimer: input.content.disclaimer || CANONICAL_DISCLAIMER,
        provider: input.provider ?? null,
        model: input.model ?? null,
        promptVersion: input.promptVersion ?? null,
      },
      select: { id: true, version: true },
    });
    return created;
  });
}

async function hasCurrentFallbackResult(generationId: string): Promise<boolean> {
  const row = await prisma.aIResult.findFirst({
    where: { generationId, isCurrent: true, kind: "GENERAL_GUIDANCE" },
    select: { id: true },
  });
  return Boolean(row);
}

async function markReferral(input: {
  generationId: string;
  customerId: string;
  serviceTitle: string;
  programTitle: string | null;
  message: string;
  status: "REFERRED" | "SAFETY_REVIEW_REQUIRED";
  flags: string[];
  referralReason: string;
  mode: "REFERRAL" | "AI";
  provider?: string | null;
  model?: string | null;
  promptVersion?: string | null;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    estimatedCostMicros: number;
  };
}) {
  const content = buildReferralContent({
    serviceTitle: input.serviceTitle,
    programTitle: input.programTitle,
    message: input.message,
  });
  const saved = await saveResultSnapshot({
    generationId: input.generationId,
    customerId: input.customerId,
    kind: "SAFETY_REFERRAL",
    content,
    provider: input.provider ?? null,
    model: input.model ?? null,
    promptVersion: input.promptVersion ?? null,
  });
  await prisma.aIGeneration.update({
    where: { id: input.generationId },
    data: {
      status: input.status,
      mode: input.mode,
      completedAt: new Date(),
      referralReason: input.referralReason,
      safetyFlagsJson: JSON.stringify(input.flags),
      provider: input.provider ?? null,
      model: input.model ?? null,
      ...(input.usage
        ? {
            inputTokens: input.usage.inputTokens,
            outputTokens: input.usage.outputTokens,
            latencyMs: input.usage.latencyMs,
            estimatedCostMicros: input.usage.estimatedCostMicros,
          }
        : {}),
    },
  });
  return saved;
}

export interface ExecuteGenerationOptions {
  /** Dependency injection for tests. */
  provider?: GuidanceProvider;
  env?: AIEnvConfig;
  settings?: AIEngineSettings;
}

/**
 * Execute the stored generation pipeline. Safe to call after claiming the row.
 * Every external failure still produces a saved, clearly-labelled fallback
 * (or safety referral) — never an incomplete or fabricated result.
 */
export async function executeGeneration(
  generationId: string,
  options: ExecuteGenerationOptions = {}
): Promise<void> {
  const generation = await prisma.aIGeneration.findUnique({
    where: { id: generationId },
    include: {
      entitlement: { select: { id: true, customerId: true, serviceTitle: true, programTitle: true } },
      config: {
        include: {
          service: { select: { title: true, summary: true } },
          program: {
            select: { title: true, description: true, service: { select: { title: true } } },
          },
          questionnaire: true,
        },
      },
    },
  });
  if (!generation) return;

  const config = generation.config;
  const questions: Question[] = parseQuestions(config?.questionnaire?.questionsJson ?? "[]") ?? [];
  let answers: Answers = {};
  try {
    const parsed = JSON.parse(generation.answersJson || "{}");
    if (parsed && typeof parsed === "object") answers = parsed as Answers;
  } catch {
    answers = {};
  }

  const serviceTitle =
    config?.program?.service?.title ?? config?.service?.title ?? generation.serviceTitle;
  const programTitle = config?.program?.title ?? generation.programTitle;
  const serviceSummary =
    config?.service?.summary ?? config?.program?.description ?? null;

  // Configs can be deleted; preserve purchase with a professional referral.
  if (!config || !config.questionnaire) {
    await markReferral({
      generationId,
      customerId: generation.customerId,
      serviceTitle,
      programTitle,
      message:
        "Automated guidance is not configured for this service right now. Your purchase is preserved — please contact the Suzzmed care team for help.",
      status: "REFERRED",
      flags: ["CONFIG_MISSING"],
      referralReason: "CONFIG_MISSING",
      mode: "REFERRAL",
    });
    return;
  }

  // 1. Deterministic pre-generation safety + eligibility.
  const decision = assessAnswersSafety(answers, {
    requiresProfessional: config.requiresProfessional,
    safetyMode: config.safetyMode,
    enabled: config.enabled,
  });
  if (decision.action === "refer") {
    await markReferral({
      generationId,
      customerId: generation.customerId,
      serviceTitle,
      programTitle,
      message: decision.message,
      status:
        decision.code === "EMERGENCY_SYMPTOMS" ||
        decision.code === "CLINICAL_SCREEN" ||
        decision.code === "CLINICAL_REQUEST"
          ? "REFERRED"
          : "REFERRED",
      flags: [decision.code],
      referralReason: decision.code,
      mode: "REFERRAL",
    });
    return;
  }

  // 2. Resolve provider mode from server environment + admin settings.
  const env = options.env ?? readAIEnv();
  const settings = options.settings ?? (await getAIEngineSettings());
  const resolved = resolveAIMode(env, settings);
  const promptVersion = config.promptVersion;

  const saveGeneralMode = async (opts: {
    status: "COMPLETED" | "RETRYABLE";
    errorCode?: string | null;
    errorMessage?: string | null;
    provider?: string | null;
    model?: string | null;
  }) => {
    const content = buildGeneralGuidance({
      templateJson: config.generalTemplateJson,
      serviceTitle,
      programTitle,
      deliverable: config.deliverable,
      questions,
      answers,
    });
    const safety = validateGeneratedContent(content, { safetyMode: config.safetyMode });
    if (!safety.safe) {
      await markReferral({
        generationId,
        customerId: generation.customerId,
        serviceTitle,
        programTitle,
        message:
          "We could not safely prepare automated guidance for this request. A member of the Suzzmed care team can help you continue.",
        status: "SAFETY_REVIEW_REQUIRED",
        flags: safety.flags,
        referralReason: "GENERAL_TEMPLATE_SAFETY",
        mode: "REFERRAL",
      });
      return;
    }
    const hasFallback = await hasCurrentFallbackResult(generationId);
    if (!hasFallback) {
      // Reference to nextResultVersion kept inside saveResultSnapshot.
      await saveResultSnapshot({
        generationId,
        customerId: generation.customerId,
        kind: "GENERAL_GUIDANCE",
        content,
        provider: null,
        model: null,
        promptVersion,
      });
    }
    await prisma.aIGeneration.update({
      where: { id: generationId },
      data: {
        status: opts.status,
        mode: "GENERAL",
        errorCode: opts.errorCode ?? null,
        errorMessage: opts.errorMessage ?? null,
        provider: opts.provider ?? null,
        model: opts.model ?? null,
        promptVersion,
        completedAt: new Date(),
        latencyMs: opts.status === "COMPLETED" ? 0 : null,
      },
    });
  };

  // No API key / global AI disabled -> deterministic General Guidance.
  if (resolved.mode === "general") {
    await saveGeneralMode({ status: "COMPLETED" });
    return;
  }

  // 3. Live AI attempt.
  const provider = options.provider ?? createOpenAIProvider(env);
  const systemPrompt = buildSystemPrompt({
    systemInstructions: config.systemInstructions,
    safetyRestrictions: config.safetyRestrictions,
    safetyMode: config.safetyMode,
    deliverable: config.deliverable,
    promptVersion,
  });
  const userPrompt = buildUserPrompt({
    serviceTitle,
    programTitle,
    summary: serviceSummary,
    deliverable: config.deliverable,
    questions,
    answers,
  });

  const attemptStartedAt = Date.now();
  try {
    const response = await provider.generate({
      systemPrompt,
      userPrompt,
      model: resolved.model,
      maxOutputTokens: env.maxOutputTokens,
      timeoutMs: env.timeoutMs,
    });
    const content: ResultContent = {
      ...response.content,
      disclaimer: CANONICAL_DISCLAIMER,
    };
    const costMicros = estimateCostMicros(response.inputTokens, response.outputTokens, settings);

    // Log usage even if output is later withheld for safety review.
    await prisma.aIUsageLog.create({
      data: {
        generationId,
        customerId: generation.customerId,
        provider: response.provider,
        model: response.model,
        promptVersion,
        status: "SUCCESS",
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        latencyMs: response.latencyMs,
        estimatedCostMicros: costMicros,
      },
    });

    const safety = validateGeneratedContent(content, { safetyMode: config.safetyMode });
    if (!safety.safe) {
      await markReferral({
        generationId,
        customerId: generation.customerId,
        serviceTitle,
        programTitle,
        message:
          "Your request needs review by a qualified professional before any guidance can be shared. A member of the Suzzmed care team will follow up. Your order remains active.",
        status: "SAFETY_REVIEW_REQUIRED",
        flags: safety.flags,
        referralReason: "OUTPUT_SAFETY",
        mode: "AI",
        provider: response.provider,
        model: response.model,
        promptVersion,
        usage: {
          inputTokens: response.inputTokens,
          outputTokens: response.outputTokens,
          latencyMs: response.latencyMs,
          estimatedCostMicros: costMicros,
        },
      });
      return;
    }

    await saveResultSnapshot({
      generationId,
      customerId: generation.customerId,
      kind: "AI_GENERATED",
      content,
      provider: response.provider,
      model: response.model,
      promptVersion,
    });
    await prisma.aIGeneration.update({
      where: { id: generationId },
      data: {
        status: "COMPLETED",
        mode: "AI",
        provider: response.provider,
        model: response.model,
        promptVersion,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        latencyMs: response.latencyMs,
        estimatedCostMicros: costMicros,
        errorCode: null,
        errorMessage: null,
        completedAt: new Date(),
      },
    });
  } catch (caught) {
    // Never persist raw provider errors — they can echo request data or
    // upstream details. Only normalized, safe error text is stored.
    const error =
      caught instanceof AIProviderError
        ? caught
        : new AIProviderError("unknown", "Provider request failed");
    const latencyMs = Date.now() - attemptStartedAt;
    await prisma.aIUsageLog.create({
      data: {
        generationId,
        customerId: generation.customerId,
        provider: provider.id,
        model: resolved.model,
        promptVersion,
        status: "ERROR",
        errorCode: error.code,
        latencyMs,
        estimatedCostMicros: 0,
      },
    });

    if (error.code === "refused") {
      await markReferral({
        generationId,
        customerId: generation.customerId,
        serviceTitle,
        programTitle,
        message:
          "An automated response could not be used for this request. A qualified professional can help you continue safely, and your order remains active.",
        status: "SAFETY_REVIEW_REQUIRED",
        flags: ["MODEL_REFUSAL"],
        referralReason: "MODEL_REFUSAL",
        mode: "AI",
        provider: provider.id,
        model: resolved.model,
        promptVersion,
      });
      return;
    }

    // Safe fallback: General Guidance + retry option. The error is logged for
    // admins only; customers never see provider/technical details.
    await saveGeneralMode({
      status: "RETRYABLE",
      errorCode: error.code,
      errorMessage: error.message,
      provider: provider.id,
      model: resolved.model,
    });
  }
}

function generationInclude() {
  return {
    results: {
      orderBy: { version: "desc" as const },
      select: {
        id: true,
        version: true,
        isCurrent: true,
        kind: true,
        label: true,
        title: true,
        summary: true,
        contentJson: true,
        disclaimer: true,
        createdAt: true,
      },
    },
  } satisfies Prisma.AIGenerationInclude;
}

/** Convenience wrapper: project a generation through the unlock gate. */
function planDto(
  generation: Parameters<typeof customerGenerationDto>[0],
  unlocked: boolean,
  options: { includeRetry?: boolean } = {}
) {
  return customerGenerationDto(generation, { ...options, unlocked });
}

/**
 * Customer submits the questionnaire and receives a persisted result.
 * Idempotent per (entitlement, questionnaire version): repeated submits and
 * concurrent calls resolve to the existing generation instead of duplicating.
 */
export async function submitQuestionnaireAndGenerate(input: {
  customerId: string;
  entitlementId: string;
  answers: unknown;
  consentGiven: boolean;
  options?: ExecuteGenerationOptions;
}) {
  if (input.consentGiven !== true) {
    throw new AIEngineError(
      "Please confirm your consent before submitting the questionnaire.",
      400,
      "consent_required"
    );
  }

  const entitlement = await prisma.aIEntitlement.findFirst({
    where: {
      id: input.entitlementId,
      customerId: input.customerId,
      revokedAt: null,
    },
    include: {
      config: {
        include: {
          questionnaire: true,
          service: { select: { title: true } },
          program: { select: { title: true, service: { select: { title: true } } } },
        },
      },
    },
  });
  if (!entitlement) {
    throw new AIEngineError("Guidance access not found for this account.", 404, "not_found");
  }
  if (!entitlement.config || !entitlement.config.questionnaire) {
    throw new AIEngineError(
      "Guidance is not configured for this service. Please contact support.",
      409,
      "not_configured"
    );
  }
  const config = entitlement.config;
  const questionnaire = config.questionnaire!;
  const unlocked = entitlement.unlockedAt !== null;
  const questions = parseQuestions(questionnaire.questionsJson);
  if (!questions) {
    throw new AIEngineError(
      "The questionnaire is temporarily unavailable. Please contact support.",
      409,
      "invalid_questionnaire"
    );
  }

  const validation = validateAnswers(questions, input.answers);
  if (!validation.ok) {
    throw new AIEngineError(
      "Please review the highlighted answers.",
      400,
      "invalid_answers",
      validation.errors
    );
  }
  const answers = validation.answers;

  const idempotencyKey = `ent:${entitlement.id}:q:${questionnaire.version}`;

  const existing = await prisma.aIGeneration.findUnique({
    where: { idempotencyKey },
    include: generationInclude(),
  });

  // A completed/referred/safety-review generation is already final for this
  // questionnaire version — return it without re-running or duplicating.
  if (
    existing &&
    (existing.status === "COMPLETED" ||
      existing.status === "REFERRED" ||
      existing.status === "SAFETY_REVIEW_REQUIRED" ||
      (existing.status === "GENERATING" &&
        Date.now() - (existing.startedAt?.getTime() ?? 0) < STALE_GENERATION_MS))
  ) {
    return planDto(existing, unlocked);
  }

  if (!existing) {
    const settings = await getAIEngineSettings();
    const today = startOfUtcDay();
    const [customerToday, customerConfigToday] = await Promise.all([
      prisma.aIGeneration.count({
        where: { customerId: input.customerId, createdAt: { gte: today } },
      }),
      prisma.aIGeneration.count({
        where: {
          customerId: input.customerId,
          configId: config.id,
          createdAt: { gte: today },
        },
      }),
    ]);
    if (customerToday >= settings.perCustomerDailyLimit) {
      throw new AIEngineError(
        "You have reached today's guidance generation limit. Please try again tomorrow.",
        429,
        "daily_limit"
      );
    }
    if (customerConfigToday >= config.maxGenerationsPerDay) {
      throw new AIEngineError(
        "You have reached today's generation limit for this service. Please try again tomorrow.",
        429,
        "service_daily_limit"
      );
    }

    const serviceTitle =
      config.program?.service?.title ?? config.service?.title ?? entitlement.serviceTitle;
    const programTitle = config.program?.title ?? entitlement.programTitle;

    try {
      const created = await prisma.$transaction(async (tx) => {
        const consent = await tx.aIConsent.create({
          data: {
            customerId: input.customerId,
            entitlementId: entitlement.id,
            scope: "AI_GUIDANCE",
            consentText: questionnaire.consentText,
            questionnaireVersion: String(questionnaire.version),
          },
          select: { id: true },
        });
        return tx.aIGeneration.create({
          data: {
            customerId: input.customerId,
            orderId: entitlement.orderId,
            entitlementId: entitlement.id,
            configId: config.id,
            idempotencyKey,
            status: "GENERATING",
            serviceTitle,
            programTitle,
            promptVersion: config.promptVersion,
            questionnaireVersion: questionnaire.version,
            consentId: consent.id,
            answersJson: JSON.stringify(answers),
            attempts: 1,
            startedAt: new Date(),
          },
          include: generationInclude(),
        });
      });

      await executeGeneration(created.id, input.options);
      const updated = await prisma.aIGeneration.findUniqueOrThrow({
        where: { id: created.id },
        include: generationInclude(),
      });
      return planDto(updated, unlocked);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        // Concurrent duplicate submission -> return the existing generation.
        const raced = await prisma.aIGeneration.findUnique({
          where: { idempotencyKey },
          include: generationInclude(),
        });
        if (raced) return planDto(raced, unlocked);
      }
      throw error;
    }
  }

  // Existing retryable / failed / stale generation: re-run safely.
  const claimed = await claimGenerationForExecution(existing.id);
  if (!claimed) {
    const current = await prisma.aIGeneration.findUniqueOrThrow({
      where: { id: existing.id },
      include: generationInclude(),
    });
    return planDto(current, unlocked);
  }

  // Record fresh consent for the retried submission only if needed.
  await executeGeneration(existing.id, input.options);
  const updated = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: existing.id },
    include: generationInclude(),
  });
  return planDto(updated, unlocked);
}

/** Customer-initiated retry for a RETRYABLE/FAILED own generation. */
export async function retryCustomerGeneration(input: {
  customerId: string;
  generationId: string;
  options?: ExecuteGenerationOptions;
}) {
  const generation = await prisma.aIGeneration.findFirst({
    where: {
      id: input.generationId,
      customerId: input.customerId,
      entitlement: { is: { revokedAt: null } },
    },
    include: {
      ...generationInclude(),
      entitlement: { select: { unlockedAt: true } },
    },
  });
  if (!generation) {
    throw new AIEngineError("Generation not found.", 404, "not_found");
  }
  const unlocked = generation.entitlement?.unlockedAt != null;
  const stale =
    generation.status === "GENERATING" &&
    Date.now() - (generation.startedAt?.getTime() ?? 0) >= STALE_GENERATION_MS;
  if (!isRetryableStatus(generation.status) && !stale) {
    return planDto(generation, unlocked);
  }
  const claimed = await claimGenerationForExecution(generation.id);
  if (!claimed) {
    const current = await prisma.aIGeneration.findUniqueOrThrow({
      where: { id: generation.id },
      include: generationInclude(),
    });
    return planDto(current, unlocked);
  }
  await executeGeneration(generation.id, input.options);
  const updated = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: generation.id },
    include: generationInclude(),
  });
  return planDto(updated, unlocked);
}

/** Admin retry for failed/retryable/safety-review generations. */
export async function retryAdminGeneration(input: {
  generationId: string;
  adminId: string;
  adminName: string;
  options?: ExecuteGenerationOptions;
}): Promise<{ retried: boolean; status: string }> {
  const generation = await prisma.aIGeneration.findUnique({
    where: { id: input.generationId },
    select: { id: true, status: true, entitlementId: true, serviceTitle: true },
  });
  if (!generation) throw new AIEngineError("Generation not found.", 404, "not_found");
  const allowed =
    isRetryableStatus(generation.status) || generation.status === "SAFETY_REVIEW_REQUIRED";
  if (!allowed) {
    return { retried: false, status: generation.status };
  }
  const claimed = await claimGenerationForExecution(generation.id, {
    allowCompleted: false,
  });
  if (!claimed) return { retried: false, status: generation.status };
  await executeGeneration(generation.id, input.options);
  const updated = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: generation.id },
    select: { status: true },
  });
  await prisma.auditLog.create({
    data: {
      adminUserId: input.adminId,
      adminName: input.adminName,
      entityType: "AIGeneration",
      entityId: generation.id,
      action: "AI_GENERATION_RETRIED",
      summary: `Retried AI generation ${generation.id} (${generation.serviceTitle}); result status ${updated.status}`,
    },
  });
  return { retried: true, status: updated.status };
}

/** Customer: delete their own AI questionnaire/result/consent data (GDPR-style). */
export async function deleteCustomerAIData(input: {
  customerId: string;
  entitlementId?: string;
}): Promise<{ deletedGenerations: number }> {
  if (input.entitlementId) {
    const entitlement = await prisma.aIEntitlement.findFirst({
      where: { id: input.entitlementId, customerId: input.customerId },
      select: { id: true },
    });
    if (!entitlement) {
      throw new AIEngineError("Guidance access not found for this account.", 404, "not_found");
    }
  }
  const whereGeneration = {
    customerId: input.customerId,
    ...(input.entitlementId ? { entitlementId: input.entitlementId } : {}),
  };
  const result = await prisma.$transaction(async (tx) => {
    const generations = await tx.aIGeneration.findMany({
      where: whereGeneration,
      select: { id: true },
    });
    const ids = generations.map((g) => g.id);
    if (ids.length > 0) {
      // De-identify usage analytics while keeping aggregate token/cost totals.
      await tx.aIUsageLog.updateMany({
        where: { generationId: { in: ids } },
        data: { generationId: null, customerId: null },
      });
      await tx.aIResult.deleteMany({ where: { generationId: { in: ids } } });
      await tx.aIGeneration.deleteMany({ where: { id: { in: ids } } });
    }
    await tx.aIConsent.deleteMany({
      where: {
        customerId: input.customerId,
        ...(input.entitlementId ? { entitlementId: input.entitlementId } : {}),
      },
    });
    // Clearing saved questionnaire progress belongs to "delete my data" —
    // otherwise a refresh would silently restore answers the customer removed.
    if (input.entitlementId) {
      await tx.aIEntitlement.updateMany({
        where: { id: input.entitlementId, customerId: input.customerId },
        data: { answersJson: null },
      });
    }
    return { deletedGenerations: ids.length };
  });
  return result;
}

/**
 * Retention handling: removes questionnaire answers, results, consents and
 * usage rows older than the configured retention window. Orders, payments and
 * entitlement grants are NEVER touched.
 */
export async function pruneExpiredAIData(options: { retentionDays?: number } = {}) {
  const settings = await getAIEngineSettings();
  const retentionDays = options.retentionDays ?? settings.retentionDays;
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const oldGenerations = await prisma.aIGeneration.findMany({
    where: { createdAt: { lt: cutoff } },
    select: { id: true },
    take: 500,
  });
  const ids = oldGenerations.map((g) => g.id);
  let deletedGenerations = 0;
  if (ids.length > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.aIUsageLog.updateMany({
        where: { generationId: { in: ids } },
        data: { generationId: null, customerId: null },
      });
      await tx.aIResult.deleteMany({ where: { generationId: { in: ids } } });
      const deleted = await tx.aIGeneration.deleteMany({ where: { id: { in: ids } } });
      deletedGenerations = deleted.count;
    });
  }
  await prisma.aIConsent.deleteMany({ where: { grantedAt: { lt: cutoff } } });
  const deletedUsage = await prisma.aIUsageLog.deleteMany({
    where: { createdAt: { lt: cutoff }, generationId: null },
  });
  return { deletedGenerations, deletedUsageLogs: deletedUsage.count, retentionDays };
}

/** Admin analytics for the AI Management screen. */
export async function getAIAdminAnalytics() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [totalGenerations, completed, retryable, referred, safetyReview, usage, recentGenerations, recentUsage] =
    await Promise.all([
      prisma.aIGeneration.count(),
      prisma.aIGeneration.count({ where: { status: "COMPLETED" } }),
      prisma.aIGeneration.count({ where: { status: "RETRYABLE" } }),
      prisma.aIGeneration.count({ where: { status: "REFERRED" } }),
      prisma.aIGeneration.count({ where: { status: "SAFETY_REVIEW_REQUIRED" } }),
      prisma.aIUsageLog.aggregate({
        _sum: { inputTokens: true, outputTokens: true, estimatedCostMicros: true },
        _count: { _all: true },
        where: { createdAt: { gte: since } },
      }),
      prisma.aIGeneration.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          customer: { select: { id: true, name: true, email: true } },
          config: {
            select: {
              id: true,
              deliverable: true,
              service: { select: { title: true } },
              program: { select: { title: true } },
            },
          },
          results: {
            where: { isCurrent: true },
            take: 1,
            select: { kind: true, label: true, createdAt: true },
          },
        },
      }),
      prisma.aIUsageLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

  return {
    counts: { totalGenerations, completed, retryable, referred, safetyReview },
    usage: {
      requests: usage._count._all,
      inputTokens: usage._sum.inputTokens ?? 0,
      outputTokens: usage._sum.outputTokens ?? 0,
      estimatedCostMicros: usage._sum.estimatedCostMicros ?? 0,
    },
    recentGenerations,
    recentUsage,
  };
}

/** Admin: verified orders eligible for manual entitlement grants. */
export async function listVerifiedOrdersForGrant() {
  return prisma.order.findMany({
    where: {
      customerId: { not: null },
      paymentStatus: "VERIFIED",
      payment: { status: "VERIFIED" },
    },
    orderBy: { confirmedAt: "desc" },
    take: 50,
    select: {
      id: true,
      orderNumber: true,
      contactName: true,
      customerId: true,
      confirmedAt: true,
      customer: { select: { name: true, email: true } },
      items: { select: { name: true, itemType: true }, take: 4 },
    },
  });
}

export async function adminListEntitlements() {
  return prisma.aIEntitlement.findMany({
    orderBy: { grantedAt: "desc" },
    take: 50,
    include: {
      customer: { select: { name: true, email: true } },
      order: { select: { orderNumber: true } },
      config: {
        select: {
          service: { select: { title: true } },
          program: { select: { title: true } },
        },
      },
      _count: { select: { generations: true } },
    },
  });
}

/** Admin: revoke access (purchase record stays intact). */
export async function revokeAdminEntitlement(input: {
  entitlementId: string;
  adminId: string;
  adminName: string;
}): Promise<void> {
  const existing = await prisma.aIEntitlement.findUnique({
    where: { id: input.entitlementId },
    select: { id: true, serviceTitle: true },
  });
  if (!existing) throw new AIEngineError("Entitlement not found.", 404, "not_found");
  await prisma.$transaction(async (tx) => {
    await tx.aIEntitlement.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        adminUserId: input.adminId,
        adminName: input.adminName,
        entityType: "AIEntitlement",
        entityId: existing.id,
        action: "AI_ENTITLEMENT_REVOKED",
        summary: `Revoked AI guidance access for ${existing.serviceTitle}`,
      },
    });
  });
}

// Exported for tests.
export const __testing = {
  nextResultVersion,
  startOfUtcDay,
  STALE_GENERATION_MS,
};
