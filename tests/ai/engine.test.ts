import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { prisma } from "../../src/lib/db";
import {
  AIEngineError,
  deleteCustomerAIData,
  getCustomerEntitlement,
  grantAdminEntitlement,
  grantEntitlementsForVerifiedOrder,
  listCustomerEntitlements,
  pruneExpiredAIData,
  retryAdminGeneration,
  retryCustomerGeneration,
  revokeAdminEntitlement,
  submitQuestionnaireAndGenerate,
} from "../../src/lib/ai/engine";
import {
  AIProviderError,
  type AIProviderErrorCode,
  type GuidanceProvider,
  type GuidanceProviderRequest,
  type GuidanceProviderResponse,
} from "../../src/lib/ai/provider";
import {
  DEFAULT_AI_ENGINE_SETTINGS,
  readAIEnv,
  type AIEngineSettings,
} from "../../src/lib/ai/settings";
import { defaultServiceConfig } from "../../src/lib/ai/templates";
import { parseQuestions, type Question, type ResultContent } from "../../src/lib/ai/schemas";
import { CANONICAL_DISCLAIMER } from "../../src/lib/ai/types";
import { verifyPayment } from "../../src/lib/shop/payments";
import { transitionOrder } from "../../src/lib/shop/orders";

/**
 * Database-backed integration tests for the AI care-delivery engine.
 *
 * Every row created here is prefixed with a unique run id and removed in the
 * `after` hook. No existing service, plan, order, payment or setting is
 * modified; global defaults are only ensured where the real payment flow does.
 */

const RUN_ID = `aitest${Date.now()}${randomBytes(4).toString("hex")}`;
const ADMIN_NAME = `ai-test-${RUN_ID}-admin`;
const ADMIN_ID = `ai-test-${RUN_ID}-admin-id`;

const customerIds: string[] = [];
const orderIds: string[] = [];
const configIds: string[] = [];
const entitlementIds: string[] = [];
const generationIds: string[] = [];
const usageIds: string[] = [];

let sequence = 0;

const baseNutritionDefaults = async () => {
  const service = await prisma.service.findUniqueOrThrow({
    where: { slug: "nutrition-lifestyle" },
  });
  return defaultServiceConfig(service);
};

const settings: AIEngineSettings = {
  ...DEFAULT_AI_ENGINE_SETTINGS,
  perCustomerDailyLimit: 50,
  inputCostPerMillionUsd: 0.15,
  outputCostPerMillionUsd: 0.6,
};

const generalEnv = readAIEnv({});
const liveEnv = readAIEnv({ OPENAI_API_KEY: "sk-test-not-real", OPENAI_MODEL: "mock-model" });

const SAFE_AI_CONTENT: ResultContent = {
  title: "General Wellness Guidance",
  summary: "General wellness suggestions based on the selected non-clinical preferences.",
  sections: [
    {
      heading: "Everyday foundations",
      body: "Focus on balanced meals, regular hydration, and consistent daily routines.",
      bullets: ["Plan a simple meal ahead of busy days."],
    },
  ],
  recommendations: ["Keep water visible during the day."],
  practicalSteps: ["Take a short walk after one meal."],
  limitations: ["This is general wellness information, not medical advice."],
  whenToSeekHelp: ["Consult a qualified professional for personal medical concerns."],
  nextSteps: ["Continue with the guidance included in the purchased service."],
  disclaimer: CANONICAL_DISCLAIMER,
};

async function makeCustomer(label: string) {
  sequence += 1;
  const customer = await prisma.customer.create({
    data: {
      name: `AI Test ${label}`,
      email: `ai-test-${RUN_ID}-${sequence}@example.invalid`,
      emailVerified: new Date(),
      active: true,
    },
    select: { id: true, name: true, email: true },
  });
  customerIds.push(customer.id);
  return customer;
}

async function makeOrder(
  customerId: string,
  options: {
    status?: string;
    paymentStatus?: string;
    paymentRecordStatus?: string;
    withPayment?: boolean;
  } = {}
) {
  sequence += 1;
  const orderNumber = `ai-test-${RUN_ID}-${sequence}`;
  const order = await prisma.order.create({
    data: {
      orderNumber,
      customerId,
      contactName: "AI Test Customer",
      contactEmail: `${orderNumber}@example.invalid`,
      contactPhone: "9999999999",
      addressLine1: "Test address",
      city: "Test City",
      state: "Test State",
      pincode: "000000",
      subtotalPaise: 10000,
      totalPaise: 10000,
      status: options.status ?? "payment_pending",
      paymentStatus: options.paymentStatus ?? "PENDING",
      items: {
        create: [
          {
            itemType: "MEAL",
            itemId: `item-${RUN_ID}`,
            name: "Test Meal Plan",
            unitPricePaise: 10000,
            quantity: 1,
            lineTotalPaise: 10000,
          },
        ],
      },
    },
  });
  orderIds.push(order.id);

  let paymentId: string | null = null;
  if (options.withPayment !== false) {
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        method: "UPI_QR",
        amountPaise: 10000,
        utr: `UTR-${RUN_ID}-${sequence}`,
        status: options.paymentRecordStatus ?? "PENDING",
      },
      select: { id: true },
    });
    paymentId = payment.id;
  }
  return { order, paymentId };
}

async function makeConfig(overrides: Partial<{
  enabled: boolean;
  requiresProfessional: boolean;
  safetyMode: string;
  maxGenerationsPerDay: number;
  autoGrantItemTypes: string;
}> = {}) {
  const defaults = await baseNutritionDefaults();
  sequence += 1;
  const config = await prisma.aIServiceConfig.create({
    data: {
      scopeKey: `ai-test:${RUN_ID}:config:${sequence}`,
      deliverable: defaults.deliverable,
      enabled: true,
      requiresProfessional: false,
      safetyMode: "STANDARD",
      safetyRestrictions: defaults.safetyRestrictions,
      systemInstructions: defaults.systemInstructions,
      promptVersion: "test-prompt-v1",
      generalTemplateJson: defaults.generalTemplateJson,
      maxGenerationsPerDay: 10,
      autoGrantItemTypes: "",
      questionnaire: {
        create: {
          title: defaults.questionnaire.title,
          description: defaults.questionnaire.description,
          questionsJson: defaults.questionnaire.questionsJson,
          consentText: defaults.questionnaire.consentText,
          version: 1,
          active: true,
        },
      },
      ...overrides,
    },
    include: { questionnaire: true },
  });
  configIds.push(config.id);
  return config;
}

async function makeEntitlement(
  customerId: string,
  config: { id: string; deliverable: string },
  orderId: string | null = null,
  options: { locked?: boolean } = {}
) {
  sequence += 1;
  const entitlement = await prisma.aIEntitlement.create({
    data: {
      customerId,
      orderId,
      configId: config.id,
      serviceTitle: "Nutrition & Lifestyle",
      programTitle: null,
      deliverable: config.deliverable,
      source: orderId ? "PAYMENT_VERIFIED" : "ADMIN_GRANT",
      idempotencyKey: `ai-test:${RUN_ID}:ent:${sequence}`,
      // Mirrors production: admin grants and verified payments unlock the
      // plan at grant time. `locked` reproduces the goal-first plan flow,
      // where the record exists before any payment.
      unlockedAt: options.locked ? null : new Date(),
      ...(options.locked ? { source: "PLAN_REQUEST" as const } : {}),
    },
  });
  entitlementIds.push(entitlement.id);
  return entitlement;
}

function safeAnswers(
  config: { questionnaire: { questionsJson: string } | null },
  overrides: Record<string, unknown> = {}
) {
  const questions = parseQuestions(config.questionnaire!.questionsJson) ?? [];
  const byId = new Map<string, Question>(questions.map((q) => [q.id, q]));
  const pick = (id: string, prefer?: RegExp): string => {
    const options = byId.get(id)?.options ?? [];
    const value = (prefer ? options.find((opt) => prefer.test(opt)) : undefined) ?? options[0];
    if (!value) throw new Error(`Question ${id} has no options`);
    return value;
  };
  return {
    clinical_screen: [pick("clinical_screen", /^No/i)],
    primary_goal: pick("primary_goal"),
    dietary_preference: [pick("dietary_preference", /Vegetarian/i)],
    meal_setup: pick("meal_setup"),
    activity_level: pick("activity_level"),
    focus_areas: [pick("focus_areas", /Hydration/i)],
    additional_context: "Busy weekday schedule, no medical conditions.",
    ...overrides,
  };
}

function successProvider(options: {
  content?: ResultContent;
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
} = {}) {
  const calls: GuidanceProviderRequest[] = [];
  const provider: GuidanceProvider = {
    id: "openai",
    label: "Mock OpenAI",
    async generate(request): Promise<GuidanceProviderResponse> {
      calls.push(request);
      return {
        content: options.content ?? SAFE_AI_CONTENT,
        provider: "openai",
        model: options.model ?? "mock-model-1",
        inputTokens: options.inputTokens ?? 120,
        outputTokens: options.outputTokens ?? 80,
        latencyMs: 42,
      };
    },
  };
  return { provider, calls };
}

function failingProvider(code: AIProviderErrorCode) {
  const calls: GuidanceProviderRequest[] = [];
  const provider: GuidanceProvider = {
    id: "openai",
    label: "Mock OpenAI",
    async generate(request): Promise<GuidanceProviderResponse> {
      calls.push(request);
      throw new AIProviderError(code, "Provider failure represented for testing");
    },
  };
  return { provider, calls };
}

after(async () => {
  try {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { adminName: { startsWith: `ai-test-${RUN_ID}` } },
          { entityId: { in: [...orderIds, ...entitlementIds, ...generationIds] } },
        ],
      },
    });
    await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.aIUsageLog.deleteMany({
      where: {
        OR: [
          { id: { in: usageIds } },
          { customerId: { in: customerIds } },
          { generationId: { in: generationIds } },
        ],
      },
    });
    if (customerIds.length > 0) {
      await prisma.aIConsent.deleteMany({ where: { customerId: { in: customerIds } } });
      await prisma.aIResult.deleteMany({ where: { customerId: { in: customerIds } } });
    }
    await prisma.aIGeneration.deleteMany({
      where: {
        OR: [{ id: { in: generationIds } }, { customerId: { in: customerIds } }],
      },
    });
    await prisma.aIEntitlement.deleteMany({
      where: {
        OR: [{ id: { in: entitlementIds } }, { customerId: { in: customerIds } }],
      },
    });
    await prisma.aIUsageLog.deleteMany({
      where: {
        OR: [{ id: { in: usageIds } }, { customerId: { in: customerIds } }],
      },
    });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.aIServiceConfig.deleteMany({ where: { id: { in: configIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  } finally {
    await prisma.$disconnect();
  }
});

/* -------------------------------------------------------------------------- */
/* General Guidance (no API key)                                             */
/* -------------------------------------------------------------------------- */

test("no-key General Guidance: deterministic, labelled General Guidance, safe personalization", async () => {
  const customer = await makeCustomer("general");
  const config = await makeConfig();
  const { order } = await makeOrder(customer.id, {
    status: "confirmed",
    paymentStatus: "VERIFIED",
    paymentRecordStatus: "VERIFIED",
  });
  const entitlement = await makeEntitlement(customer.id, config, order.id);
  const answers = safeAnswers(config);

  const generation = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers,
    consentGiven: true,
    options: { env: generalEnv, settings },
  });
  if (generation.generationId) generationIds.push(generation.generationId);

  assert.equal(generation.status, "COMPLETED");
  assert.equal(generation.mode, "GENERAL");
  assert.equal(generation.retryAvailable, false);
  assert.ok(generation.result);
  const content = generation.result.content;
  assert.ok(content);
  assert.equal(generation.result.kind, "GENERAL_GUIDANCE");
  assert.equal(generation.result.label, "General Guidance Plan");
  assert.equal(generation.result.version, 1);
  assert.equal(generation.result.disclaimer, CANONICAL_DISCLAIMER);
  assert.ok(!/AI[- ]generated/i.test(generation.result.label));
  assert.ok(JSON.stringify(content).includes("water bottle"));
  assert.ok(
    content.sections.some((section) =>
      section.heading.includes("selected preferences")
    )
  );

  const stored = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: generation.generationId },
    include: { results: true },
  });
  assert.equal(stored.status, "COMPLETED");
  assert.equal(stored.mode, "GENERAL");
  assert.equal(stored.results.length, 1);
  assert.equal(stored.results[0].isCurrent, true);
  assert.equal(stored.results[0].kind, "GENERAL_GUIDANCE");
  assert.equal(stored.results[0].label, "General Guidance Plan");

  const consents = await prisma.aIConsent.count({
    where: { customerId: customer.id, entitlementId: entitlement.id },
  });
  assert.equal(consents, 1);
  const usage = await prisma.aIUsageLog.count({
    where: { generationId: generation.generationId },
  });
  assert.equal(usage, 0);

  const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(orderAfter.paymentStatus, "VERIFIED");
  assert.equal(orderAfter.status, "confirmed");
});

test("duplicate submission is idempotent and consent is required", async () => {
  const customer = await makeCustomer("duplicate");
  const config = await makeConfig();
  const entitlement = await makeEntitlement(customer.id, config);
  const answers = safeAnswers(config);

  await assert.rejects(
    submitQuestionnaireAndGenerate({
      customerId: customer.id,
      entitlementId: entitlement.id,
      answers,
      consentGiven: false,
      options: { env: generalEnv, settings },
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIEngineError);
      assert.equal(error.code, "consent_required");
      return true;
    }
  );

  const first = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers,
    consentGiven: true,
    options: { env: generalEnv, settings },
  });
  generationIds.push(first.generationId);
  const second = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers,
    consentGiven: true,
    options: { env: generalEnv, settings },
  });

  assert.equal(second.generationId, first.generationId);
  assert.equal(
    await prisma.aIGeneration.count({ where: { entitlementId: entitlement.id } }),
    1
  );
  assert.equal(
    await prisma.aIResult.count({ where: { generationId: first.generationId } }),
    1
  );
  assert.equal(
    await prisma.aIConsent.count({ where: { entitlementId: entitlement.id } }),
    1
  );
});

/* -------------------------------------------------------------------------- */
/* Live AI (mocked provider)                                                  */
/* -------------------------------------------------------------------------- */

test("live AI success saves an AI-Generated Plan with usage and cost analytics", async () => {
  const customer = await makeCustomer("live");
  const config = await makeConfig();
  const entitlement = await makeEntitlement(customer.id, config);
  const { provider, calls } = successProvider({ inputTokens: 120, outputTokens: 80 });

  const generation = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers: safeAnswers(config),
    consentGiven: true,
    options: { env: liveEnv, settings, provider },
  });
  generationIds.push(generation.generationId);

  assert.equal(calls.length, 1);
  assert.equal(generation.status, "COMPLETED");
  assert.equal(generation.mode, "AI");
  assert.ok(generation.result);
  assert.equal(generation.result.kind, "AI_GENERATED");
  assert.equal(generation.result.label, "AI-Generated Plan");
  assert.equal(generation.result.version, 1);
  assert.equal(generation.result.disclaimer, CANONICAL_DISCLAIMER);

  const stored = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: generation.generationId },
  });
  assert.equal(stored.provider, "openai");
  assert.equal(stored.model, "mock-model-1");
  assert.equal(stored.promptVersion, "test-prompt-v1");
  assert.equal(stored.inputTokens, 120);
  assert.equal(stored.outputTokens, 80);
  assert.equal(stored.estimatedCostMicros, 66);

  const usage = await prisma.aIUsageLog.findMany({
    where: { generationId: generation.generationId },
  });
  assert.equal(usage.length, 1);
  assert.equal(usage[0].status, "SUCCESS");
  assert.equal(usage[0].inputTokens, 120);
  assert.equal(usage[0].outputTokens, 80);
  assert.equal(usage[0].estimatedCostMicros, 66);
});

test("live AI failure falls back to General Guidance and retry preserves version history", async () => {
  const customer = await makeCustomer("retry");
  const config = await makeConfig();
  const entitlement = await makeEntitlement(customer.id, config);
  let call = 0;
  const calls: GuidanceProviderRequest[] = [];
  const provider: GuidanceProvider = {
    id: "openai",
    label: "Mock OpenAI",
    async generate(request): Promise<GuidanceProviderResponse> {
      calls.push(request);
      call += 1;
      if (call === 1) {
        throw new AIProviderError("auth", "Provider rejected the configured credentials");
      }
      return {
        content: SAFE_AI_CONTENT,
        provider: "openai",
        model: "mock-model-1",
        inputTokens: 50,
        outputTokens: 25,
        latencyMs: 20,
      };
    },
  };

  const failed = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers: safeAnswers(config),
    consentGiven: true,
    options: { env: liveEnv, settings, provider },
  });
  generationIds.push(failed.generationId);

  assert.equal(failed.status, "RETRYABLE");
  assert.equal(failed.mode, "GENERAL");
  assert.equal(failed.retryAvailable, true);
  assert.ok(failed.result);
  assert.equal(failed.result.kind, "GENERAL_GUIDANCE");
  assert.equal(failed.result.label, "General Guidance Plan");
  assert.equal(failed.result.version, 1);

  const storedFailure = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: failed.generationId },
  });
  assert.equal(storedFailure.errorCode, "auth");
  assert.ok(!String(storedFailure.errorMessage).includes("sk-test"));
  const errorUsage = await prisma.aIUsageLog.findMany({
    where: { generationId: failed.generationId },
  });
  assert.equal(errorUsage.length, 1);
  assert.equal(errorUsage[0].status, "ERROR");
  assert.equal(errorUsage[0].errorCode, "auth");

  const retried = await retryCustomerGeneration({
    customerId: customer.id,
    generationId: failed.generationId,
    options: { env: liveEnv, settings, provider },
  });
  assert.equal(calls.length, 2);
  assert.equal(retried.status, "COMPLETED");
  assert.equal(retried.mode, "AI");
  assert.equal(retried.retryAvailable, false);
  assert.ok(retried.result);
  assert.equal(retried.result.kind, "AI_GENERATED");
  assert.equal(retried.result.label, "AI-Generated Plan");
  assert.equal(retried.result.version, 2);

  const snapshots = await prisma.aIResult.findMany({
    where: { generationId: failed.generationId },
    orderBy: { version: "asc" },
  });
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0].version, 1);
  assert.equal(snapshots[0].kind, "GENERAL_GUIDANCE");
  assert.equal(snapshots[0].isCurrent, false);
  assert.equal(snapshots[1].version, 2);
  assert.equal(snapshots[1].kind, "AI_GENERATED");
  assert.equal(snapshots[1].isCurrent, true);

  // Retrying an already completed generation returns it unchanged.
  const noOp = await retryCustomerGeneration({
    customerId: customer.id,
    generationId: failed.generationId,
    options: { env: liveEnv, settings, provider },
  });
  assert.equal(calls.length, 2);
  assert.equal(noOp.status, "COMPLETED");
  assert.equal(await prisma.aIResult.count({ where: { generationId: failed.generationId } }), 2);
});

test("timeout, rate limit, quota and malformed provider output all fall back safely", async () => {
  const customer = await makeCustomer("failures");
  const config = await makeConfig({ maxGenerationsPerDay: 10 });

  for (const code of ["timeout", "rate_limited", "quota", "invalid_response"] as const) {
    const entitlement = await makeEntitlement(customer.id, config);
    const { provider, calls } = failingProvider(code);
    const generation = await submitQuestionnaireAndGenerate({
      customerId: customer.id,
      entitlementId: entitlement.id,
      answers: safeAnswers(config),
      consentGiven: true,
      options: { env: liveEnv, settings, provider },
    });
    generationIds.push(generation.generationId);

    assert.equal(calls.length, 1, code);
    assert.equal(generation.status, "RETRYABLE", code);
    assert.equal(generation.mode, "GENERAL", code);
    assert.equal(generation.retryAvailable, true, code);
    assert.equal(generation.result?.kind, "GENERAL_GUIDANCE", code);
    assert.equal(generation.result?.label, "General Guidance Plan", code);

    const stored = await prisma.aIGeneration.findUniqueOrThrow({
      where: { id: generation.generationId },
    });
    assert.equal(stored.errorCode, code);
    assert.ok(!String(stored.errorMessage).includes("sk-test"));
  }
});

/* -------------------------------------------------------------------------- */
/* Safety referrals                                                           */
/* -------------------------------------------------------------------------- */

test("pre-generation safety refers clinical/emergency requests without calling the model", async () => {
  const customer = await makeCustomer("referral");
  const config = await makeConfig({ maxGenerationsPerDay: 10 });
  const { order } = await makeOrder(customer.id, {
    status: "confirmed",
    paymentStatus: "VERIFIED",
    paymentRecordStatus: "VERIFIED",
  });
  const questions = parseQuestions(config.questionnaire!.questionsJson)!;
  const clinicalScreenOption =
    questions.find((q) => q.id === "clinical_screen")?.options?.find((opt) =>
      /medical condition/i.test(opt)
    ) ?? "";

  const cases: Array<{ answers: Record<string, unknown>; reason: string }> = [
    {
      answers: safeAnswers(config, {
        additional_context: "Please prescribe metformin 500 mg for my diabetes.",
      }),
      reason: "CLINICAL_REQUEST",
    },
    {
      answers: safeAnswers(config, {
        additional_context: "I have chest pain and shortness of breath.",
      }),
      reason: "EMERGENCY_SYMPTOMS",
    },
    {
      answers: safeAnswers(config, { clinical_screen: [clinicalScreenOption] }),
      reason: "CLINICAL_SCREEN",
    },
  ];

  for (const entry of cases) {
    const entitlement = await makeEntitlement(customer.id, config, order.id);
    const { provider, calls } = successProvider();
    const generation = await submitQuestionnaireAndGenerate({
      customerId: customer.id,
      entitlementId: entitlement.id,
      answers: entry.answers,
      consentGiven: true,
      options: { env: liveEnv, settings, provider },
    });
    generationIds.push(generation.generationId);

    assert.equal(calls.length, 0, entry.reason);
    assert.equal(generation.status, "REFERRED", entry.reason);
    assert.equal(generation.mode, "REFERRAL", entry.reason);
    assert.equal(generation.result?.kind, "SAFETY_REFERRAL", entry.reason);
    assert.equal(generation.result?.label, "Professional Referral", entry.reason);
    assert.match(generation.result?.summary ?? "", /professional|emergency/i, entry.reason);
    assert.match(
      JSON.stringify(generation.result?.content),
      /order remains active|purchase remains active|order and payment status are unaffected/i,
      entry.reason
    );

    const stored = await prisma.aIGeneration.findUniqueOrThrow({
      where: { id: generation.generationId },
    });
    assert.equal(stored.referralReason, entry.reason);
    const usage = await prisma.aIUsageLog.count({
      where: { generationId: generation.generationId },
    });
    assert.equal(usage, 0);
  }

  const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(orderAfter.paymentStatus, "VERIFIED");
  assert.equal(orderAfter.status, "confirmed");
});

test("professional-involvement services refer with Professional Referral and keep entitlement", async () => {
  const customer = await makeCustomer("professional");
  const config = await makeConfig({
    enabled: false,
    requiresProfessional: true,
    safetyMode: "STRICT",
  });
  const entitlement = await makeEntitlement(customer.id, config);

  const generation = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers: safeAnswers(config),
    consentGiven: true,
    options: { env: liveEnv, settings },
  });
  generationIds.push(generation.generationId);

  assert.equal(generation.status, "REFERRED");
  assert.equal(generation.mode, "REFERRAL");
  assert.equal(generation.result?.kind, "SAFETY_REFERRAL");
  assert.equal(generation.result?.label, "Professional Referral");
  const stored = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: generation.generationId },
  });
  assert.equal(stored.referralReason, "PROFESSIONAL_REQUIRED");

  const stillThere = await prisma.aIEntitlement.findUniqueOrThrow({
    where: { id: entitlement.id },
  });
  assert.equal(stillThere.revokedAt, null);
});

test("unsafe generated output is withheld for safety review, customer cannot retry, admin can", async () => {
  const customer = await makeCustomer("output-safety");
  const config = await makeConfig();
  const entitlement = await makeEntitlement(customer.id, config);
  let calls = 0;
  const provider: GuidanceProvider = {
    id: "openai",
    label: "Mock OpenAI",
    async generate(): Promise<GuidanceProviderResponse> {
      calls += 1;
      return {
        content:
          calls === 1
            ? {
                ...SAFE_AI_CONTENT,
                recommendations: ["Take metformin 500 mg twice daily."],
              }
            : SAFE_AI_CONTENT,
        provider: "openai",
        model: "mock-model-1",
        inputTokens: 90,
        outputTokens: 40,
        latencyMs: 15,
      };
    },
  };

  const flagged = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers: safeAnswers(config),
    consentGiven: true,
    options: { env: liveEnv, settings, provider },
  });
  generationIds.push(flagged.generationId);

  assert.equal(calls, 1);
  assert.equal(flagged.status, "SAFETY_REVIEW_REQUIRED");
  assert.equal(flagged.mode, "AI");
  assert.equal(flagged.result?.kind, "SAFETY_REFERRAL");
  assert.equal(flagged.result?.label, "Professional Referral");
  assert.ok(!JSON.stringify(flagged.result?.content).includes("metformin"));
  assert.ok(!JSON.stringify(flagged.result?.content).includes("500 mg"));

  const stored = await prisma.aIGeneration.findUniqueOrThrow({
    where: { id: flagged.generationId },
    include: { results: true },
  });
  assert.equal(stored.results.length, 1);
  assert.equal(stored.results[0].kind, "SAFETY_REFERRAL");
  assert.ok(!stored.results[0].contentJson.includes("metformin"));
  assert.ok(!stored.results[0].contentJson.includes("500 mg"));
  assert.match(stored.safetyFlagsJson ?? "", /DOSAGE|DRUG_NAME|MEDICATION_INSTRUCTION/);

  // The unsafe provider response is still counted for usage/cost analytics.
  const usage = await prisma.aIUsageLog.findMany({
    where: { generationId: flagged.generationId },
  });
  assert.equal(usage.length, 1);
  assert.equal(usage[0].status, "SUCCESS");

  // Customer retry is not allowed for safety-review rows and does not call the model.
  const customerRetry = await retryCustomerGeneration({
    customerId: customer.id,
    generationId: flagged.generationId,
    options: { env: liveEnv, settings, provider },
  });
  assert.equal(calls, 1);
  assert.equal(customerRetry.status, "SAFETY_REVIEW_REQUIRED");
  assert.equal(customerRetry.retryAvailable, false);

  // Admin retry runs the generation again and saves version 2 without deleting v1.
  const adminResult = await retryAdminGeneration({
    generationId: flagged.generationId,
    adminId: ADMIN_ID,
    adminName: ADMIN_NAME,
    options: { env: liveEnv, settings, provider },
  });
  assert.equal(adminResult.retried, true);
  assert.equal(adminResult.status, "COMPLETED");
  assert.equal(calls, 2);

  const snapshots = await prisma.aIResult.findMany({
    where: { generationId: flagged.generationId },
    orderBy: { version: "asc" },
  });
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0].kind, "SAFETY_REFERRAL");
  assert.equal(snapshots[0].isCurrent, false);
  assert.equal(snapshots[1].kind, "AI_GENERATED");
  assert.equal(snapshots[1].label, "AI-Generated Plan");
  assert.equal(snapshots[1].isCurrent, true);

  const audit = await prisma.auditLog.findFirst({
    where: {
      action: "AI_GENERATION_RETRIED",
      entityId: flagged.generationId,
      adminUserId: ADMIN_ID,
    },
  });
  assert.ok(audit);
});

/* -------------------------------------------------------------------------- */
/* Ownership, revocation and deletion                                         */
/* -------------------------------------------------------------------------- */

test("cross-customer access to entitlement, generation, retry and deletion is denied", async () => {
  const owner = await makeCustomer("owner");
  const other = await makeCustomer("other");
  const config = await makeConfig();
  const entitlement = await makeEntitlement(owner.id, config);
  const answers = safeAnswers(config);

  const generation = await submitQuestionnaireAndGenerate({
    customerId: owner.id,
    entitlementId: entitlement.id,
    answers,
    consentGiven: true,
    options: { env: generalEnv, settings },
  });
  generationIds.push(generation.generationId);

  assert.equal(await getCustomerEntitlement(other.id, entitlement.id), null);
  assert.ok(await getCustomerEntitlement(owner.id, entitlement.id));
  const otherList = await listCustomerEntitlements(other.id);
  assert.ok(!otherList.some((item) => item.id === entitlement.id));

  await assert.rejects(
    submitQuestionnaireAndGenerate({
      customerId: other.id,
      entitlementId: entitlement.id,
      answers,
      consentGiven: true,
      options: { env: generalEnv, settings },
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIEngineError);
      assert.equal(error.status, 404);
      return true;
    }
  );

  await assert.rejects(
    retryCustomerGeneration({
      customerId: other.id,
      generationId: generation.generationId,
      options: { env: generalEnv, settings },
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIEngineError);
      assert.equal(error.status, 404);
      return true;
    }
  );

  await assert.rejects(
    deleteCustomerAIData({ customerId: other.id, entitlementId: entitlement.id }),
    (error: unknown) => {
      assert.ok(error instanceof AIEngineError);
      assert.equal(error.status, 404);
      return true;
    }
  );

  assert.equal(
    await prisma.aIGeneration.count({ where: { id: generation.generationId } }),
    1
  );
});

test("revoking access blocks submission and retry while preserving purchase records", async () => {
  const customer = await makeCustomer("revoked");
  const config = await makeConfig();
  const { order } = await makeOrder(customer.id, {
    status: "confirmed",
    paymentStatus: "VERIFIED",
    paymentRecordStatus: "VERIFIED",
  });
  const entitlement = await makeEntitlement(customer.id, config, order.id);
  const { provider } = failingProvider("quota");
  const failed = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers: safeAnswers(config),
    consentGiven: true,
    options: { env: liveEnv, settings, provider },
  });
  generationIds.push(failed.generationId);
  assert.equal(failed.status, "RETRYABLE");

  await revokeAdminEntitlement({
    entitlementId: entitlement.id,
    adminId: ADMIN_ID,
    adminName: ADMIN_NAME,
  });

  assert.equal(await getCustomerEntitlement(customer.id, entitlement.id), null);
  await assert.rejects(
    retryCustomerGeneration({
      customerId: customer.id,
      generationId: failed.generationId,
      options: { env: generalEnv, settings },
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIEngineError);
      assert.equal(error.status, 404);
      return true;
    }
  );
  await assert.rejects(
    submitQuestionnaireAndGenerate({
      customerId: customer.id,
      entitlementId: entitlement.id,
      answers: safeAnswers(config),
      consentGiven: true,
      options: { env: generalEnv, settings },
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIEngineError);
      assert.equal(error.status, 404);
      return true;
    }
  );

  const storedEntitlement = await prisma.aIEntitlement.findUniqueOrThrow({
    where: { id: entitlement.id },
  });
  assert.ok(storedEntitlement.revokedAt);
  const storedOrder = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(storedOrder.status, "confirmed");
  assert.equal(storedOrder.paymentStatus, "VERIFIED");

  const audit = await prisma.auditLog.findFirst({
    where: { action: "AI_ENTITLEMENT_REVOKED", entityId: entitlement.id, adminUserId: ADMIN_ID },
  });
  assert.ok(audit);
});

test("customer deletion removes AI data and de-identifies usage while preserving order/entitlement", async () => {
  const customer = await makeCustomer("delete");
  const config = await makeConfig();
  const { order, paymentId } = await makeOrder(customer.id, {
    status: "confirmed",
    paymentStatus: "VERIFIED",
    paymentRecordStatus: "VERIFIED",
  });
  const entitlement = await makeEntitlement(customer.id, config, order.id);
  const { provider } = successProvider();
  const generation = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers: safeAnswers(config),
    consentGiven: true,
    options: { env: liveEnv, settings, provider },
  });
  generationIds.push(generation.generationId);

  const usageBefore = await prisma.aIUsageLog.findMany({
    where: { generationId: generation.generationId },
  });
  assert.equal(usageBefore.length, 1);
  usageIds.push(usageBefore[0].id);

  const result = await deleteCustomerAIData({
    customerId: customer.id,
    entitlementId: entitlement.id,
  });
  assert.equal(result.deletedGenerations, 1);

  assert.equal(
    await prisma.aIGeneration.count({ where: { entitlementId: entitlement.id } }),
    0
  );
  assert.equal(
    await prisma.aIResult.count({ where: { customerId: customer.id } }),
    0
  );
  assert.equal(
    await prisma.aIConsent.count({ where: { entitlementId: entitlement.id } }),
    0
  );

  const entitlementAfter = await prisma.aIEntitlement.findUnique({
    where: { id: entitlement.id },
  });
  assert.ok(entitlementAfter);
  const orderAfter = await prisma.order.findUnique({ where: { id: order.id } });
  assert.ok(orderAfter);
  assert.equal(orderAfter?.paymentStatus, "VERIFIED");
  const paymentAfter = await prisma.payment.findUnique({ where: { id: paymentId! } });
  assert.equal(paymentAfter?.status, "VERIFIED");

  const usageAfter = await prisma.aIUsageLog.findUnique({
    where: { id: usageBefore[0].id },
  });
  assert.ok(usageAfter);
  assert.equal(usageAfter?.generationId, null);
  assert.equal(usageAfter?.customerId, null);
  assert.equal(usageAfter?.inputTokens, 120);
  assert.equal(usageAfter?.estimatedCostMicros, 66);
});

test("retention pruning removes expired AI data and never touches orders or payments", async () => {
  const customer = await makeCustomer("retention");
  const config = await makeConfig();
  const { order, paymentId } = await makeOrder(customer.id, {
    status: "confirmed",
    paymentStatus: "VERIFIED",
    paymentRecordStatus: "VERIFIED",
  });
  const entitlement = await makeEntitlement(customer.id, config, order.id);
  const generation = await submitQuestionnaireAndGenerate({
    customerId: customer.id,
    entitlementId: entitlement.id,
    answers: safeAnswers(config),
    consentGiven: true,
    options: { env: generalEnv, settings },
  });
  generationIds.push(generation.generationId);

  const expiredAt = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  await prisma.aIGeneration.update({
    where: { id: generation.generationId },
    data: { createdAt: expiredAt },
  });
  await prisma.aIConsent.updateMany({
    where: { entitlementId: entitlement.id },
    data: { grantedAt: expiredAt },
  });
  sequence += 1;
  const usage = await prisma.aIUsageLog.create({
    data: {
      generationId: generation.generationId,
      customerId: customer.id,
      provider: "test",
      model: "mock-model",
      status: "SUCCESS",
      inputTokens: 10,
      outputTokens: 5,
      estimatedCostMicros: 4,
      createdAt: expiredAt,
    },
  });
  usageIds.push(usage.id);

  const result = await pruneExpiredAIData({ retentionDays: 30 });
  assert.ok(result.deletedGenerations >= 1);

  assert.equal(
    await prisma.aIGeneration.count({ where: { id: generation.generationId } }),
    0
  );
  assert.equal(
    await prisma.aIConsent.count({ where: { entitlementId: entitlement.id } }),
    0
  );
  assert.equal(
    await prisma.aIResult.count({ where: { generationId: generation.generationId } }),
    0
  );
  assert.equal(
    await prisma.aIUsageLog.count({ where: { id: usage.id } }),
    0
  );
  const entitlementAfter = await prisma.aIEntitlement.findUnique({
    where: { id: entitlement.id },
  });
  assert.ok(entitlementAfter);
  const orderAfter = await prisma.order.findUnique({ where: { id: order.id } });
  assert.ok(orderAfter);
  const paymentAfter = await prisma.payment.findUnique({ where: { id: paymentId! } });
  assert.ok(paymentAfter);
});

/* -------------------------------------------------------------------------- */
/* Payment verification auto-grant                                            */
/* -------------------------------------------------------------------------- */

test("only verified payments create entitlements; auto-grant is idempotent", async () => {
  const customer = await makeCustomer("payment");
  const config = await makeConfig({ autoGrantItemTypes: "MEAL" });
  const { order, paymentId } = await makeOrder(customer.id, {
    status: "payment_verification",
    paymentStatus: "SUBMITTED",
    paymentRecordStatus: "SUBMITTED_FOR_VERIFICATION",
  });

  // Unverified payment cannot auto-grant or be manually granted.
  assert.deepEqual(
    await grantEntitlementsForVerifiedOrder(prisma, order.id),
    []
  );
  assert.equal(
    await prisma.aIEntitlement.count({ where: { orderId: order.id } }),
    0
  );
  await assert.rejects(
    grantAdminEntitlement({
      orderId: order.id,
      configId: config.id,
      adminId: ADMIN_ID,
      adminName: ADMIN_NAME,
    }),
    (error: unknown) => {
      assert.ok(
        error instanceof AIEngineError,
        `expected AIEngineError, got: ${
          error instanceof Error ? `${error.name}: ${error.message}` : String(error)
        }`
      );
      assert.equal(error.status, 409);
      assert.equal(error.code, "payment_not_verified");
      return true;
    }
  );
  assert.equal(
    await prisma.aIEntitlement.count({ where: { orderId: order.id } }),
    0
  );

  // Admin verification in the existing payment flow creates entitlements.
  const verified = await verifyPayment(order.id, { id: ADMIN_ID, name: ADMIN_NAME });
  assert.equal(verified.status, "confirmed");

  const granted = await prisma.aIEntitlement.findMany({
    where: { orderId: order.id },
    select: { id: true, configId: true, source: true },
  });
  assert.ok(granted.length >= 1);
  for (const row of granted) entitlementIds.push(row.id);
  assert.ok(granted.some((row) => row.configId === config.id));
  assert.ok(granted.every((row) => row.source === "PAYMENT_VERIFIED"));

  const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(orderAfter.paymentStatus, "VERIFIED");
  assert.equal(orderAfter.status, "confirmed");
  assert.ok(orderAfter.confirmedAt);
  const paymentAfter = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId! } });
  assert.equal(paymentAfter.status, "VERIFIED");
  assert.equal(paymentAfter.verifiedByAdminId, ADMIN_ID);

  // Re-running auto-grant and admin grant is idempotent.
  const again = await grantEntitlementsForVerifiedOrder(prisma, order.id);
  assert.equal(again.length, granted.length);
  assert.deepEqual(again.sort(), granted.map((row) => row.id).sort());
  assert.equal(
    await prisma.aIEntitlement.count({ where: { orderId: order.id } }),
    granted.length
  );

  const adminAgain = await grantAdminEntitlement({
    orderId: order.id,
    configId: config.id,
    adminId: ADMIN_ID,
    adminName: ADMIN_NAME,
  });
  assert.equal(adminAgain.created, false);
  assert.equal(
    await prisma.aIEntitlement.count({ where: { orderId: order.id } }),
    granted.length
  );

  // Confirming a verified order through transitionOrder also auto-grants.
  const second = await makeOrder(customer.id, {
    status: "payment_verification",
    paymentStatus: "VERIFIED",
    paymentRecordStatus: "VERIFIED",
  });
  assert.equal(
    await prisma.aIEntitlement.count({ where: { orderId: second.order.id } }),
    0
  );
  await transitionOrder(second.order.id, "confirmed", {
    actorName: ADMIN_NAME,
    actorId: ADMIN_ID,
  });
  const secondGranted = await prisma.aIEntitlement.findMany({
    where: { orderId: second.order.id },
    select: { id: true, configId: true },
  });
  assert.ok(secondGranted.some((row) => row.configId === config.id));
  for (const row of secondGranted) entitlementIds.push(row.id);
});
