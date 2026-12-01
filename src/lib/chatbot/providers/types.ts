import type { ChatTurn, RetrievedSource } from "../types";

/**
 * Provider-independent chat contract.
 *
 * A provider adapter is the ONLY place that knows a vendor's API shape. The
 * chatbot, retrieval, safety and UI layers never change when the provider,
 * model or API key changes — they only read configuration.
 */

export interface ProviderUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface ProviderRequest {
  /** System/grounding prompt built by lib/chatbot/prompts.ts */
  systemPrompt: string;
  /** Conversation history (user + assistant turns only). */
  messages: ChatTurn[];
  /** Retrieved published content used for grounding / demo composition. */
  sources: RetrievedSource[];
  contextText: string;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Abort signal for request cancellation / timeouts. */
  signal?: AbortSignal;
}

export type ProviderFinishReason = "stop" | "length" | "error";

export interface ProviderResult {
  text: string;
  provider: string;
  model: string;
  finishReason: ProviderFinishReason;
  usage?: ProviderUsage;
}

export type ProviderStreamEvent =
  | { type: "delta"; text: string }
  | { type: "usage"; usage: ProviderUsage };

export type ProviderErrorCode =
  | "timeout"
  | "auth"
  | "rate_limited"
  | "invalid_request"
  | "unavailable"
  | "aborted"
  | "unknown";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;

  constructor(code: ProviderErrorCode, message?: string) {
    super(message || code);
    this.name = "ProviderError";
    this.code = code;
  }
}

export interface ChatProviderAdapter {
  /** Stable id referenced by AI_PROVIDER. */
  id: string;
  /** Human label for docs/admin display (never a secret). */
  label: string;
  supportsStreaming: boolean;
  generate(request: ProviderRequest): Promise<ProviderResult>;
  /** Optional streaming implementation. */
  stream?(request: ProviderRequest): AsyncGenerator<ProviderStreamEvent, void, void>;
}

/** Map any thrown value to a normalized provider error. */
export function normalizeProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  if (error instanceof Error && error.name === "AbortError") {
    return new ProviderError("aborted", "Request aborted");
  }
  return new ProviderError("unknown", error instanceof Error ? error.message : "Unknown provider error");
}
