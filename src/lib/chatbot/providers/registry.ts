import type { AIConfig } from "../config";
import { mockProvider } from "./mock";
import type { ChatProviderAdapter } from "./types";

/**
 * Provider registry.
 *
 * Adding a real provider later = create ONE adapter file implementing
 * ChatProviderAdapter and register it below. Nothing else in the codebase
 * changes; switching model/key/base URL is pure configuration.
 */

const registry = new Map<string, ChatProviderAdapter>();

export function registerChatProvider(adapter: ChatProviderAdapter): void {
  if (!adapter.id) throw new Error("Provider adapter must expose a stable id");
  registry.set(adapter.id, adapter);
}

export function getChatProvider(id: string | null | undefined): ChatProviderAdapter | undefined {
  if (!id) return undefined;
  return registry.get(id);
}

export function listChatProviders(): ChatProviderAdapter[] {
  return Array.from(registry.values());
}

// Built-in: always available, requires no credentials.
registerChatProvider(mockProvider);

export type ProviderResolution =
  | { ok: true; adapter: ChatProviderAdapter; mode: "live" | "demo" }
  | {
      ok: false;
      reason:
        | "ai_not_configured"
        | "ai_incomplete"
        | "adapter_not_registered";
      /** Environment variable NAMES only — never values. */
      issues: string[];
    };

/**
 * Decide which adapter serves a request.
 *  - AI_ENABLED + full config + registered adapter -> live provider
 *  - AI_ENABLED but adapter missing                -> safe misconfiguration
 *  - AI_ENABLED=false + demo mode on               -> built-in demo
 *  - otherwise                                     -> no generation
 */
export function resolveProvider(
  aiConfig: { status: "ok" | "disabled" | "incomplete"; config: AIConfig; issues: string[] },
  options: { demoMode: boolean }
): ProviderResolution {
  if (aiConfig.status === "incomplete") {
    return { ok: false, reason: "ai_incomplete", issues: aiConfig.issues };
  }

  if (aiConfig.status === "ok") {
    const adapter = getChatProvider(aiConfig.config.provider);
    if (!adapter) {
      return {
        ok: false,
        reason: "adapter_not_registered",
        issues: ["AI_PROVIDER"],
      };
    }
    if (adapter.id !== "mock" && (!aiConfig.config.apiKey || !aiConfig.config.model)) {
      return { ok: false, reason: "ai_incomplete", issues: aiConfig.issues };
    }
    return { ok: true, adapter, mode: "live" };
  }

  if (options.demoMode) {
    return { ok: true, adapter: mockProvider, mode: "demo" };
  }

  return { ok: false, reason: "ai_not_configured", issues: [] };
}
