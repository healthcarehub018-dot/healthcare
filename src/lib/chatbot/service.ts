import { getAIConfig, type AIConfigResult } from "./config";
import { buildSystemPrompt, trimConversation } from "./prompts";
import {
  buildWelcomeSuggestions,
  buildFallbackSuggestions,
  getContentDocsCached,
  retrieveContext,
} from "./retrieval";
import {
  AI_UNAVAILABLE_REPLY,
  assessUserInput,
  detectLeadInterest,
  getModerationProvider,
  isSmallTalk,
  GREETING_REPLY,
  MODERATION_BLOCKED_REPLY,
  NO_INFO_REPLY,
} from "./safety";
import { resolveProvider, type ProviderResolution } from "./providers/registry";
import type { ChatProviderAdapter, ProviderRequest } from "./providers/types";
import {
  DEFAULT_CHATBOT_SETTINGS,
  getChatbotSettings,
  type ChatbotSettings,
} from "./settings";
import { prisma } from "@/lib/db";
import type {
  ChatReply,
  ChatTurn,
  PublicChatbotConfig,
} from "./types";

/**
 * Chat orchestration: safety → retrieval → provider. The HTTP layer only
 * transports results; React components never contain business logic.
 */

export type ChatOutcome =
  | { kind: "reply"; reply: ChatReply }
  | {
      kind: "generate";
      request: ProviderRequest;
      adapter: ChatProviderAdapter;
      mode: "live" | "demo";
      /** Follow-up question chips grounded in published content. */
      suggestions: string[];
      offerLead: boolean;
    }
  | {
      kind: "error";
      code: string;
      httpStatus: number;
      safeMessage: string;
    };

export interface ChatTurnInput {
  messages: ChatTurn[];
  settings: ChatbotSettings;
}

function lastUserMessage(messages: ChatTurn[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "user") return messages[index].content;
  }
  return "";
}

export async function prepareChatTurn(input: ChatTurnInput): Promise<ChatOutcome> {
  const { settings, messages } = input;
  const userText = lastUserMessage(messages);

  if (!userText.trim()) {
    return {
      kind: "error",
      code: "empty_message",
      httpStatus: 400,
      safeMessage: "Please enter a message.",
    };
  }

  // 1. Maintenance window (admin-controlled).
  if (settings.maintenanceMessage) {
    return {
      kind: "reply",
      reply: {
        text: settings.maintenanceMessage,
        mode: "fallback",
        sources: [],
        suggestions: [],
        offerLead: false,
      },
    };
  }

  // 2. Moderation (free, local; replaceable via registerModerationProvider).
  const moderation = await getModerationProvider().moderate({ text: userText });
  if (moderation.action === "block") {
    return {
      kind: "reply",
      reply: {
        text: MODERATION_BLOCKED_REPLY,
        mode: "safety",
        sources: [],
        suggestions: [],
        offerLead: false,
      },
    };
  }

  // 3. Healthcare safety + prompt-injection guard (deterministic, pre-provider).
  const verdict = assessUserInput(userText);
  if (verdict.kind !== "ok") {
    return {
      kind: "reply",
      reply: {
        text: verdict.reply,
        mode: "safety",
        sources: [],
        suggestions: [],
        offerLead: false,
      },
    };
  }

  // 4. Small talk gets a friendly deterministic answer (no guessing).
  if (isSmallTalk(userText)) {
    const docs = await getContentDocsCached();
    return {
      kind: "reply",
      reply: {
        text: GREETING_REPLY,
        mode: "static",
        sources: [],
        suggestions: buildWelcomeSuggestions(docs)
          .map((suggestion) => suggestion.prompt)
          .slice(0, 3),
        offerLead: false,
      },
    };
  }

  // 5. Provider resolution (live vs demo vs AI disabled).
  const aiConfig = getAIConfig();
  const resolution = resolveProvider(aiConfig, { demoMode: settings.demoMode });

  if (!resolution.ok) {
    return mapResolutionFailure(resolution, settings);
  }

  // 6. Retrieval over published website content.
  const retrieval = await retrieveContext(userText);
  const offerLead = settings.leadGeneration && detectLeadInterest(userText);

  if (!retrieval.hasRelevant) {
    const suggestions = settings.leadGeneration
      ? ["I'd like to speak with the team.", ...retrieval.followUps].slice(0, 3)
      : retrieval.followUps;
    return {
      kind: "reply",
      reply: {
        text: NO_INFO_REPLY,
        mode: "static",
        sources: [],
        suggestions,
        offerLead: false,
      },
    };
  }

  // 7. Build the grounded provider request.
  const contact = await getPublicContact();
  const request: ProviderRequest = {
    systemPrompt: buildSystemPrompt({
      assistantName: settings.assistantName,
      contextText: retrieval.contextText,
      sources: retrieval.sources,
      contact,
      leadGeneration: settings.leadGeneration,
    }),
    messages: trimConversation(messages),
    sources: retrieval.sources,
    contextText: retrieval.contextText,
    maxOutputTokens: Math.min(settings.maxMessageLength, 900),
    timeoutMs: aiConfig.config.requestTimeoutMs,
  };

  return {
    kind: "generate",
    request,
    adapter: resolution.adapter,
    mode: resolution.mode,
    suggestions: retrieval.followUps,
    offerLead,
  };
}

function mapResolutionFailure(
  resolution: Extract<ProviderResolution, { ok: false }>,
  settings: ChatbotSettings
): ChatOutcome {
  if (resolution.reason === "ai_not_configured") {
    // AI disabled and demo mode off: friendly fallback with navigation help.
    return {
      kind: "reply",
      reply: {
        text: AI_UNAVAILABLE_REPLY,
        mode: "fallback",
        sources: [],
        suggestions: settings.leadGeneration
          ? ["I'd like to speak with the team.", "How does the process work?"]
          : ["How does the process work?"],
        offerLead: false,
      },
    };
  }

  // Misconfiguration: log variable names server-side only, answer safely.
  console.error(
    `Chat AI configuration problem: ${resolution.reason} (${resolution.issues.join(", ")})`
  );
  return {
    kind: "error",
    code: "ai_unavailable",
    httpStatus: 503,
    safeMessage: "The assistant is temporarily unavailable. Please try again shortly.",
  };
}

/* ---------------------------------------------------------------------------
 * Public configuration for the widget
 ------------------------------------------------------------------------- */

const CONTACT_KEYS = ["contact_email", "contact_phone", "contact_hours"] as const;

export interface PublicContact {
  email: string | null;
  phone: string | null;
  hours: string | null;
}

let contactCache: { at: number; value: PublicContact } | null = null;

export async function getPublicContact(): Promise<PublicContact> {
  const now = Date.now();
  if (contactCache && now - contactCache.at < 60_000) return contactCache.value;
  try {
    const rows = await prisma.siteSetting.findMany({
      where: { key: { in: [...CONTACT_KEYS] } },
      select: { key: true, value: true },
    });
    const map: Record<string, string> = {};
    for (const row of rows) map[row.key] = row.value;
    const value: PublicContact = {
      email: map.contact_email || null,
      phone: map.contact_phone || null,
      hours: map.contact_hours || null,
    };
    contactCache = { at: now, value };
    return value;
  } catch {
    return contactCache?.value ?? { email: null, phone: null, hours: null };
  }
}

export type ChatMode = "live" | "demo" | "disabled";

export async function resolveChatMode(
  aiConfig: AIConfigResult = getAIConfig()
): Promise<ChatMode> {
  const settings = await getChatbotSettings();
  const resolution = resolveProvider(aiConfig, { demoMode: settings.demoMode });
  if (!resolution.ok) return "disabled";
  return resolution.mode;
}

export async function getPublicChatbotConfig(): Promise<PublicChatbotConfig> {
  const [settings, docs, contact] = await Promise.all([
    getChatbotSettings(),
    getContentDocsCached(),
    getPublicContact(),
  ]);

  const mode = await resolveChatMode();

  return {
    enabled: settings.enabled,
    assistantName: settings.assistantName || DEFAULT_CHATBOT_SETTINGS.assistantName,
    greeting: settings.greeting,
    welcomeMessage: settings.welcomeMessage,
    disclaimer: settings.disclaimer,
    privacyNotice: settings.privacyNotice,
    suggestions: buildWelcomeSuggestions(docs, settings.suggestions).slice(0, 6),
    maxMessageLength: Math.min(settings.maxMessageLength, 4000),
    leadGeneration: settings.leadGeneration,
    demoMode: mode === "demo",
    maintenanceMessage: settings.maintenanceMessage,
    contact: { email: contact.email, phone: contact.phone },
  };
}

/** Suggestions for the "no relevant content" case (exported for tests). */
export function contactSuggestions(): string[] {
  return buildFallbackSuggestions({
    hasServices: true,
    hasPrograms: true,
    hasHowItWorks: true,
  });
}
