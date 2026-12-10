"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentContentAdmin } from "@/lib/auth";
import {
  CHATBOT_SETTING_PREFIX,
  chatbotSettingsSchema,
  invalidateChatbotSettingsCache,
} from "@/lib/chatbot/settings";

export interface SaveChatbotSettingsResult {
  success: boolean;
  error?: string;
}

function asBool(value: FormDataEntryValue | null): "true" | "false" {
  return value === "true" ? "true" : "false";
}

/**
 * Saves chatbot behaviour settings into the existing SiteSetting table.
 * Secrets (AI_API_KEY, etc.) are intentionally NOT part of this form and can
 * never be written here.
 */
export async function saveChatbotSettings(
  formData: FormData
): Promise<SaveChatbotSettingsResult> {
  const admin = await getCurrentContentAdmin();
  if (!admin) {
    return { success: false, error: "Unauthorized. Please log in again." };
  }

  const raw = {
    enabled: asBool(formData.get("enabled")),
    demo_mode: asBool(formData.get("demo_mode")),
    lead_generation: asBool(formData.get("lead_generation")),
    assistant_name: String(formData.get("assistant_name") ?? ""),
    greeting: String(formData.get("greeting") ?? ""),
    welcome_message: String(formData.get("welcome_message") ?? ""),
    disclaimer: String(formData.get("disclaimer") ?? ""),
    privacy_notice: String(formData.get("privacy_notice") ?? ""),
    suggestions: String(formData.get("suggestions") ?? ""),
    rate_limit_per_minute: String(formData.get("rate_limit_per_minute") ?? ""),
    lead_rate_limit_per_hour: String(formData.get("lead_rate_limit_per_hour") ?? ""),
    max_message_length: String(formData.get("max_message_length") ?? ""),
    maintenance_message: String(formData.get("maintenance_message") ?? ""),
  };

  const parsed = chatbotSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Please check the form values.",
    };
  }

  try {
    for (const [key, value] of Object.entries(parsed.data)) {
      const settingKey = `${CHATBOT_SETTING_PREFIX}${key}`;
      await prisma.siteSetting.upsert({
        where: { key: settingKey },
        update: { value: String(value) },
        create: { key: settingKey, value: String(value) },
      });
    }

    await prisma.auditLog.create({
      data: {
        adminUserId: admin.id,
        adminName: admin.name,
        entityType: "CHATBOT",
        action: "UPDATE_SETTINGS",
        summary: "Updated chatbot settings",
      },
    });

    invalidateChatbotSettingsCache();
    revalidatePath("/", "layout");
    revalidatePath("/admin/chatbot");

    return { success: true };
  } catch (_error) {
    console.error("Failed to save chatbot settings.");
    return { success: false, error: "Could not save settings. Please try again." };
  }
}
