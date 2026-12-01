import { NO_INFO_REPLY } from "../safety";
import type {
  ChatProviderAdapter,
  ProviderRequest,
  ProviderResult,
  ProviderStreamEvent,
} from "./types";

/**
 * Built-in demo provider.
 *
 * It performs NO network calls and needs no credentials. Answers are composed
 * exclusively from content retrieved from the website's published records,
 * and the API always labels these replies as `mode: "demo"` so they are never
 * presented as real AI-generated output.
 */

const PROVIDER_ID = "mock";
const PROVIDER_LABEL = "Built-in demo (no AI provider)";

function chunkText(text: string, wordsPerChunk: number): string[] {
  const words = text.split(/(\s+)/);
  const chunks: string[] = [];
  let current = "";
  let wordCount = 0;
  for (const piece of words) {
    current += piece;
    if (!/^\s+$/.test(piece)) wordCount += 1;
    if (wordCount >= wordsPerChunk) {
      chunks.push(current);
      current = "";
      wordCount = 0;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function composeAnswer(request: ProviderRequest): string {
  const sources = request.sources;
  if (sources.length === 0) return NO_INFO_REPLY;

  const [primary, ...rest] = sources;

  const lines: string[] = [];
  lines.push(`Here's what our website says about that:\n`);
  lines.push(`**${primary.title}**`);
  if (primary.snippet) {
    lines.push("");
    lines.push(primary.snippet);
  }
  lines.push("");
  lines.push(`[Read more on the website](${primary.url})`);

  if (rest.length > 0) {
    lines.push("");
    lines.push("**You may also find useful:**");
    for (const source of rest.slice(0, 2)) {
      lines.push(`- [${source.title}](${source.url})`);
    }
  }

  return lines.join("\n");
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true }
    );
  });
}

export const mockProvider: ChatProviderAdapter = {
  id: PROVIDER_ID,
  label: PROVIDER_LABEL,
  supportsStreaming: true,

  async generate(request: ProviderRequest): Promise<ProviderResult> {
    const text = composeAnswer(request);
    return {
      text,
      provider: PROVIDER_ID,
      model: "demo-grounded-answers",
      finishReason: "stop",
      usage: { inputTokens: request.contextText.length, outputTokens: text.length },
    };
  },

  async *stream(
    request: ProviderRequest
  ): AsyncGenerator<ProviderStreamEvent, void, void> {
    const text = composeAnswer(request);
    for (const chunk of chunkText(text, 10)) {
      // Small, bounded delay purely so the demo shows a natural typing rhythm.
      await sleep(14, request.signal);
      if (request.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      yield { type: "delta", text: chunk };
    }
    yield {
      type: "usage",
      usage: { inputTokens: request.contextText.length, outputTokens: text.length },
    };
  },
};
