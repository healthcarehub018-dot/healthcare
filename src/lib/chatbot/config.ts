/**
 * Validated, server-only AI environment configuration.
 *
 * Rules enforced here:
 *  - Secrets live only in server environment variables (never NEXT_PUBLIC_*).
 *  - Values are never echoed back to clients or logs; only variable *names*
 *    are reported as issues.
 *  - AI_ENABLED=false (or any missing/invalid value) safely disables real AI.
 */

export interface AIConfig {
  enabled: boolean;
  provider: string | null;
  /** Server-only credential. Never send to the client. */
  apiKey: string | null;
  model: string | null;
  baseUrl: string | null;
  maxOutputTokens: number;
  requestTimeoutMs: number;
}

export type AIConfigStatus = "ok" | "disabled" | "incomplete";

export interface AIConfigResult {
  status: AIConfigStatus;
  config: AIConfig;
  /** Environment variable NAMES only — never values. */
  issues: string[];
}

export type EnvironmentLike = Record<string, string | undefined>;

function readBool(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes";
}

function readInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): { value: number; issue: boolean } {
  if (value === undefined || value.trim() === "") {
    return { value: fallback, issue: false };
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return { value: fallback, issue: true };
  }
  return { value: parsed, issue: false };
}

function present(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Pure parser so it can be unit tested with fake environments.
 */
export function readAIConfig(env: EnvironmentLike): AIConfigResult {
  const issues: string[] = [];

  const enabled = readBool(env.AI_ENABLED);
  const provider = present(env.AI_PROVIDER);
  const apiKey = present(env.AI_API_KEY);
  const model = present(env.AI_MODEL);
  const baseUrl = present(env.AI_BASE_URL);

  const tokens = readInt(env.AI_MAX_OUTPUT_TOKENS, 700, 64, 4096);
  if (tokens.issue) issues.push("AI_MAX_OUTPUT_TOKENS");

  const timeout = readInt(env.AI_REQUEST_TIMEOUT, 20000, 2000, 120000);
  if (timeout.issue) issues.push("AI_REQUEST_TIMEOUT");

  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        issues.push("AI_BASE_URL");
      }
    } catch {
      issues.push("AI_BASE_URL");
    }
  }

  const config: AIConfig = {
    enabled,
    provider,
    apiKey,
    model,
    baseUrl,
    maxOutputTokens: tokens.value,
    requestTimeoutMs: timeout.value,
  };

  if (!enabled) {
    // Real AI is off. Nothing else matters — never break the website over
    // settings that are deliberately unused.
    return { status: "disabled", config, issues: [] };
  }

  if (!provider) issues.push("AI_PROVIDER");
  if (!apiKey) issues.push("AI_API_KEY");
  if (!model) issues.push("AI_MODEL");

  if (issues.length > 0) {
    // AI_ENABLED=true but the configuration is incomplete: report a clear,
    // value-free problem so the API can answer with a safe error.
    return { status: "incomplete", config, issues };
  }

  return { status: "ok", config, issues: [] };
}

let cached: AIConfigResult | null = null;

/** Memoized read of the real process environment. */
export function getAIConfig(): AIConfigResult {
  if (!cached) {
    cached = readAIConfig(process.env);
  }
  return cached;
}

/** Test helper — resets the process-level cache. */
export function resetAIConfigCache(): void {
  cached = null;
}
