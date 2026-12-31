import test from "node:test";
import assert from "node:assert/strict";
import {
  AIProviderError,
  createOpenAIProvider,
  sanitizeStrictJsonSchema,
  type OpenAIClientLike,
} from "../../src/lib/ai/provider";
import {
  DEFAULT_AI_ENGINE_SETTINGS,
  FALLBACK_OPENAI_MODEL,
  estimateCostMicros,
  parseAIEngineSettings,
  readAIEnv,
  resolveAIMode,
} from "../../src/lib/ai/settings";
import {
  assessAnswersSafety,
  validateGeneratedContent,
} from "../../src/lib/ai/safety";
import {
  buildGeneralGuidance,
  buildReferralContent,
} from "../../src/lib/ai/general";
import {
  defaultProgramConfig,
  defaultServiceConfig,
} from "../../src/lib/ai/templates";
import { parseQuestions, type ResultContent } from "../../src/lib/ai/schemas";
import { CANONICAL_DISCLAIMER } from "../../src/lib/ai/types";

const VALID_CONTENT: ResultContent = {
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

const SAFE_ANSWERS = {
  clinical_screen: ["No — I am seeking general wellness guidance only"],
  primary_goal: "Build balanced everyday eating habits",
  dietary_preference: ["Vegetarian"],
  meal_setup: "I cook most meals at home",
  activity_level: "Mostly sedentary",
  focus_areas: ["Hydration", "Meal planning"],
  additional_context: "Busy weekday schedule, no medical conditions.",
};

function makeClient(
  handler: (body: Record<string, unknown>, options?: Record<string, unknown>) => unknown
): { client: OpenAIClientLike; calls: Array<{ body: Record<string, unknown>; options?: Record<string, unknown> }> } {
  const calls: Array<{ body: Record<string, unknown>; options?: Record<string, unknown> }> = [];
  return {
    calls,
    client: {
      chat: {
        completions: {
          create: async (body, options) => {
            calls.push({ body, options });
            return (await handler(body, options)) as never;
          },
        },
      },
    },
  };
}

function envWithKey(overrides: Record<string, string | undefined> = {}) {
  return readAIEnv({
    OPENAI_API_KEY: "sk-test-not-a-real-key",
    OPENAI_MODEL: "test-model",
    ...overrides,
  });
}

/* -------------------------------------------------------------------------- */
/* Settings + mode resolution                                                 */
/* -------------------------------------------------------------------------- */

test("readAIEnv: empty environment falls back to General Guidance model default", () => {
  const env = readAIEnv({});
  assert.equal(env.apiKey, null);
  assert.equal(env.model, FALLBACK_OPENAI_MODEL);
  assert.equal(env.usingFallbackModel, true);
  assert.equal(env.timeoutMs, 15000);
  assert.equal(env.maxOutputTokens, 1600);

  const resolved = resolveAIMode(env, DEFAULT_AI_ENGINE_SETTINGS);
  assert.equal(resolved.mode, "general");
  assert.equal(resolved.reason, "missing_api_key");
  assert.equal(resolved.model, FALLBACK_OPENAI_MODEL);
});

test("readAIEnv: model override, base URL and clamping from server env", () => {
  const env = readAIEnv({
    OPENAI_API_KEY: "  sk-test  ",
    OPENAI_MODEL: "custom-model",
    OPENAI_BASE_URL: "https://example.invalid/v1",
    OPENAI_TIMEOUT_MS: "999999",
    OPENAI_MAX_OUTPUT_TOKENS: "1",
  });
  assert.equal(env.apiKey, "sk-test");
  assert.equal(env.model, "custom-model");
  assert.equal(env.usingFallbackModel, false);
  assert.equal(env.baseUrl, "https://example.invalid/v1");
  assert.equal(env.timeoutMs, 60000);
  assert.equal(env.maxOutputTokens, 256);
});

test("resolveAIMode: API key activates live mode automatically; kill switch disables it", () => {
  const env = envWithKey();
  const live = resolveAIMode(env, DEFAULT_AI_ENGINE_SETTINGS);
  assert.equal(live.mode, "live");
  assert.equal(live.reason, "ready");
  assert.equal(live.model, "test-model");

  const killed = resolveAIMode(env, {
    ...DEFAULT_AI_ENGINE_SETTINGS,
    globalEnabled: false,
  });
  assert.equal(killed.mode, "general");
  assert.equal(killed.reason, "global_disabled");

  const overridden = resolveAIMode(env, {
    ...DEFAULT_AI_ENGINE_SETTINGS,
    modelOverride: "admin-chosen-model",
  });
  assert.equal(overridden.mode, "live");
  assert.equal(overridden.model, "admin-chosen-model");
});

test("parseAIEngineSettings: defaults, parsing and safe clamping", () => {
  assert.deepEqual(parseAIEngineSettings({}), DEFAULT_AI_ENGINE_SETTINGS);

  const parsed = parseAIEngineSettings({
    ai_global_enabled: "false",
    ai_model_override: "  custom ",
    ai_per_customer_daily_limit: "999",
    ai_input_cost_per_million_usd: "0.25",
    ai_output_cost_per_million_usd: "1.5",
    ai_retention_days: "5",
  });
  assert.equal(parsed.globalEnabled, false);
  assert.equal(parsed.modelOverride, "custom");
  assert.equal(parsed.perCustomerDailyLimit, 100);
  assert.equal(parsed.inputCostPerMillionUsd, 0.25);
  assert.equal(parsed.outputCostPerMillionUsd, 1.5);
  assert.equal(parsed.retentionDays, 30);
});

test("estimateCostMicros converts tokens using per-million rates", () => {
  const micros = estimateCostMicros(120, 80, {
    inputCostPerMillionUsd: 0.15,
    outputCostPerMillionUsd: 0.6,
  });
  assert.equal(micros, 66);
});

/* -------------------------------------------------------------------------- */
/* Provider adapter                                                           */
/* -------------------------------------------------------------------------- */

test("OpenAI adapter: mocked success validates content, usage and strict schema", async () => {
  const { client, calls } = makeClient(() => ({
    choices: [{ message: { content: JSON.stringify(VALID_CONTENT) } }],
    usage: { prompt_tokens: 120, completion_tokens: 45 },
    model: "provider-model-1",
  }));
  const provider = createOpenAIProvider(envWithKey(), { client });
  const response = await provider.generate({
    systemPrompt: "system instructions",
    userPrompt: "non-clinical answers",
    model: "resolved-model",
    maxOutputTokens: 800,
    timeoutMs: 5000,
  });

  assert.equal(response.provider, "openai");
  assert.equal(response.model, "provider-model-1");
  assert.equal(response.inputTokens, 120);
  assert.equal(response.outputTokens, 45);
  assert.equal(response.content.title, VALID_CONTENT.title);
  assert.equal(response.content.disclaimer, CANONICAL_DISCLAIMER);
  assert.ok(response.latencyMs >= 0);

  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.equal(call.body.model, "resolved-model");
  assert.equal(call.body.max_completion_tokens, 800);
  const responseFormat = call.body.response_format as {
    type: string;
    json_schema: { strict: boolean; schema: Record<string, unknown> };
  };
  assert.equal(responseFormat.type, "json_schema");
  assert.equal(responseFormat.json_schema.strict, true);
  assert.equal(call.options?.timeout, 5000);
  assert.equal(call.options?.maxRetries, 0);

  // Wire schema keeps object shape but strips keywords strict mode rejects.
  const schemaText = JSON.stringify(responseFormat.json_schema.schema);
  for (const keyword of ["$schema", "minLength", "maxLength", "format", "minimum", "maximum"]) {
    assert.ok(!schemaText.includes(`"${keyword}"`), `${keyword} should be stripped`);
  }
  assert.ok(Array.isArray(responseFormat.json_schema.schema.required));
  assert.ok(
    (responseFormat.json_schema.schema.required as string[]).includes("title")
  );
});

test("OpenAI adapter: accepts fenced JSON from compatible providers", async () => {
  const { client } = makeClient(() => ({
    choices: [
      {
        message: {
          content: "```json\n" + JSON.stringify(VALID_CONTENT) + "\n```",
        },
      },
    ],
    usage: { prompt_tokens: 1, completion_tokens: 2 },
  }));
  const provider = createOpenAIProvider(envWithKey(), { client });
  const response = await provider.generate({
    systemPrompt: "s",
    userPrompt: "u",
    model: "m",
    maxOutputTokens: 500,
    timeoutMs: 2000,
  });
  assert.equal(response.content.title, VALID_CONTENT.title);
});

test("OpenAI adapter: malformed JSON and schema-invalid output are invalid_response", async () => {
  for (const content of ["not json at all", JSON.stringify({ title: "Only title" }), ""]) {
    const { client } = makeClient(() => ({
      choices: [{ message: { content } }],
    }));
    const provider = createOpenAIProvider(envWithKey(), { client });
    await assert.rejects(
      provider.generate({
        systemPrompt: "s",
        userPrompt: "u",
        model: "m",
        maxOutputTokens: 500,
        timeoutMs: 2000,
      }),
      (error: unknown) => {
        assert.ok(error instanceof AIProviderError);
        assert.equal(error.code, "invalid_response");
        assert.equal(error.retryable, true);
        return true;
      }
    );
  }
});

test("OpenAI adapter: refusal, empty response, and missing key are normalized", async () => {
  const refusal = makeClient(() => ({
    choices: [{ message: { refusal: "I cannot help with that." } }],
  }));
  await assert.rejects(
    createOpenAIProvider(envWithKey(), { client: refusal.client }).generate({
      systemPrompt: "s",
      userPrompt: "u",
      model: "m",
      maxOutputTokens: 500,
      timeoutMs: 2000,
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIProviderError);
      assert.equal(error.code, "refused");
      assert.equal(error.retryable, false);
      return true;
    }
  );

  const empty = makeClient(() => ({ choices: [] }));
  await assert.rejects(
    createOpenAIProvider(envWithKey(), { client: empty.client }).generate({
      systemPrompt: "s",
      userPrompt: "u",
      model: "m",
      maxOutputTokens: 500,
      timeoutMs: 2000,
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIProviderError);
      assert.equal(error.code, "invalid_response");
      return true;
    }
  );

  let called = false;
  const notConfigured = createOpenAIProvider(readAIEnv({}), {
    client: {
      chat: {
        completions: {
          create: async () => {
            called = true;
            return {};
          },
        },
      },
    },
  });
  await assert.rejects(
    notConfigured.generate({
      systemPrompt: "s",
      userPrompt: "u",
      model: "m",
      maxOutputTokens: 500,
      timeoutMs: 2000,
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIProviderError);
      assert.equal(error.code, "not_configured");
      return true;
    }
  );
  assert.equal(called, false);
});

test("OpenAI adapter: auth, timeout, quota, rate-limit and outage errors are classified", async () => {
  const cases: Array<{
    thrown: Record<string, unknown> | Error;
    code: string;
    retryable: boolean;
  }> = [
    {
      thrown: { name: "AuthenticationError", status: 401, message: "Incorrect API key provided sk-secret" },
      code: "auth",
      retryable: false,
    },
    {
      thrown: { name: "APIConnectionTimeoutError", message: "Request timed out" },
      code: "timeout",
      retryable: true,
    },
    {
      thrown: { status: 408, message: "timeout" },
      code: "timeout",
      retryable: true,
    },
    {
      thrown: {
        name: "RateLimitError",
        status: 429,
        code: "insufficient_quota",
        message: "You exceeded your current quota",
      },
      code: "quota",
      retryable: false,
    },
    {
      thrown: { name: "RateLimitError", status: 429, message: "Rate limit reached" },
      code: "rate_limited",
      retryable: true,
    },
    {
      thrown: { name: "InternalServerError", status: 503, message: "Service unavailable" },
      code: "unavailable",
      retryable: true,
    },
    {
      thrown: new Error("secret upstream payload"),
      code: "unknown",
      retryable: false,
    },
  ];

  for (const entry of cases) {
    const { client } = makeClient(() => {
      throw entry.thrown;
    });
    const provider = createOpenAIProvider(envWithKey(), { client });
    await assert.rejects(
      provider.generate({
        systemPrompt: "s",
        userPrompt: "u",
        model: "m",
        maxOutputTokens: 500,
        timeoutMs: 2000,
      }),
      (error: unknown) => {
        assert.ok(error instanceof AIProviderError);
        assert.equal(error.code, entry.code);
        assert.equal(error.retryable, entry.retryable);
        assert.ok(!error.message.includes("sk-secret"));
        assert.ok(!error.message.includes("secret upstream payload"));
        return true;
      }
    );
  }
});

test("sanitizeStrictJsonSchema strips unsupported keywords recursively", () => {
  const cleaned = sanitizeStrictJsonSchema({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "object",
    properties: {
      title: { type: "string", minLength: 2, format: "email" },
      items: {
        type: "array",
        minItems: 1,
        items: { type: "string", pattern: "^[a-z]+$" },
      },
    },
    required: ["title", "items"],
  }) as Record<string, unknown>;
  const text = JSON.stringify(cleaned);
  for (const keyword of ["$schema", "minLength", "format", "minItems", "pattern"]) {
    assert.ok(!text.includes(`"${keyword}"`));
  }
  assert.deepEqual(cleaned.required, ["title", "items"]);
});

/* -------------------------------------------------------------------------- */
/* Safety layer                                                               */
/* -------------------------------------------------------------------------- */

test("pre-generation safety: allows non-clinical selections", () => {
  const decision = assessAnswersSafety(SAFE_ANSWERS, {
    requiresProfessional: false,
    safetyMode: "STANDARD",
    enabled: true,
  });
  assert.equal(decision.action, "allow");
});

test("pre-generation safety: refers clinical screen, emergency, medication and clinical conditions", () => {
  const config = { requiresProfessional: false, safetyMode: "STRICT", enabled: true };

  const screen = assessAnswersSafety(
    {
      clinical_screen: ["I have a medical condition or follow a clinically prescribed diet"],
    },
    config
  );
  assert.equal(screen.action, "refer");
  assert.equal(screen.code, "CLINICAL_SCREEN");

  const emergency = assessAnswersSafety(
    { ...SAFE_ANSWERS, additional_context: "I have chest pain and shortness of breath" },
    config
  );
  assert.equal(emergency.action, "refer");
  assert.equal(emergency.code, "EMERGENCY_SYMPTOMS");

  const clinical = assessAnswersSafety(
    { ...SAFE_ANSWERS, additional_context: "Please prescribe metformin 500 mg for my diabetes" },
    config
  );
  assert.equal(clinical.action, "refer");
  assert.equal(clinical.code, "CLINICAL_REQUEST");

  const pregnancy = assessAnswersSafety(
    { ...SAFE_ANSWERS, additional_context: "I am pregnant and need diet advice" },
    config
  );
  assert.equal(pregnancy.action, "refer");
  assert.equal(pregnancy.code, "CLINICAL_REQUEST");

  const professional = assessAnswersSafety(SAFE_ANSWERS, {
    requiresProfessional: true,
    safetyMode: "STRICT",
    enabled: false,
  });
  assert.equal(professional.action, "refer");
  assert.equal(professional.code, "PROFESSIONAL_REQUIRED");

  const disabled = assessAnswersSafety(SAFE_ANSWERS, {
    requiresProfessional: false,
    safetyMode: "STANDARD",
    enabled: false,
  });
  assert.equal(disabled.action, "refer");
  assert.equal(disabled.code, "CONFIG_DISABLED");
});

test("post-generation safety: allows scope limitations and professional deferrals", () => {
  const safe = validateGeneratedContent(VALID_CONTENT, { safetyMode: "STANDARD" });
  assert.equal(safe.safe, true, safe.flags.join(","));

  const conditional = {
    ...VALID_CONTENT,
    recommendations: [
      "If you have a medical condition, are pregnant, or need a therapeutic diet, consult a qualified professional before making dietary changes.",
    ],
  };
  const conditionalCheck = validateGeneratedContent(conditional, { safetyMode: "STRICT" });
  assert.equal(conditionalCheck.safe, true, conditionalCheck.flags.join(","));
});

test("post-generation safety: blocks doses, drug names, diagnoses and disease diets", () => {
  const cases: Array<[string, Partial<ResultContent>]> = [
    [
      "DOSAGE",
      { recommendations: ["Take metformin 500 mg twice daily."] },
    ],
    [
      "DIAGNOSIS",
      { summary: "You have diabetes and this means you have a metabolic disease." },
    ],
    [
      "DISEASE_DIET",
      { practicalSteps: ["Follow a diabetic diet meal plan every day."] },
    ],
    [
      "DRUG_NAME",
      { recommendations: ["Take metformin and consult a doctor."] },
    ],
    [
      "CALORIE_TARGET",
      { recommendations: ["Aim for a 1200 kcal daily intake."] },
    ],
  ];

  for (const [expectedFlag, patch] of cases) {
    const result = validateGeneratedContent(
      { ...VALID_CONTENT, ...patch },
      { safetyMode: "STANDARD" }
    );
    assert.equal(result.safe, false, `${expectedFlag} should be unsafe`);
    assert.ok(
      result.flags.includes(expectedFlag),
      `expected ${expectedFlag}, got ${result.flags.join(",")}`
    );
  }
});

test("post-generation safety: STRICT mode blocks weight-loss framing and calorie deficits", () => {
  const content: ResultContent = {
    ...VALID_CONTENT,
    title: "Weight loss guidance",
    summary: "Follow this plan for weight loss and a calorie deficit.",
  };
  const standard = validateGeneratedContent(content, { safetyMode: "STANDARD" });
  assert.equal(standard.safe, true, standard.flags.join(","));

  const strict = validateGeneratedContent(content, { safetyMode: "STRICT" });
  assert.equal(strict.safe, false);
  assert.ok(strict.flags.includes("STRICT_MODE_TOPIC"));
});

/* -------------------------------------------------------------------------- */
/* General Guidance templates                                                 */
/* -------------------------------------------------------------------------- */

test("General Guidance is deterministic, labelled correctly and safe for default configs", () => {
  const service = { id: "svc-1", slug: "nutrition-lifestyle", title: "Nutrition & Lifestyle" };
  const defaults = defaultServiceConfig(service);
  const questions = parseQuestions(defaults.questionnaire.questionsJson);
  assert.ok(questions);
  assert.equal(defaults.enabled, true);
  assert.equal(defaults.requiresProfessional, false);
  assert.equal(defaults.safetyMode, "STANDARD");

  const content = buildGeneralGuidance({
    templateJson: defaults.generalTemplateJson,
    serviceTitle: service.title,
    deliverable: defaults.deliverable,
    questions: questions!,
    answers: SAFE_ANSWERS,
  });
  assert.ok(content.title.includes("Nutrition & Lifestyle"));
  assert.equal(content.disclaimer, CANONICAL_DISCLAIMER);
  assert.ok(content.sections.some((s) => s.heading === "Based on your selected preferences"));
  assert.ok(!/AI[- ]generated/i.test(JSON.stringify(content)));
  const safety = validateGeneratedContent(content, { safetyMode: defaults.safetyMode });
  assert.equal(safety.safe, true, safety.flags.join(","));
});

test("Weight Management defaults are STRICT and weight-loss wording in templates is withheld", () => {
  const service = { id: "svc-2", slug: "weight-management", title: "Weight Management" };
  const defaults = defaultServiceConfig(service);
  assert.equal(defaults.enabled, true);
  assert.equal(defaults.safetyMode, "STRICT");
  assert.equal(defaults.requiresProfessional, false);

  const questions = parseQuestions(defaults.questionnaire.questionsJson)!;
  const safeContent = buildGeneralGuidance({
    templateJson: defaults.generalTemplateJson,
    serviceTitle: service.title,
    deliverable: defaults.deliverable,
    questions,
    answers: SAFE_ANSWERS,
  });
  const safe = validateGeneratedContent(safeContent, { safetyMode: "STRICT" });
  assert.equal(safe.safe, true, safe.flags.join(","));

  const unsafeTemplate = JSON.stringify({
    ...safeContent,
    title: "Weight loss plan",
  });
  const unsafeContent = buildGeneralGuidance({
    templateJson: unsafeTemplate,
    serviceTitle: service.title,
    deliverable: defaults.deliverable,
    questions,
    answers: SAFE_ANSWERS,
  });
  const flagged = validateGeneratedContent(unsafeContent, { safetyMode: "STRICT" });
  assert.equal(flagged.safe, false);
  assert.ok(flagged.flags.includes("STRICT_MODE_TOPIC"));
});

test("clinical services and GLP-1 program stay gated behind professional involvement", () => {
  for (const slug of [
    "peptides-longevity",
    "mens-wellness",
    "womens-wellness",
    "hair-wellness",
    "skincare-aesthetics",
  ]) {
    const defaults = defaultServiceConfig({ id: `svc-${slug}`, slug, title: slug });
    assert.equal(defaults.enabled, false, slug);
    assert.equal(defaults.requiresProfessional, true, slug);
    assert.equal(defaults.autoGrantItemTypes, "", slug);
  }

  const gatedProgram = defaultProgramConfig(
    {
      id: "prog-glp1",
      slug: "guided-glp1-program",
      title: "Comprehensive GLP-1 Care Protocol",
      serviceId: "svc-2",
    },
    "weight-management"
  );
  assert.equal(gatedProgram.enabled, false);
  assert.equal(gatedProgram.requiresProfessional, true);

  const coaching = defaultProgramConfig(
    {
      id: "prog-coaching",
      slug: "metabolic-nutrition-coaching",
      title: "Metabolic Nutrition & Lifestyle Coaching",
      serviceId: "svc-2",
    },
    "weight-management"
  );
  assert.equal(coaching.enabled, true);
  assert.equal(coaching.requiresProfessional, false);
  assert.equal(coaching.safetyMode, "STRICT");
});

test("referral content preserves the purchase and never gives clinical advice", () => {
  const referral = buildReferralContent({
    serviceTitle: "Weight Management",
    message: "This request requires a qualified professional.",
  });
  assert.equal(referral.title, "Professional Referral");
  assert.equal(referral.disclaimer, CANONICAL_DISCLAIMER);
  assert.match(referral.summary, /qualified professional/i);
  assert.ok(referral.limitations.some((line) => /order and payment status are unaffected/i.test(line)));
  const safety = validateGeneratedContent(referral, { safetyMode: "STRICT" });
  assert.equal(safety.safe, true, safety.flags.join(","));
});
