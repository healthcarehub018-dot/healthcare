/**
 * Shared chatbot contracts (safe to import from client and server code).
 *
 * Keep this file free of server-only imports (prisma, next/headers, process.env
 * secrets) so the chat widget can reuse the exact same types as the API.
 */

export type ChatRole = "user" | "assistant";

export interface ChatTurn {
  role: ChatRole;
  content: string;
}

/** Content sources the retrieval layer is allowed to surface. */
export type ContentKind =
  | "faq"
  | "service"
  | "program"
  | "page"
  | "section"
  | "metric"
  | "contact";

export interface RetrievedSource {
  id: string;
  kind: ContentKind;
  title: string;
  /** Public website URL (relative). Never an internal/admin path. */
  url: string;
  snippet: string;
  score: number;
}

/**
 * How an assistant reply was produced:
 * - live    -> real configured provider adapter
 * - demo    -> built-in mock provider (never presented as real AI output)
 * - safety  -> deterministic healthcare safety / prompt-injection response
 * - static  -> deterministic reply without a provider (greeting, or no
 *              matching published content found)
 * - fallback-> AI disabled, friendly website navigation answer
 */
export type ReplyMode = "live" | "demo" | "safety" | "static" | "fallback";

export interface ChatReply {
  text: string;
  mode: ReplyMode;
  sources: RetrievedSource[];
  suggestions: string[];
  /** True when the assistant offers to connect the user with the team. */
  offerLead: boolean;
}

export type StreamEvent =
  | { type: "delta"; text: string }
  | {
      type: "final";
      mode: ReplyMode;
      sources: RetrievedSource[];
      suggestions: string[];
      offerLead: boolean;
    }
  | { type: "error"; code: string; message: string };

/** Public, secret-free configuration returned to the widget. */
export interface PublicChatbotConfig {
  enabled: boolean;
  assistantName: string;
  /** Opening line shown above the suggestion chips. */
  greeting: string;
  welcomeMessage: string;
  disclaimer: string;
  privacyNotice: string;
  suggestions: Array<{ label: string; prompt: string; action?: "lead" }>;
  maxMessageLength: number;
  leadGeneration: boolean;
  demoMode: boolean;
  /** Non-null => chat is paused for maintenance. */
  maintenanceMessage: string | null;
  contact: { email: string | null; phone: string | null };
}

export interface LeadSubmission {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  message?: string;
  consent: boolean;
  /** Must be true — the widget always asks for explicit confirmation first. */
  confirmed: boolean;
  serviceSlug?: string;
}

export interface LeadResult {
  success: boolean;
  referenceCode?: string;
  /** True when an identical recent enquiry already existed (no duplicate row). */
  duplicate?: boolean;
  error?: string;
}

export interface ChatRequestBody {
  messages: ChatTurn[];
  stream?: boolean;
}
