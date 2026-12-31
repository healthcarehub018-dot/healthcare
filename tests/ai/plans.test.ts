import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { prisma } from "../../src/lib/db";
import { AIEngineError, submitQuestionnaireAndGenerate } from "../../src/lib/ai/engine";
import {
  createOrResumePlan,
  createPlanOrder,
  derivePlanState,
  getOwnedPlan,
  getPlanPreview,
  listGoalCatalogue,
  readDraftAnswers,
  savePlanAnswers,
} from "../../src/lib/ai/plans";
import { buildPlanPreview, type PlanPreview } from "../../src/lib/ai/preview";
import { defaultServiceConfig } from "../../src/lib/ai/templates";
import { parseQuestions, type Question, type ResultContent } from "../../src/lib/ai/schemas";
import {
  DEFAULT_AI_ENGINE_SETTINGS,
  readAIEnv,
  type AIEngineSettings,
} from "../../src/lib/ai/settings";
import { submitPaymentReference, verifyPayment } from "../../src/lib/shop/payments";

/**
 * Database-backed tests for the goal-first plan journey:
 *   choose goal -> questionnaire -> locked preview -> payment -> unlock.
 *
 * Rows created here are removed in the `after` hook; no existing service,
 * program, price, order or setting is modified.
 */

const RUN_ID = `plantest${Date.now()}${randomBytes(4).toString("hex")}`;

const customerIds: string[] = [];
const serviceIds: string[] = [];
const configIds: string[] = [];
const entitlementIds: string[] = [];
const generationIds: string[] = [];
const orderIds: string[] = [];

let sequence = 0;

const settings: AIEngineSettings = {
  ...DEFAULT_AI_ENGINE_SETTINGS,
  perCustomerDailyLimit: 50,
};
const generalEnv = readAIEnv({});

async function makeCustomer(label: string) {
  sequence += 1;
  const customer = await prisma.customer.create({
    data: {
      name: `Plan Test ${label}`,
      email: `plan-test-${RUN_ID}-${sequence}@example.invalid`,
      emailVerified: new Date(),
      active: true,
    },
    select: { id: true },
  });
  customerIds.push(customer.id);
  return customer;
}

/** A fresh ACTIVE service so catalogue slugs never collide with real data. */
async function makeService() {
  sequence += 1;
  const service = await prisma.service.create({
    data: {
      slug: `plan-test-${RUN_ID}-${sequence}`,
      title: "Plan Test Service",
      summary: "Service created only for the goal-first plan tests.",
      description: "Service created only for the goal-first plan tests.",
      status: "ACTIVE",
    },
  });
  serviceIds.push(service.id);
  return service;
}

async function makeConfig(
  service: { id: string; slug: string; title: string },
  overrides: Record<string, unknown> = {}
) {
  const defaults = defaultServiceConfig(service);
  sequence += 1;
  const config = await prisma.aIServiceConfig.create({
    data: {
      ...defaults,
      scopeKey: `plan-test:${RUN_ID}:${sequence}`,
      // The generic spec for an unknown slug is professional-only; these
      // tests exercise the self-serve path, so the goal is enabled here.
      enabled: true,
      requiresProfessional: false,
      maxGenerationsPerDay: 10,
      autoGrantItemTypes: "",
      // The generic spec for an unknown slug ships the professional-only
      // template, whose clinical wording fails the output safety check. An
      // empty template exercises the shipped fallback guidance instead.
      generalTemplateJson: "{}",
      pricePaise: 0,
      priceNote: "",
      ...overrides,
      questionnaire: {
        create: { ...defaults.questionnaire, version: 1, active: true },
      },
    },
    include: { questionnaire: true },
  });
  configIds.push(config.id);
  return config;
}

type Config = Awaited<ReturnType<typeof makeConfig>>;

function planAnswers(config: Config, overrides: Record<string, unknown> = {}) {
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
    primary_focus: pick("primary_focus"),
    preferred_format: pick("preferred_format"),
    focus_areas: [pick("focus_areas", /Hydration/i)],
    additional_context: "Busy weekday schedule, no medical conditions.",
    ...overrides,
  };
}

async function generatePlan(customerId: string, planId: string, config: Config, answers: unknown) {
  const generation = await submitQuestionnaireAndGenerate({
    customerId,
    entitlementId: planId,
    answers,
    consentGiven: true,
    options: { env: generalEnv, settings },
  });
  generationIds.push(generation.generationId);
  return generation;
}

async function storedContent(planId: string): Promise<ResultContent> {
  const generation = await prisma.aIGeneration.findFirst({
    where: { entitlementId: planId },
    orderBy: { createdAt: "desc" },
    include: { results: { orderBy: { version: "desc" }, take: 1 } },
  });
  const result = generation?.results[0];
  assert.ok(result, "expected a stored result");
  return JSON.parse(result.contentJson) as ResultContent;
}

/** Body text the locked preview must never contain. */
function withheldStrings(content: ResultContent): string[] {
  return [
    ...content.sections.flatMap((s) => [s.body, ...(s.bullets ?? [])]),
    ...content.recommendations,
    ...content.practicalSteps,
    ...content.limitations,
    ...content.whenToSeekHelp,
    ...content.nextSteps,
  ].filter((value) => typeof value === "string" && value.trim().length > 20);
}

before(async () => {
  // Sweep leftovers from an interrupted earlier run: stale test services must
  // never show up in the public catalogue or the services pages.
  const stale = await prisma.service.findMany({
    where: { slug: { startsWith: "plan-test-" } },
    select: { id: true },
  });
  if (stale.length === 0) return;
  const staleIds = stale.map((s) => s.id);
  const staleConfigs = await prisma.aIServiceConfig.findMany({
    where: { serviceId: { in: staleIds } },
    select: { id: true },
  });
  await prisma.aIEntitlement.deleteMany({
    where: { configId: { in: staleConfigs.map((c) => c.id) } },
  });
  await prisma.aIServiceConfig.deleteMany({ where: { serviceId: { in: staleIds } } });
  await prisma.service.deleteMany({ where: { id: { in: staleIds } } });
});

after(async () => {
  try {
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: [...orderIds, ...entitlementIds, ...generationIds] } },
    });
    await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.aIUsageLog.deleteMany({
      where: {
        OR: [{ customerId: { in: customerIds } }, { generationId: { in: generationIds } }],
      },
    });
    if (customerIds.length > 0) {
      await prisma.aIConsent.deleteMany({ where: { customerId: { in: customerIds } } });
      await prisma.aIResult.deleteMany({ where: { customerId: { in: customerIds } } });
    }
    await prisma.aIGeneration.deleteMany({
      where: { OR: [{ id: { in: generationIds } }, { customerId: { in: customerIds } }] },
    });
    await prisma.aIEntitlement.deleteMany({
      where: { OR: [{ id: { in: entitlementIds } }, { customerId: { in: customerIds } }] },
    });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.aIServiceConfig.deleteMany({ where: { id: { in: configIds } } });
    if (serviceIds.length > 0) {
      await prisma.service.deleteMany({ where: { id: { in: serviceIds } } });
    }
    await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  } finally {
    await prisma.$disconnect();
  }
});

/* -------------------------------------------------------------------------- */
/* Goal catalogue                                                             */
/* -------------------------------------------------------------------------- */

test("goal catalogue shows enabled self-serve goals at the admin's price only", async () => {
  const paid = await makeService();
  const paidConfig = await makeConfig(paid, { pricePaise: 49900, priceNote: "One-time" });
  const included = await makeService();
  await makeConfig(included, { pricePaise: 0 });

  const goals = await listGoalCatalogue();
  const paidGoal = goals.find((g) => g.slug === paid.slug);
  const includedGoal = goals.find((g) => g.slug === included.slug);

  assert.ok(paidGoal, "enabled goal should be listed");
  assert.equal(paidGoal.pricePaise, 49900);
  assert.equal(paidGoal.priceLabel, "₹499");
  assert.equal(paidGoal.requiresPayment, true);
  assert.equal(paidGoal.priceNote, "One-time");
  assert.ok(paidGoal.questionCount > 0);

  assert.ok(includedGoal, "zero-priced goal should be listed");
  assert.equal(includedGoal.priceLabel, "Included");
  assert.equal(includedGoal.requiresPayment, false);

  // Disabled and professional-only goals are never purchasable.
  await prisma.aIServiceConfig.update({
    where: { id: paidConfig.id },
    data: { enabled: false },
  });
  assert.ok(!(await listGoalCatalogue()).some((g) => g.slug === paid.slug));

  await prisma.aIServiceConfig.update({
    where: { id: paidConfig.id },
    data: { enabled: true, requiresProfessional: true },
  });
  assert.ok(!(await listGoalCatalogue()).some((g) => g.slug === paid.slug));
});

/* -------------------------------------------------------------------------- */
/* Plan creation                                                              */
/* -------------------------------------------------------------------------- */

test("choosing a goal creates exactly one locked plan and resumes it", async () => {
  const customer = await makeCustomer("start");
  const service = await makeService();
  await makeConfig(service, { pricePaise: 9900 });

  const first = await createOrResumePlan(customer.id, service.slug);
  assert.equal(first.created, true);

  const plan = await getOwnedPlan(customer.id, first.planId);
  assert.ok(plan);
  assert.equal(plan.source, "PLAN_REQUEST");
  assert.equal(plan.unlockedAt, null, "a new plan must start locked");
  assert.equal(plan.orderId, null);
  assert.equal(plan.answersJson, null);

  const second = await createOrResumePlan(customer.id, service.slug);
  assert.equal(second.created, false, "resume must not create a second plan");
  assert.equal(second.planId, first.planId);
  assert.equal(
    await prisma.aIEntitlement.count({ where: { customerId: customer.id } }),
    1
  );

  await assert.rejects(
    () => createOrResumePlan(customer.id, "no-such-goal"),
    (error: unknown) => error instanceof AIEngineError && error.status === 404
  );

  entitlementIds.push(first.planId);
});

/* -------------------------------------------------------------------------- */
/* Locked preview                                                             */
/* -------------------------------------------------------------------------- */

test("locked preview exposes only the allow-listed projection", async () => {
  const customer = await makeCustomer("preview");
  const service = await makeService();
  const config = await makeConfig(service, { pricePaise: 15000 });
  const { planId } = await createOrResumePlan(customer.id, service.slug);
  entitlementIds.push(planId);

  const generation = await generatePlan(customer.id, planId, config, planAnswers(config));
  assert.equal(generation.result?.kind, "GENERAL_GUIDANCE");

  const response = await getPlanPreview(customer.id, planId);
  assert.ok(response, "a locked plan still shows a preview");
  const preview = response.preview;

  assert.deepEqual(Object.keys(preview).sort(), [
    "createdAt",
    "included",
    "kind",
    "label",
    "sectionHeadings",
    "summary",
    "title",
    "version",
  ]);

  const serialized = JSON.stringify(preview);
  const content = await storedContent(planId);
  for (const secret of withheldStrings(content)) {
    assert.ok(
      !serialized.includes(secret),
      `preview leaked withheld content: ${secret.slice(0, 60)}`
    );
  }
  assert.ok(preview.sectionHeadings.length > 0, "headings are allowed");
  assert.ok(preview.included.some((item) => item.count > 0), "block counts are allowed");
  assert.equal(response.requiresPayment, true);

  // Another customer can never read this preview.
  const stranger = await makeCustomer("stranger");
  assert.equal(await getPlanPreview(stranger.id, planId), null);
});

test("preview builder is allow-listed even for rich content", () => {
  const content: ResultContent = {
    title: "A title",
    summary: "A summary",
    sections: [
      {
        heading: "Section one",
        body: "A very long section body that must never leave the server before payment.",
        bullets: ["A hidden bullet point that must stay hidden."],
      },
    ],
    recommendations: ["A hidden recommendation that must stay hidden."],
    practicalSteps: ["A hidden practical step that must stay hidden."],
    limitations: ["A hidden limitation line that must stay hidden."],
    whenToSeekHelp: ["A hidden escalation line that must stay hidden."],
    nextSteps: ["A hidden next step that must stay hidden."],
    disclaimer: "Hidden disclaimer text.",
  };
  const preview: PlanPreview = buildPlanPreview({
    kind: "AI_GENERATED",
    label: "AI-Generated Plan",
    version: 3,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    content,
  });

  const serialized = JSON.stringify(preview);
  for (const secret of withheldStrings(content)) {
    assert.ok(!serialized.includes(secret));
  }
  assert.ok(!serialized.includes("Hidden disclaimer text."));
  assert.deepEqual(preview.sectionHeadings, ["Section one"]);
  assert.deepEqual(preview.included.map((i) => i.label), [
    "Detailed sections",
    "Recommendations",
    "Practical steps",
    "Important limitations",
    "When to seek professional help",
    "Next steps",
  ]);
  assert.equal(preview.version, 3);
});

/* -------------------------------------------------------------------------- */
/* Draft answers                                                              */
/* -------------------------------------------------------------------------- */

test("questionnaire progress is saved as a draft and survives a reload", async () => {
  const customer = await makeCustomer("draft");
  const service = await makeService();
  const config = await makeConfig(service);
  const { planId } = await createOrResumePlan(customer.id, service.slug);
  entitlementIds.push(planId);

  const answers = planAnswers(config);
  const saved = await savePlanAnswers({ customerId: customer.id, planId, answers });
  assert.equal(saved.ok, true);

  const plan = await getOwnedPlan(customer.id, planId);
  assert.ok(plan);
  assert.deepEqual(readDraftAnswers(plan), answers);

  const stranger = await makeCustomer("draft-stranger");
  await assert.rejects(
    () => savePlanAnswers({ customerId: stranger.id, planId, answers }),
    (error: unknown) => error instanceof AIEngineError && error.status === 404
  );
});

/* -------------------------------------------------------------------------- */
/* State derivation                                                           */
/* -------------------------------------------------------------------------- */

test("plan state walks questionnaire -> preview -> payment -> verification -> unlocked", async () => {
  const customer = await makeCustomer("state");
  const service = await makeService();
  const config = await makeConfig(service, { pricePaise: 25000 });
  const { planId } = await createOrResumePlan(customer.id, service.slug);
  entitlementIds.push(planId);

  const fresh = await getOwnedPlan(customer.id, planId);
  assert.ok(fresh);
  assert.equal(derivePlanState(fresh).step, "QUESTIONNAIRE");

  await generatePlan(customer.id, planId, config, planAnswers(config));

  const previewed = await getOwnedPlan(customer.id, planId);
  assert.ok(previewed);
  const previewState = derivePlanState(previewed);
  assert.equal(previewState.step, "PREVIEW");
  assert.equal(previewState.unlocked, false);
  assert.equal(previewState.requiresPayment, true);
  assert.equal(previewState.priceLabel, "₹250");
  assert.equal(previewState.order, null);

  const order = await createPlanOrder({ customerId: customer.id, planId });
  assert.equal(order.unlocked, false);
  assert.equal(order.totalPaise, 25000);

  const paying = await getOwnedPlan(customer.id, planId);
  assert.ok(paying);
  assert.equal(derivePlanState(paying).step, "PAYMENT");

  await submitPaymentReference({
    orderId: order.orderId!,
    customerId: customer.id,
    utr: `PLAN${RUN_ID.toUpperCase().slice(0, 20)}`,
  });
  orderIds.push(order.orderId!);

  const submitted = await getOwnedPlan(customer.id, planId);
  assert.ok(submitted);
  assert.equal(derivePlanState(submitted).step, "VERIFICATION");

  await verifyPayment(order.orderId!, { name: "Plan Test Admin" });
  const paid = await getOwnedPlan(customer.id, planId);
  assert.ok(paid);
  const unlockedState = derivePlanState(paid);
  assert.equal(unlockedState.step, "UNLOCKED");
  assert.equal(unlockedState.unlocked, true);
  assert.ok(paid.unlockedAt, "verified payment must unlock the plan");
});

test("plan state flags configuration problems instead of asking for payment", async () => {
  const customer = await makeCustomer("blocked");
  const service = await makeService();
  const config = await makeConfig(service, { pricePaise: 10000 });
  const { planId } = await createOrResumePlan(customer.id, service.slug);
  entitlementIds.push(planId);

  await prisma.aIServiceConfig.update({
    where: { id: config.id },
    data: { requiresProfessional: true },
  });

  const plan = await getOwnedPlan(customer.id, planId);
  assert.ok(plan);
  const state = derivePlanState(plan);
  assert.equal(state.step, "BLOCKED");
  assert.match(state.gateMessage ?? "", /qualified professional/i);

  await assert.rejects(
    () => createPlanOrder({ customerId: customer.id, planId }),
    (error: unknown) => error instanceof AIEngineError && error.status === 409
  );
});

test("a safety referral is never locked behind a payment", async () => {
  const customer = await makeCustomer("referral");
  const service = await makeService();
  const config = await makeConfig(service, { pricePaise: 10000 });
  const { planId } = await createOrResumePlan(customer.id, service.slug);
  entitlementIds.push(planId);

  const questions = parseQuestions(config.questionnaire!.questionsJson) ?? [];
  const clinicalOption =
    questions.find((q) => q.id === "clinical_screen")?.options?.find((opt) =>
      /medical condition/i.test(opt)
    ) ?? "";

  const generation = await generatePlan(customer.id, planId, config, planAnswers(config, {
    clinical_screen: [clinicalOption],
  }));
  assert.equal(generation.result?.kind, "SAFETY_REFERRAL");

  const plan = await getOwnedPlan(customer.id, planId);
  assert.ok(plan);
  const state = derivePlanState(plan);
  assert.equal(state.step, "REFERRED");
  assert.equal(state.unlocked, false, "a referral is not a paid deliverable");

  // The referral itself is visible without payment...
  const response = await getPlanPreview(customer.id, planId);
  assert.ok(response);
  assert.equal(response.preview.kind, "SAFETY_REFERRAL");

  // ...but nothing can be ordered for it.
  await assert.rejects(
    () => createPlanOrder({ customerId: customer.id, planId }),
    (error: unknown) => error instanceof AIEngineError && error.status === 409
  );
});

/* -------------------------------------------------------------------------- */
/* Payment & unlock                                                           */
/* -------------------------------------------------------------------------- */

test("an included goal unlocks with no order and never charges twice", async () => {
  const customer = await makeCustomer("free");
  const service = await makeService();
  const config = await makeConfig(service, { pricePaise: 0 });
  const { planId } = await createOrResumePlan(customer.id, service.slug);
  entitlementIds.push(planId);

  await generatePlan(customer.id, planId, config, planAnswers(config));

  const first = await createPlanOrder({ customerId: customer.id, planId });
  assert.equal(first.unlocked, true);
  assert.equal(first.orderId, undefined);

  const second = await createPlanOrder({ customerId: customer.id, planId });
  assert.equal(second.unlocked, true);

  assert.equal(await prisma.order.count({ where: { customerId: customer.id } }), 0);

  const plan = await getOwnedPlan(customer.id, planId);
  assert.ok(plan);
  assert.equal(derivePlanState(plan).step, "UNLOCKED");
});

test("a paid goal creates one idempotent order and unlocks only after verification", async () => {
  const customer = await makeCustomer("paid");
  const service = await makeService();
  const config = await makeConfig(service, { pricePaise: 7500 });
  const { planId } = await createOrResumePlan(customer.id, service.slug);
  entitlementIds.push(planId);

  await generatePlan(customer.id, planId, config, planAnswers(config));

  const first = await createPlanOrder({ customerId: customer.id, planId });
  assert.equal(first.unlocked, false);
  assert.equal(first.totalPaise, 7500);
  assert.ok(first.orderId);
  orderIds.push(first.orderId!);

  const again = await createPlanOrder({ customerId: customer.id, planId });
  assert.equal(again.orderId, first.orderId, "double tap must reuse the order");
  assert.equal(again.orderNumber, first.orderNumber);
  assert.equal(await prisma.order.count({ where: { customerId: customer.id } }), 1);

  const item = await prisma.orderItem.findFirst({ where: { orderId: first.orderId! } });
  assert.equal(item?.itemType, "PLAN");
  assert.equal(item?.lineTotalPaise, 7500);

  // The plan stays locked while the order is unpaid.
  const locked = await getOwnedPlan(customer.id, planId);
  assert.ok(locked);
  assert.equal(locked.unlockedAt, null);
  assert.equal(derivePlanState(locked).step, "PAYMENT");

  await submitPaymentReference({
    orderId: first.orderId!,
    customerId: customer.id,
    utr: `PAID${RUN_ID.toUpperCase().slice(0, 20)}`,
  });
  const submitted = await getOwnedPlan(customer.id, planId);
  assert.ok(submitted);
  assert.equal(derivePlanState(submitted).step, "VERIFICATION");
  assert.equal(submitted.unlockedAt, null, "a submitted UTR is not a verified payment");

  await verifyPayment(first.orderId!, { name: "Plan Test Admin" });

  const verified = await getOwnedPlan(customer.id, planId);
  assert.ok(verified);
  assert.ok(verified.unlockedAt, "admin verification unlocks the plan");
  assert.equal(derivePlanState(verified).step, "UNLOCKED");

  // Unlocking is idempotent: no second order, no second charge.
  const final = await createPlanOrder({ customerId: customer.id, planId });
  assert.equal(final.unlocked, true);
  assert.equal(final.orderId, first.orderId);
  assert.equal(await prisma.order.count({ where: { customerId: customer.id } }), 1);
});
