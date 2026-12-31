import OpenAI from "openai";
import {
  makeAllPropertiesRequired,
  resultContentSchema,
  structuredOutputJsonSchema,
  type ResultContent,
} from "./schemas";
import { readAIEnv, type AIEnvConfig } from "./settings";
import { CANONICAL_DISCLAIMER } from "./types";

/**
 * Provider abstraction for the AI engine.
 *
 * Everything above this file speaks in `GuidanceProviderRequest` /
 * `GuidanceProviderResponse`. Adding or changing a provider only touches this
 * adapter — the application workflow, database records and UI stay unchanged.
 */

export type AIProviderErrorCode =
  | "auth"
  | "quota"
  | "rate_limited"
  | "timeout"
  | "unavailable"
  | "invalid_request"
  | "invalid_response"
  | "refused"
  | "not_configured"
  | "unknown";

export class AIProviderError extends Error {
  readonly code: AIProviderErrorCode;
  readonly retryable: boolean;

  constructor(code: AIProviderErrorCode, message?: string) {
    super(message || code);
    this.name = "AIProviderError";
    this.code = code;
    this.retryable =
      code === "rate_limited" ||
      code === "timeout" ||
      code === "unavailable" ||
      code === "invalid_response";
  }
}

export interface GuidanceProviderRequest {
  systemPrompt: string;
  userPrompt: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface GuidanceProviderResponse {
  content: ResultContent;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface GuidanceProvider {
  id: string;
  label: string;
  generate(request: GuidanceProviderRequest): Promise<GuidanceProviderResponse>;
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  // Some compatible providers wrap JSON in markdown fences despite json mode.
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    // Last resort: locate the outermost object.
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Response was not valid JSON");
  }
}

function normalizeError(error: unknown): AIProviderError {
  if (error instanceof AIProviderError) return error;
  const details = error as {
    name?: string;
    code?: string;
    status?: number;
    message?: string;
  };
  const name = details?.name || "";
  const message = details?.message || "";
  const status = typeof details?.status === "number" ? details.status : undefined;

  if (
    name === "APIConnectionTimeoutError" ||
    name === "AbortError" ||
    name === "TimeoutError" ||
    status === 408
  ) {
    return new AIProviderError("timeout", "Provider request timed out");
  }
  if (
    name === "LengthFinishReasonError" ||
    name === "ContentFilterFinishReasonError" ||
    name === "APIUserAbortError"
  ) {
    return new AIProviderError("invalid_response", "Provider returned an incomplete response");
  }
  if (name === "AuthenticationError" || name === "PermissionDeniedError" || status === 401 || status === 403) {
    return new AIProviderError("auth", "Provider rejected the configured credentials");
  }
  if (name === "RateLimitError" || status === 429) {
    if (
      details?.code === "insufficient_quota" ||
      /quota|billing|credit|exceeded your current quota|insufficient funds/i.test(message)
    ) {
      return new AIProviderError("quota", "Provider quota exhausted");
    }
    return new AIProviderError("rate_limited", "Provider rate limit reached");
  }
  if (name === "APIConnectionError") {
    return new AIProviderError("unavailable", "Provider connection failed");
  }
  if (name === "InternalServerError" || (status !== undefined && status >= 500)) {
    return new AIProviderError("unavailable", "Provider temporarily unavailable");
  }
  if (name === "BadRequestError" || name === "NotFoundError" || name === "UnprocessableEntityError") {
    return new AIProviderError("invalid_request", "Provider rejected the request");
  }
  return new AIProviderError("unknown", "Provider request failed");
}

const UNSUPPORTED_SCHEMA_KEYWORDS = new Set([
  "$schema",
  "minLength",
  "maxLength",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minProperties",
  "maxProperties",
  "default",
  "examples",
]);

/**
 * OpenAI structured outputs reject several JSON Schema validation keywords.
 * We strip them for the wire schema and still enforce every bound with Zod
 * when the response comes back.
 */
export function sanitizeStrictJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitizeStrictJsonSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === "properties" || key === "$defs" || key === "definitions") {
      const mapped: Record<string, unknown> = {};
      if (value && typeof value === "object" && !Array.isArray(value)) {
        for (const [prop, propSchema] of Object.entries(value as Record<string, unknown>)) {
          mapped[prop] = sanitizeStrictJsonSchema(propSchema);
        }
      }
      out[key] = mapped;
      continue;
    }
    if (key === "required" || key === "enum" || key === "type") {
      out[key] = value;
      continue;
    }
    if (UNSUPPORTED_SCHEMA_KEYWORDS.has(key)) continue;
    out[key] = sanitizeStrictJsonSchema(value);
  }
  return out;
}

const outputSchema = sanitizeStrictJsonSchema(
  makeAllPropertiesRequired(structuredOutputJsonSchema)
) as Record<string, unknown>;

export interface OpenAIClientLike {
  chat: {
    completions: {
      create: (
        body: Record<string, unknown>,
        options?: { timeout?: number; maxRetries?: number }
      ) => Promise<{
        choices?: Array<{
          message?: { content?: string | null; refusal?: string | null } | null;
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
        model?: string;
      }>;
    };
  };
}

export interface OpenAIProviderDeps {
  /** Injectable OpenAI-compatible client (used by tests). */
  client?: OpenAIClientLike;
  /** Injectable fetch-free client factory (used by tests). */
  createClient?: (options: {
    apiKey: string;
    baseURL?: string;
    timeout: number;
    maxRetries: number;
  }) => OpenAIClientLike;
}

/** Official OpenAI SDK adapter (server-side only). */
export function createOpenAIProvider(
  env: AIEnvConfig = readAIEnv(),
  deps: OpenAIProviderDeps = {}
): GuidanceProvider {
  return {
    id: "openai",
    label: "OpenAI",
    async generate(request: GuidanceProviderRequest): Promise<GuidanceProviderResponse> {
      if (!env.apiKey) {
        throw new AIProviderError("not_configured", "OPENAI_API_KEY is not configured");
      }
      const startedAt = Date.now();
      const clientOptions = {
        apiKey: env.apiKey,
        ...(env.baseUrl ? { baseURL: env.baseUrl } : {}),
        timeout: request.timeoutMs,
        maxRetries: 0,
      };
      const client: OpenAIClientLike =
        deps.client ??
        (deps.createClient
          ? deps.createClient(clientOptions)
          : (new OpenAI(clientOptions) as unknown as OpenAIClientLike));

      try {
        const response = await client.chat.completions.create(
          {
            model: request.model,
            messages: [
              { role: "system", content: request.systemPrompt },
              { role: "user", content: request.userPrompt },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "suzzmed_general_wellness_guidance",
                strict: true,
                schema: outputSchema,
              },
            },
            max_completion_tokens: request.maxOutputTokens,
          },
          { timeout: request.timeoutMs, maxRetries: 0 }
        );

        const choice = response.choices?.[0];
        const message = choice?.message;
        if (!message) throw new AIProviderError("invalid_response", "Empty provider response");
        if (message.refusal) {
          throw new AIProviderError("refused", "Model declined to answer");
        }
        const rawText = typeof message.content === "string" ? message.content : "";
        if (!rawText.trim()) {
          throw new AIProviderError("invalid_response", "Empty model content");
        }

        let parsedJson: unknown;
        try {
          parsedJson = extractJsonObject(rawText);
        } catch {
          throw new AIProviderError("invalid_response", "Malformed JSON response");
        }
        const parsed = resultContentSchema.safeParse(parsedJson);
        if (!parsed.success) {
          throw new AIProviderError("invalid_response", "Response failed schema validation");
        }

        const inputTokens = response.usage?.prompt_tokens ?? 0;
        const outputTokens = response.usage?.completion_tokens ?? 0;
        return {
          content: { ...parsed.data, disclaimer: CANONICAL_DISCLAIMER },
          provider: "openai",
          model: response.model || request.model,
          inputTokens,
          outputTokens,
          latencyMs: Date.now() - startedAt,
        };
      } catch (error) {
        throw normalizeError(error);
      }
    },
  };
}
