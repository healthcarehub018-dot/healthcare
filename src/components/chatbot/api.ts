import type {
  ChatTurn,
  LeadSubmission,
  PublicChatbotConfig,
  RetrievedSource,
  ReplyMode,
  StreamEvent,
} from "@/lib/chatbot/types";

/** Client-side transport for the chat API. No secrets ever reach this layer. */

export class ChatApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfterSec?: number;

  constructor(code: string, message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.name = "ChatApiError";
    this.code = code;
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export async function fetchChatbotConfig(): Promise<PublicChatbotConfig> {
  const response = await fetch("/api/chat", {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ChatApiError("config_error", "The assistant is unavailable right now.", response.status);
  }
  return (await response.json()) as PublicChatbotConfig;
}

export interface StreamResult {
  mode: ReplyMode;
  sources: RetrievedSource[];
  suggestions: string[];
  offerLead: boolean;
}

export interface StreamChatOptions {
  messages: ChatTurn[];
  signal: AbortSignal;
  onDelta: (text: string) => void;
}

async function readError(response: Response): Promise<ChatApiError> {
  let code = "request_failed";
  let message = "Something went wrong. Please try again.";
  let retryAfterSec: number | undefined;
  try {
    const payload = (await response.json()) as {
      error?: { code?: string; message?: string; retryAfterSec?: number };
    };
    if (payload.error?.code) code = payload.error.code;
    if (payload.error?.message) message = payload.error.message;
    if (typeof payload.error?.retryAfterSec === "number") {
      retryAfterSec = payload.error.retryAfterSec;
    }
  } catch {
    /* non-JSON error body */
  }
  return new ChatApiError(code, message, response.status, retryAfterSec);
}

/**
 * Streams one assistant turn. Returns final metadata once the stream ends.
 * Throws ChatApiError on HTTP errors / stream errors; aborted requests throw
 * a DOMException named AbortError (handled by the caller).
 */
export async function streamChat(options: StreamChatOptions): Promise<StreamResult> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: options.messages, stream: true }),
    signal: options.signal,
    cache: "no-store",
  });

  if (!response.ok) {
    throw await readError(response);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new ChatApiError("stream_unsupported", "Something went wrong. Please try again.", 500);
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let final: StreamResult | null = null;

  const processLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    let event: StreamEvent;
    try {
      event = JSON.parse(payload) as StreamEvent;
    } catch {
      return;
    }
    if (event.type === "delta") {
      options.onDelta(event.text);
    } else if (event.type === "final") {
      final = {
        mode: event.mode,
        sources: event.sources,
        suggestions: event.suggestions,
        offerLead: event.offerLead,
      };
    } else if (event.type === "error") {
      throw new ChatApiError(event.code, event.message, 502);
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const part of parts) {
        for (const line of part.split("\n")) {
          processLine(line);
        }
      }
    }
    if (buffer.trim()) {
      for (const line of buffer.split("\n")) {
        processLine(line);
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* already closed */
    }
  }

  if (!final) {
    throw new ChatApiError("stream_incomplete", "The response was interrupted. Please try again.", 502);
  }
  return final;
}

export interface LeadResponse {
  referenceCode?: string;
  duplicate?: boolean;
}

export async function submitLead(payload: LeadSubmission): Promise<LeadResponse> {
  const response = await fetch("/api/chat/lead", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  if (!response.ok) {
    throw await readError(response);
  }
  return (await response.json()) as LeadResponse;
}
