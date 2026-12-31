import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AIEngineError } from "./engine";
import {
  parseQuestions,
  validateAnswers,
  type Answers,
  type Question,
} from "./schemas";
import { buildPlanPreview, type PlanPreview } from "./preview";
import { AI_LABELS, AI_STATUS_LABELS, type AIResultKind } from "./types";
import { generateOrderNumber } from "@/lib/shop/checkout";
import { getStoreSettings } from "@/lib/shop/settings";

/**
 * Goal-first plan journey.
 *
 *   Choose goal -> questionnaire -> generate -> locked preview -> pay -> unlock
 *
 * An `AIEntitlement` doubles as the customer's plan record. It is created at
 * goal selection (source PLAN_REQUEST) with `unlockedAt = null`, so the whole
 * plan — every answer and the complete result — stays server-side until a
 * verified payment (or an admin-configured price of 0) unlocks it.
 *
 * Nothing here trusts the browser: prices come from the admin configuration,
 * payment status comes from the Payment/Order rows written by the existing
 * verification flow, and preview output is built by the allow-list in
 * `preview.ts`.
 */

export type PlanStep =
  | "BLOCKED"
  | "QUESTIONNAIRE"
  | "GENERATING"
  | "PREVIEW"
  | "PAYMENT"
  | "VERIFICATION"
  | "REFERRED"
  | "UNLOCKED";

export interface GoalOption {
  scopeKey: string;
  slug: string;
  title: string;
  description: string;
  deliverable: string;
  questionnaireTitle: string;
  questionCount: number;
  pricePaise: number;
  priceLabel: string;
  priceNote: string;
  requiresPayment: boolean;
  limitations: string[];
}

const LIMITATIONS = [
  "General wellness guidance only — no diagnosis, prescriptions or clinical treatment.",
  "Built from the answers you provide, so accuracy depends on what you share.",
  "Not a substitute for a registered medical practitioner or qualified nutritionist.",
];

function formatPrice(pricePaise: number): string {
  return `₹${(pricePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

/* ========================================================================== */
/* Goal catalogue                                                             */
/* ========================================================================== */

function catalogueQuery() {
  return {
    where: {
      enabled: true,
      requiresProfessional: false,
      questionnaire: { active: true },
    },
    include: {
      service: { select: { id: true, slug: true, title: true, summary: true, status: true } },
      program: {
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          availability: true,
          active: true,
        },
      },
      questionnaire: { select: { title: true, description: true, questionsJson: true } },
    },
    orderBy: { updatedAt: "desc" as const },
  };
}

/**
 * Only goals the admin has enabled and that can be fulfilled without a
 * clinician are listed. Service/program availability is respected too, so a
 * draft or wait-listed offering never appears as something you can buy.
 */
export async function listGoalCatalogue(): Promise<GoalOption[]> {
  const configs = await prisma.aIServiceConfig.findMany(catalogueQuery());

  const options: GoalOption[] = [];
  for (const config of configs) {
    if (config.service && config.service.status !== "ACTIVE") continue;
    if (config.program && (!config.program.active || config.program.availability !== "AVAILABLE"))
      continue;
    const questions = parseQuestions(config.questionnaire?.questionsJson ?? "[]");
    if (!questions) continue;

    const title = config.program?.title ?? config.service?.title;
    if (!title) continue;
    const description = config.program?.description ?? config.service?.summary ?? "";

    options.push({
      scopeKey: config.scopeKey,
      slug: config.program?.slug ?? config.service?.slug ?? config.scopeKey,
      title,
      description,
      deliverable: config.deliverable,
      questionnaireTitle: config.questionnaire!.title,
      questionCount: questions.length,
      pricePaise: config.pricePaise,
      priceLabel: config.pricePaise > 0 ? formatPrice(config.pricePaise) : "Included",
      priceNote: config.priceNote,
      requiresPayment: config.pricePaise > 0,
      limitations: LIMITATIONS,
    });
  }
  return options;
}

/** Resolve a catalogue slug to an eligible, self-serve configuration. */
async function findConfigBySlug(slug: string) {
  return prisma.aIServiceConfig.findFirst({
    where: {
      enabled: true,
      requiresProfessional: false,
      OR: [
        { service: { slug, status: "ACTIVE" }, programId: null },
        { program: { slug, active: true, availability: "AVAILABLE" } },
      ],
      questionnaire: { active: true },
    },
    include: {
      service: { select: { id: true, slug: true, title: true, summary: true } },
      program: { select: { id: true, slug: true, title: true, description: true } },
      questionnaire: true,
    },
  });
}

/* ========================================================================== */
/* Plan lifecycle                                                             */
/* ========================================================================== */

const planInclude = {
  config: {
    include: {
      service: { select: { id: true, slug: true, title: true, summary: true, description: true } },
      program: {
        select: { id: true, slug: true, title: true, description: true, service: { select: { id: true, title: true } } },
      },
      questionnaire: true,
    },
  },
  order: { include: { payment: true, items: true } },
  generations: {
    orderBy: { createdAt: "desc" as const },
    take: 10,
    include: {
      results: { orderBy: { version: "desc" as const } },
    },
  },
} satisfies Prisma.AIEntitlementInclude;

export type PlanRecord = Prisma.AIEntitlementGetPayload<{ include: typeof planInclude }>;

export async function getOwnedPlan(customerId: string, planId: string): Promise<PlanRecord | null> {
  return prisma.aIEntitlement.findFirst({
    where: { id: planId, customerId, revokedAt: null },
    include: planInclude,
  });
}

/**
 * Create the plan record for a chosen goal, or resume the customer's existing
 * one. One active plan per (customer, goal): an already-unlocked plan is
 * returned as-is, which is what prevents paying twice for the same goal.
 */
export async function createOrResumePlan(
  customerId: string,
  slug: string
): Promise<{ planId: string; created: boolean }> {
  const config = await findConfigBySlug(slug);
  if (!config || !config.questionnaire) {
    throw new AIEngineError(
      "This goal is not available right now. Please choose another option.",
      404,
      "goal_unavailable"
    );
  }

  const existing = await prisma.aIEntitlement.findFirst({
    where: { customerId, configId: config.id, revokedAt: null },
    select: { id: true },
  });
  if (existing) return { planId: existing.id, created: false };

  const title = config.program?.title ?? config.service?.title ?? "Suzzmed plan";
  try {
    const created = await prisma.aIEntitlement.create({
      data: {
        customerId,
        configId: config.id,
        serviceTitle: config.service?.title ?? title,
        programTitle: config.program?.title ?? null,
        deliverable: config.deliverable,
        source: "PLAN_REQUEST",
        idempotencyKey: `plan:${customerId}:${config.id}`,
        // Stays null until payment is verified (or the goal is free).
        unlockedAt: null,
      },
      select: { id: true },
    });
    return { planId: created.id, created: true };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const raced = await prisma.aIEntitlement.findFirst({
        where: { customerId, configId: config.id, revokedAt: null },
        select: { id: true },
      });
      if (raced) return { planId: raced.id, created: false };
    }
    throw error;
  }
}

/**
 * Persist questionnaire progress (draft) before submission. Answers are
 * validated against the versioned questionnaire so a stale draft can never be
 * submitted later.
 */
export async function savePlanAnswers(input: {
  customerId: string;
  planId: string;
  answers: unknown;
}): Promise<{ ok: true; saved: Answers } | { ok: false; errors: Record<string, string> }> {
  const plan = await getOwnedPlan(input.customerId, input.planId);
  if (!plan) throw new AIEngineError("Plan not found.", 404, "not_found");
  const questions = parseQuestions(plan.config?.questionnaire?.questionsJson ?? "[]");
  if (!questions) throw new AIEngineError("Questionnaire unavailable.", 409, "invalid_questionnaire");

  const validation = validateAnswers(questions, input.answers);
  // Drafts tolerate partially completed forms: only shape/type errors abort.
  if (!validation.ok) {
    const shapeOnly = Object.keys(validation.errors).every((k) => k === "_form");
    if (shapeOnly) return { ok: false, errors: validation.errors };
  }

  const answers = validation.ok ? validation.answers : (input.answers as Answers);
  await prisma.aIEntitlement.update({
    where: { id: plan.id },
    data: { answersJson: JSON.stringify(answers) },
  });
  return { ok: true, saved: answers };
}

export function readDraftAnswers(plan: PlanRecord): Record<string, unknown> {
  if (!plan.answersJson) return {};
  try {
    const parsed = JSON.parse(plan.answersJson);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/* ========================================================================== */
/* State derivation                                                           */
/* ========================================================================== */

interface CurrentResult {
  id: string;
  version: number;
  kind: string;
  label: string;
  title: string;
  summary: string;
  contentJson: string;
  disclaimer: string;
  createdAt: Date;
}

function latestResult(plan: PlanRecord): { generation: PlanRecord["generations"][number]; result: CurrentResult | null } | null {
  const generation = plan.generations.find((g) => g.results.length > 0) ?? plan.generations[0] ?? null;
  if (!generation) return null;
  const result = (generation.results.find((r) => r.isCurrent) ??
    generation.results[0] ??
    null) as CurrentResult | null;
  return { generation, result };
}

export interface PlanState {
  step: PlanStep;
  stepLabel: string;
  unlocked: boolean;
  pricePaise: number;
  priceLabel: string;
  requiresPayment: boolean;
  gateMessage: string | null;
  generationStatus: string | null;
  generationStatusLabel: string | null;
  resultKind: AIResultKind | null;
  order: {
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    totalPaise: number;
    utr: string | null;
    rejectionReason: string | null;
  } | null;
  planId: string;
  configSlug: string | null;
}

const STEP_LABELS: Record<PlanStep, string> = {
  BLOCKED: "Not available",
  QUESTIONNAIRE: "Answer questions",
  GENERATING: "Preparing your plan",
  PREVIEW: "Preview your plan",
  PAYMENT: "Complete payment",
  VERIFICATION: "Verifying payment",
  REFERRED: "Professional review",
  UNLOCKED: "Your plan",
};

export function derivePlanState(plan: PlanRecord): PlanState {
  const unlocked = plan.unlockedAt != null;
  const pricePaise = plan.config?.pricePaise ?? 0;
  const slug = plan.config?.program?.slug ?? plan.config?.service?.slug ?? null;

  const order = plan.order
    ? {
        id: plan.order.id,
        orderNumber: plan.order.orderNumber,
        status: plan.order.status,
        paymentStatus: plan.order.paymentStatus,
        totalPaise: plan.order.totalPaise,
        utr: plan.order.payment?.utr ?? null,
        rejectionReason: plan.order.payment?.rejectionReason ?? null,
      }
    : null;

  const base = {
    unlocked,
    pricePaise,
    priceLabel: pricePaise > 0 ? formatPrice(pricePaise) : "Included",
    requiresPayment: pricePaise > 0,
    order,
    planId: plan.id,
    configSlug: slug,
  };

  let gateMessage: string | null = null;
  if (!plan.config || !plan.config.questionnaire) {
    gateMessage =
      "This plan is not configured right now. Nothing has been charged — please contact the Suzzmed care team.";
  } else if (plan.config.requiresProfessional) {
    gateMessage =
      "This service must be delivered by a qualified professional. No health questionnaire or automated plan applies here — please contact the Suzzmed care team to continue.";
  } else if (!plan.config.enabled) {
    gateMessage =
      "Automated planning is currently disabled for this goal. Nothing has been charged — please contact the Suzzmed care team.";
  }
  if (gateMessage) {
    return {
      ...base,
      step: "BLOCKED",
      stepLabel: STEP_LABELS.BLOCKED,
      gateMessage,
      generationStatus: null,
      generationStatusLabel: null,
      resultKind: null,
    };
  }

  const current = latestResult(plan);
  const generationStatus = current?.generation.status ?? null;

  if (!current || !current.result) {
    if (generationStatus === "GENERATING" || generationStatus === "NOT_STARTED" || generationStatus === "READY") {
      return {
        ...base,
        step: "GENERATING",
        stepLabel: STEP_LABELS.GENERATING,
        gateMessage: null,
        generationStatus,
        generationStatusLabel: AI_STATUS_LABELS[generationStatus] ?? generationStatus,
        resultKind: null,
      };
    }
    return {
      ...base,
      step: "QUESTIONNAIRE",
      stepLabel: STEP_LABELS.QUESTIONNAIRE,
      gateMessage: null,
      generationStatus,
      generationStatusLabel: generationStatus ? AI_STATUS_LABELS[generationStatus] ?? generationStatus : null,
      resultKind: null,
    };
  }

  const kind = current.result.kind as AIResultKind;
  const shared = {
    ...base,
    gateMessage: null,
    generationStatus,
    generationStatusLabel: AI_STATUS_LABELS[generationStatus ?? ""] ?? generationStatus,
    resultKind: kind,
  };

  if (kind === "SAFETY_REFERRAL") {
    return { ...shared, step: "REFERRED", stepLabel: STEP_LABELS.REFERRED };
  }
  if (unlocked) {
    return { ...shared, step: "UNLOCKED", stepLabel: STEP_LABELS.UNLOCKED };
  }
  if (!order) {
    return { ...shared, step: "PREVIEW", stepLabel: STEP_LABELS.PREVIEW };
  }
  if (order.paymentStatus === "VERIFIED") {
    // Payment verified but the unlock row has not been written yet (e.g. the
    // entitlement was granted after verification). Never ask for money twice.
    return { ...shared, step: "UNLOCKED", stepLabel: STEP_LABELS.UNLOCKED };
  }
  if (order.paymentStatus === "SUBMITTED") {
    return { ...shared, step: "VERIFICATION", stepLabel: STEP_LABELS.VERIFICATION };
  }
  if (order.status === "cancelled") {
    return { ...shared, step: "PREVIEW", stepLabel: STEP_LABELS.PREVIEW };
  }
  return { ...shared, step: "PAYMENT", stepLabel: STEP_LABELS.PAYMENT };
}

/* ========================================================================== */
/* Locked preview                                                             */
/* ========================================================================== */

export interface PlanPreviewResponse {
  preview: PlanPreview;
  planId: string;
  title: string;
  pricePaise: number;
  priceLabel: string;
  requiresPayment: boolean;
  deliverable: string;
  stepLabel: string;
}

/**
 * The ONLY server-side source of pre-payment output. Returns the allow-listed
 * projection; the full `contentJson` is never read into the response.
 */
export async function getPlanPreview(
  customerId: string,
  planId: string
): Promise<PlanPreviewResponse | null> {
  const plan = await getOwnedPlan(customerId, planId);
  if (!plan) return null;
  const state = derivePlanState(plan);
  const current = latestResult(plan);
  if (!current?.result) return null;

  const preview = buildPlanPreview({
    kind: current.result.kind,
    label: current.result.label,
    version: current.result.version,
    createdAt: current.result.createdAt,
    content: JSON.parse(current.result.contentJson),
  });

  const title = plan.config?.program?.title ?? plan.config?.service?.title ?? plan.serviceTitle;
  return {
    preview,
    planId: plan.id,
    title,
    pricePaise: state.pricePaise,
    priceLabel: state.priceLabel,
    requiresPayment: state.requiresPayment,
    deliverable: plan.deliverable,
    stepLabel: state.stepLabel,
  };
}

/* ========================================================================== */
/* Payment & unlock                                                           */
/* ========================================================================== */

export interface PlanOrderResult {
  planId: string;
  unlocked: boolean;
  orderId?: string;
  orderNumber?: string;
  totalPaise?: number;
}

/**
 * Turn a generated preview into an entitlement to the full plan.
 *   * price 0  -> unlock immediately (the admin configured it as included).
 *   * price >0 -> create ONE order linked to this plan; idempotent, so a
 *                 double tap or a resumed session reuses the same order.
 * The generated plan and the answers are never touched by this function.
 */
export async function createPlanOrder(input: {
  customerId: string;
  planId: string;
}): Promise<PlanOrderResult> {
  const plan = await getOwnedPlan(input.customerId, input.planId);
  if (!plan) throw new AIEngineError("Plan not found.", 404, "not_found");

  const state = derivePlanState(plan);
  if (state.step === "BLOCKED") {
    throw new AIEngineError(state.gateMessage ?? "This plan is not available.", 409, "blocked");
  }
  if (state.step === "REFERRED") {
    throw new AIEngineError(
      "This request needs a qualified professional, so no payment is required.",
      409,
      "referred"
    );
  }
  if (state.step === "QUESTIONNAIRE" || state.step === "GENERATING") {
    throw new AIEngineError("Please complete your answers first.", 409, "not_ready");
  }
  if (state.unlocked) {
    return { planId: plan.id, unlocked: true, ...(state.order ? { orderId: state.order.id, orderNumber: state.order.orderNumber, totalPaise: state.order.totalPaise } : {}) };
  }

  const pricePaise = state.pricePaise;

  // Included goal: no order, no payment, direct unlock.
  if (pricePaise <= 0) {
    await prisma.aIEntitlement.update({
      where: { id: plan.id },
      data: { unlockedAt: new Date() },
    });
    return { planId: plan.id, unlocked: true };
  }

  if (plan.orderId && plan.order) {
    return {
      planId: plan.id,
      unlocked: false,
      orderId: plan.order.id,
      orderNumber: plan.order.orderNumber,
      totalPaise: plan.order.totalPaise,
    };
  }

  const customer = await prisma.customer.findUnique({
    where: { id: input.customerId },
    select: {
      name: true,
      email: true,
      phone: true,
      addresses: { orderBy: { createdAt: "asc" }, take: 1 },
    },
  });
  if (!customer) throw new AIEngineError("Account not found.", 404, "not_found");

  const title = plan.config?.program?.title ?? plan.config?.service?.title ?? plan.serviceTitle;
  const address = customer.addresses[0] ?? null;

  try {
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber: await generateOrderNumber(),
          customerId: input.customerId,
          contactName: customer.name,
          contactEmail: customer.email,
          contactPhone: customer.phone ?? "",
          // Digital delivery: no shipping is involved, so no address is
          // invented. Saved customer details are used only when present.
          addressId: address?.id ?? null,
          addressLine1: address?.line1 ?? "Digital delivery - no shipping",
          addressLine2: address?.line2 ?? null,
          city: address?.city ?? "",
          state: address?.state ?? "",
          pincode: address?.pincode ?? "",
          landmark: address?.landmark ?? null,
          subtotalPaise: pricePaise,
          totalPaise: pricePaise,
          status: "payment_pending",
          paymentMethod: "UPI_ID",
          paymentStatus: "PENDING",
          idempotencyKey: `plan:${plan.id}`,
          items: {
            create: {
              itemType: "PLAN",
              itemId: plan.configId ?? plan.id,
              name: title,
              slug: plan.config?.program?.slug ?? plan.config?.service?.slug ?? null,
              unitPricePaise: pricePaise,
              quantity: 1,
              lineTotalPaise: pricePaise,
              rxRequired: false,
            },
          },
        },
        select: { id: true, orderNumber: true, totalPaise: true },
      });
      await tx.aIEntitlement.update({
        where: { id: plan.id },
        data: { orderId: created.id },
      });
      return created;
    });

    return {
      planId: plan.id,
      unlocked: false,
      orderId: order.id,
      orderNumber: order.orderNumber,
      totalPaise: order.totalPaise,
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.aIEntitlement.findUnique({
        where: { id: plan.id },
        select: {
          orderId: true,
          order: { select: { id: true, orderNumber: true, totalPaise: true } },
        },
      });
      if (existing?.order) {
        return {
          planId: plan.id,
          unlocked: false,
          orderId: existing.order.id,
          orderNumber: existing.order.orderNumber,
          totalPaise: existing.order.totalPaise,
        };
      }
    }
    throw error;
  }
}

/** Payment instructions for the plan checkout (admin-configured store settings). */
export async function getPlanPaymentInstructions(totalPaise: number) {
  const settings = await getStoreSettings();
  const upiId = settings.paymentUpiId || undefined;
  const bankDetails = settings.paymentBankName
    ? [
        settings.paymentBankName,
        settings.paymentAccount ? `A/C: ${settings.paymentAccount}` : null,
        settings.paymentIfsc ? `IFSC: ${settings.paymentIfsc}` : null,
      ]
        .filter(Boolean)
        .join("\n")
    : undefined;
  return {
    upiId,
    bankDetails,
    whatsappNumber: settings.whatsappNumber,
    supportPhone: settings.supportPhone,
    totalPaise,
  };
}

/** Human label for a result kind, used by the My Plans list. */
export function resultKindLabel(kind: string): string {
  if (kind === "AI_GENERATED") return AI_LABELS.AI_GENERATED;
  if (kind === "SAFETY_REFERRAL") return AI_LABELS.SAFETY_REFERRAL;
  return AI_LABELS.GENERAL_GUIDANCE;
}

export type { Answers, Question };
