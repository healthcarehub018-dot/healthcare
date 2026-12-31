import { z } from "zod";
import { prisma } from "@/lib/db";

/**
 * AI engine configuration.
 *
 * The API key is read ONLY from server environment variables (never stored in
 * the database, never returned to the browser, never logged). Non-secret
 * engine preferences live in the existing SiteSetting table under `ai_*`.
 */

export const AI_SETTING_PREFIX = "ai_";

/**
 * Single fallback model used only when OPENAI_MODEL is not set. Changing the
 * model anywhere else in the codebase is never required: set OPENAI_MODEL or
 * the admin model override instead.
 */
export const FALLBACK_OPENAI_MODEL = "gpt-4o-mini";

export interface AIEnvConfig {
  apiKey: string | null;
  model: string;
  /** True when the model came from the single fallback constant. */
  usingFallbackModel: boolean;
  baseUrl: string | null;
  timeoutMs: number;
  maxOutputTokens: number;
}

export function readAIEnv(env: Record<string, string | undefined> = process.env): AIEnvConfig {
  const apiKey = env.OPENAI_API_KEY?.trim() || null;
  const requestedModel = env.OPENAI_MODEL?.trim() || null;
  const baseUrl = env.OPENAI_BASE_URL?.trim() || null;
  const timeoutRaw = Number.parseInt(env.OPENAI_TIMEOUT_MS ?? "", 10);
  const timeoutMs = Number.isFinite(timeoutRaw)
    ? Math.min(Math.max(timeoutRaw, 2000), 60000)
    : 15000;
  const tokensRaw = Number.parseInt(env.OPENAI_MAX_OUTPUT_TOKENS ?? "", 10);
  const maxOutputTokens = Number.isFinite(tokensRaw)
    ? Math.min(Math.max(tokensRaw, 256), 4000)
    : 1600;

  return {
    apiKey,
    model: requestedModel || FALLBACK_OPENAI_MODEL,
    usingFallbackModel: !requestedModel,
    baseUrl,
    timeoutMs,
    maxOutputTokens,
  };
}

export interface AIEngineSettings {
  /** Global kill switch for real AI calls. General Guidance still works. */
  globalEnabled: boolean;
  /** Optional admin model override; falls back to OPENAI_MODEL / default. */
  modelOverride: string | null;
  perCustomerDailyLimit: number;
  inputCostPerMillionUsd: number;
  outputCostPerMillionUsd: number;
  retentionDays: number;
}

export const DEFAULT_AI_ENGINE_SETTINGS: AIEngineSettings = {
  globalEnabled: true,
  modelOverride: null,
  perCustomerDailyLimit: 10,
  inputCostPerMillionUsd: 0.15,
  outputCostPerMillionUsd: 0.6,
  retentionDays: 365,
};

function readNumber(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

export function parseAIEngineSettings(
  map: Record<string, string>
): AIEngineSettings {
  const read = (key: string) => map[`${AI_SETTING_PREFIX}${key}`];
  const globalRaw = read("global_enabled");
  const override = read("model_override")?.trim();
  return {
    globalEnabled:
      globalRaw === undefined
        ? DEFAULT_AI_ENGINE_SETTINGS.globalEnabled
        : globalRaw === "true",
    modelOverride: override ? override.slice(0, 120) : null,
    perCustomerDailyLimit: Math.round(
      readNumber(
        read("per_customer_daily_limit"),
        DEFAULT_AI_ENGINE_SETTINGS.perCustomerDailyLimit,
        1,
        100
      )
    ),
    inputCostPerMillionUsd: readNumber(
      read("input_cost_per_million_usd"),
      DEFAULT_AI_ENGINE_SETTINGS.inputCostPerMillionUsd,
      0,
      1000
    ),
    outputCostPerMillionUsd: readNumber(
      read("output_cost_per_million_usd"),
      DEFAULT_AI_ENGINE_SETTINGS.outputCostPerMillionUsd,
      0,
      1000
    ),
    retentionDays: Math.round(
      readNumber(
        read("retention_days"),
        DEFAULT_AI_ENGINE_SETTINGS.retentionDays,
        30,
        3650
      )
    ),
  };
}

export async function getAIEngineSettings(): Promise<AIEngineSettings> {
  try {
    const rows = await prisma.siteSetting.findMany({
      where: { key: { startsWith: AI_SETTING_PREFIX } },
    });
    const map: Record<string, string> = {};
    for (const row of rows) map[row.key] = row.value;
    return parseAIEngineSettings(map);
  } catch {
    return DEFAULT_AI_ENGINE_SETTINGS;
  }
}

export const adminAISettingsSchema = z.object({
  globalEnabled: z.boolean(),
  modelOverride: z.string().trim().max(120),
  perCustomerDailyLimit: z.number().int().min(1).max(100),
  inputCostPerMillionUsd: z.number().min(0).max(1000),
  outputCostPerMillionUsd: z.number().min(0).max(1000),
  retentionDays: z.number().int().min(30).max(3650),
});
export type AdminAISettingsInput = z.infer<typeof adminAISettingsSchema>;

export interface ResolvedAIMode {
  /** live = real AI calls allowed; general = general guidance only. */
  mode: "live" | "general";
  reason:
    | "ready"
    | "missing_api_key"
    | "global_disabled";
  model: string;
  usingFallbackModel: boolean;
  provider: "openai";
}

export function resolveAIMode(
  env: AIEnvConfig,
  settings: Pick<AIEngineSettings, "globalEnabled" | "modelOverride">
): ResolvedAIMode {
  const model = settings.modelOverride || env.model;
  if (!env.apiKey) {
    return {
      mode: "general",
      reason: "missing_api_key",
      model,
      usingFallbackModel: !settings.modelOverride && env.usingFallbackModel,
      provider: "openai",
    };
  }
  if (!settings.globalEnabled) {
    return {
      mode: "general",
      reason: "global_disabled",
      model,
      usingFallbackModel: !settings.modelOverride && env.usingFallbackModel,
      provider: "openai",
    };
  }
  return {
    mode: "live",
    reason: "ready",
    model,
    usingFallbackModel: !settings.modelOverride && env.usingFallbackModel,
    provider: "openai",
  };
}

export function estimateCostMicros(
  inputTokens: number,
  outputTokens: number,
  settings: Pick<AIEngineSettings, "inputCostPerMillionUsd" | "outputCostPerMillionUsd">
): number {
  // micro-USD = tokens / 1e6 * USD-per-million * 1e6 = tokens * USD-per-million
  const input = Math.max(0, inputTokens) * settings.inputCostPerMillionUsd;
  const output = Math.max(0, outputTokens) * settings.outputCostPerMillionUsd;
  return Math.round(input + output);
}
