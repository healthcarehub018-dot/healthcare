import { z } from "zod";
import { prisma } from "@/lib/db";

/**
 * Chatbot behaviour settings, stored in the existing SiteSetting table under
 * the `chatbot_` prefix. No schema change is required, and no secrets are ever
 * stored here — API credentials stay in environment variables.
 */

export const CHATBOT_SETTING_PREFIX = "chatbot_";

export interface ChatbotSettings {
  enabled: boolean;
  demoMode: boolean;
  leadGeneration: boolean;
  assistantName: string;
  greeting: string;
  welcomeMessage: string;
  disclaimer: string;
  privacyNotice: string;
  suggestions: string[];
  rateLimitPerMinute: number;
  leadRateLimitPerHour: number;
  maxMessageLength: number;
  maintenanceMessage: string | null;
}

export const DEFAULT_CHATBOT_SETTINGS: ChatbotSettings = {
  enabled: true,
  demoMode: true,
  leadGeneration: true,
  assistantName: "Suzzmed Assistant",
  greeting: "Hello! Welcome to Suzzmed.",
  welcomeMessage: "How can I help you today?",
  disclaimer:
    "AI-generated information. Please contact our healthcare team for professional advice.",
  privacyNotice:
    "Conversations stay in your browser and are not saved to your medical record.",
  suggestions: [],
  rateLimitPerMinute: 20,
  leadRateLimitPerHour: 5,
  maxMessageLength: 1000,
  maintenanceMessage: null,
};

const MAX_SUGGESTIONS = 8;

function clampInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function clampString(
  value: string | undefined,
  fallback: string,
  max: number
): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

/**
 * Pure parser used by both the settings admin page and the API.
 * Accepts the raw SiteSetting key/value map.
 */
export function parseChatbotSettings(
  map: Record<string, string>
): ChatbotSettings {
  const defaults = DEFAULT_CHATBOT_SETTINGS;
  const read = (key: string) => map[`${CHATBOT_SETTING_PREFIX}${key}`];

  const suggestionsRaw = read("suggestions");
  const suggestions = (suggestionsRaw || "")
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_SUGGESTIONS)
    .map((line) => (line.length > 80 ? line.slice(0, 80).trimEnd() : line));

  const maintenance = read("maintenance_message");

  return {
    enabled: read("enabled") === undefined ? defaults.enabled : read("enabled") === "true",
    demoMode:
      read("demo_mode") === undefined ? defaults.demoMode : read("demo_mode") === "true",
    leadGeneration:
      read("lead_generation") === undefined
        ? defaults.leadGeneration
        : read("lead_generation") === "true",
    assistantName: clampString(
      read("assistant_name"),
      defaults.assistantName,
      40
    ),
    greeting: clampString(read("greeting"), defaults.greeting, 120),
    welcomeMessage: clampString(
      read("welcome_message"),
      defaults.welcomeMessage,
      140
    ),
    disclaimer: clampString(read("disclaimer"), defaults.disclaimer, 300),
    privacyNotice: clampString(
      read("privacy_notice"),
      defaults.privacyNotice,
      300
    ),
    suggestions,
    rateLimitPerMinute: clampInt(
      read("rate_limit_per_minute"),
      defaults.rateLimitPerMinute,
      1,
      120
    ),
    leadRateLimitPerHour: clampInt(
      read("lead_rate_limit_per_hour"),
      defaults.leadRateLimitPerHour,
      1,
      60
    ),
    maxMessageLength: clampInt(
      read("max_message_length"),
      defaults.maxMessageLength,
      100,
      4000
    ),
    maintenanceMessage:
      maintenance && maintenance.trim()
        ? clampString(maintenance, "", 400) || null
        : null,
  };
}

export const chatbotSettingsSchema = z.object({
  enabled: z.enum(["true", "false"]),
  demo_mode: z.enum(["true", "false"]),
  lead_generation: z.enum(["true", "false"]),
  assistant_name: z.string().trim().min(2).max(40),
  greeting: z.string().trim().min(2).max(120),
  welcome_message: z.string().trim().min(2).max(140),
  disclaimer: z.string().trim().min(10).max(300),
  privacy_notice: z.string().trim().min(10).max(300),
  suggestions: z.string().max(1200),
  rate_limit_per_minute: z.coerce.number().int().min(1).max(120),
  lead_rate_limit_per_hour: z.coerce.number().int().min(1).max(60),
  max_message_length: z.coerce.number().int().min(100).max(4000),
  maintenance_message: z.string().trim().max(400),
});

interface CacheEntry {
  at: number;
  value: ChatbotSettings;
}

const CACHE_TTL_MS = 30_000;
let cache: CacheEntry | null = null;

export async function getChatbotSettings(): Promise<ChatbotSettings> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) {
    return cache.value;
  }
  try {
    const rows = await prisma.siteSetting.findMany({
      where: { key: { startsWith: CHATBOT_SETTING_PREFIX } },
      select: { key: true, value: true },
    });
    const map: Record<string, string> = {};
    for (const row of rows) map[row.key] = row.value;
    const value = parseChatbotSettings(map);
    cache = { at: now, value };
    return value;
  } catch (_error) {
    // Never let a settings read break the website.
    console.error("Failed to load chatbot settings, using defaults.");
    return cache?.value ?? DEFAULT_CHATBOT_SETTINGS;
  }
}

export function invalidateChatbotSettingsCache(): void {
  cache = null;
}
