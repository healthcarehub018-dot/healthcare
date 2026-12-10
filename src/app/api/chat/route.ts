import { NextRequest, NextResponse } from "next/server";
import { MAX_REQUEST_BYTES, validateChatRequest } from "@/lib/chatbot/schemas";
import { getChatbotSettings } from "@/lib/chatbot/settings";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";
import {
  getPublicChatbotConfig,
  prepareChatTurn,
} from "@/lib/chatbot/service";
import { normalizeProviderError } from "@/lib/chatbot/providers/types";
import type { StreamEvent } from "@/lib/chatbot/types";

export const dynamic = "force-dynamic";

const encoder = new TextEncoder();

function sse(event: StreamEvent): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
}

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  };
}

function jsonError(
  status: number,
  code: string,
  message: string,
  extra: Record<string, number | string> = {}
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...extra } },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

/** Uniform SSE body so the client has a single code path. */

export async function POST(request: NextRequest) {
  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      return jsonError(413, "payload_too_large", "That message is too long.");
    }

    const settings = await getChatbotSettings();
    if (!settings.enabled) {
      return jsonError(403, "chatbot_disabled", "The assistant is currently turned off.");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(400, "invalid_request", "Invalid request.");
    }

    const validation = validateChatRequest(body, settings.maxMessageLength);
    if (!validation.success) {
      return jsonError(400, "validation", validation.error);
    }

    const decision = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      limit: settings.rateLimitPerMinute,
      windowSec: 60,
      prefix: "rl_chat_",
    });
    if (!decision.allowed) {
      return jsonError(
        429,
        "rate_limited",
        `You're sending messages quickly. Please wait about ${decision.retryAfterSec} seconds and try again.`,
        { retryAfterSec: decision.retryAfterSec }
      );
    }

    const outcome = await prepareChatTurn({
      messages: validation.data.messages,
      settings,
    });

    if (outcome.kind === "error") {
      return jsonError(outcome.httpStatus, outcome.code, outcome.safeMessage);
    }

    if (outcome.kind === "reply") {
      const { reply } = outcome;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(sse({ type: "delta", text: reply.text }));
          controller.enqueue(
            sse({
              type: "final",
              mode: reply.mode,
              sources: reply.sources,
              suggestions: reply.suggestions,
              offerLead: reply.offerLead,
            })
          );
          controller.close();
        },
      });
      return new NextResponse(stream, {
        headers: { ...sseHeaders(), "Cache-Control": "no-store" },
      });
    }

    // --- Provider generation (streamed) -----------------------------------
    const { adapter, request: providerRequest, mode, suggestions, offerLead } = outcome;
    const abort = new AbortController();
    let clientGone = false;
    const onClientAbort = () => {
      clientGone = true;
      abort.abort();
    };
    request.signal.addEventListener("abort", onClientAbort, { once: true });
    const timeout = setTimeout(() => abort.abort(), providerRequest.timeoutMs);

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const emit = (event: StreamEvent) => controller.enqueue(sse(event));
        void (async () => {
          try {
            const req = { ...providerRequest, signal: abort.signal };
            if (adapter.supportsStreaming && adapter.stream) {
              for await (const event of adapter.stream(req)) {
                if (event.type === "delta") {
                  emit({ type: "delta", text: event.text });
                }
              }
            } else {
              const result = await adapter.generate(req);
              if (result.text) emit({ type: "delta", text: result.text });
            }
            emit({
              type: "final",
              mode,
              sources: providerRequest.sources,
              suggestions,
              offerLead,
            });
            controller.close();
          } catch (error) {
            const normalized = normalizeProviderError(error);
            const aborted = normalized.code === "aborted" || abort.signal.aborted;
            if (aborted && clientGone) {
              try {
                controller.close();
              } catch {
                /* already closed */
              }
              return;
            }
            const timedOut = aborted && !clientGone;
            console.error(`Chat provider error: ${normalized.code}`);
            try {
              emit({
                type: "error",
                code: timedOut ? "provider_timeout" : "provider_error",
                message: timedOut
                  ? "That took too long. Please try again."
                  : "Something went wrong. Please try again.",
              });
              controller.close();
            } catch {
              /* client disconnected */
            }
          } finally {
            clearTimeout(timeout);
            request.signal.removeEventListener("abort", onClientAbort);
          }
        })();
      },
      cancel() {
        clientGone = true;
        abort.abort();
        clearTimeout(timeout);
      },
    });

    return new NextResponse(stream, {
      headers: { ...sseHeaders(), "Cache-Control": "no-store" },
    });
  } catch (_error) {
    console.error("Chat request failed.");
    return jsonError(500, "server_error", "Something went wrong. Please try again.");
  }
}

/** Public widget configuration. Contains no secrets. */
export async function GET() {
  try {
    const config = await getPublicChatbotConfig();
    return NextResponse.json(config, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (_error) {
    console.error("Failed to load chatbot config.");
    return jsonError(500, "config_error", "The assistant is unavailable right now.");
  }
}
