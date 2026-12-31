"use server";

/**
 * Admin AI Care Delivery actions.
 *
 * Every mutation re-checks the admin session and content-capable role, writes
 * an AuditLog entry and never accepts or stores provider secrets (the OpenAI
 * key lives only in server environment variables).
 */
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentContentAdmin } from "@/lib/auth";
import {
  adminAISettingsSchema,
  AI_SETTING_PREFIX,
} from "@/lib/ai/settings";
import {
  adminConfigFormSchema,
  generalTemplateSchema,
  questionsSchema,
} from "@/lib/ai/schemas";
import {
  AIEngineError,
  grantAdminEntitlement,
  retryAdminGeneration,
  revokeAdminEntitlement,
} from "@/lib/ai/engine";

export interface AIActionResult {
  success: boolean;
  error?: string;
  message?: string;
}

function asBool(value: FormDataEntryValue | null): boolean {
  return value === "true" || value === "on" || value === "1";
}

function asTrimmed(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim();
}

function asNumber(value: FormDataEntryValue | null): number {
  const raw = asTrimmed(value);
  if (raw === "") return Number.NaN;
  return Number(raw);
}

/* ------------------------------------------------------------------ Engine */

export async function saveAIEngineSettingsAction(
  formData: FormData
): Promise<AIActionResult> {
  const admin = await getCurrentContentAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };

  const parsed = adminAISettingsSchema.safeParse({
    globalEnabled: asBool(formData.get("globalEnabled")),
    modelOverride: asTrimmed(formData.get("modelOverride")),
    perCustomerDailyLimit: asNumber(formData.get("perCustomerDailyLimit")),
    inputCostPerMillionUsd: asNumber(formData.get("inputCostPerMillionUsd")),
    outputCostPerMillionUsd: asNumber(formData.get("outputCostPerMillionUsd")),
    retentionDays: asNumber(formData.get("retentionDays")),
  });
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Please check the settings values.",
    };
  }

  const values: Array<[string, string]> = [
    ["global_enabled", parsed.data.globalEnabled ? "true" : "false"],
    ["model_override", parsed.data.modelOverride],
    ["per_customer_daily_limit", String(parsed.data.perCustomerDailyLimit)],
    ["input_cost_per_million_usd", String(parsed.data.inputCostPerMillionUsd)],
    ["output_cost_per_million_usd", String(parsed.data.outputCostPerMillionUsd)],
    ["retention_days", String(parsed.data.retentionDays)],
  ];

  try {
    await prisma.$transaction(async (tx) => {
      for (const [key, value] of values) {
        const settingKey = `${AI_SETTING_PREFIX}${key}`;
        await tx.siteSetting.upsert({
          where: { key: settingKey },
          update: { value },
          create: { key: settingKey, value },
        });
      }
      await tx.auditLog.create({
        data: {
          adminUserId: admin.id,
          adminName: admin.name,
          entityType: "AIServiceConfig",
          entityId: "engine-settings",
          action: "AI_ENGINE_SETTINGS_UPDATED",
          summary: `Updated AI engine settings: liveAI=${parsed.data.globalEnabled ? "enabled" : "killed"}, modelOverride=${
            parsed.data.modelOverride || "none"
          }, dailyLimit=${parsed.data.perCustomerDailyLimit}, retentionDays=${parsed.data.retentionDays}`,
        },
      });
    });
    revalidatePath("/admin/ai");
    return { success: true, message: "AI engine settings saved." };
  } catch (_error) {
    console.error("Failed to save AI engine settings.");
    return { success: false, error: "Could not save settings. Please try again." };
  }
}

/* ----------------------------------------------------------- Service config */

export async function saveAIConfigAction(
  configId: string,
  formData: FormData
): Promise<AIActionResult> {
  const admin = await getCurrentContentAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };

  const existing = await prisma.aIServiceConfig.findUnique({
    where: { id: configId },
    include: {
      service: { select: { title: true } },
      program: { select: { title: true } },
      questionnaire: true,
    },
  });
  if (!existing) return { success: false, error: "Service configuration not found." };

  const parsed = adminConfigFormSchema.safeParse({
    enabled: asBool(formData.get("enabled")),
    requiresProfessional: asBool(formData.get("requiresProfessional")),
    safetyMode: asTrimmed(formData.get("safetyMode")),
    deliverable: asTrimmed(formData.get("deliverable")),
    systemInstructions: asTrimmed(formData.get("systemInstructions")),
    promptVersion: asTrimmed(formData.get("promptVersion")),
    safetyRestrictions: asTrimmed(formData.get("safetyRestrictions")),
    generalTemplateJson: String(formData.get("generalTemplateJson") ?? ""),
    maxGenerationsPerDay: asNumber(formData.get("maxGenerationsPerDay")),
    autoGrantItemTypes: asTrimmed(formData.get("autoGrantItemTypes")),
    priceRs: asNumber(formData.get("priceRs")),
    priceNote: asTrimmed(formData.get("priceNote")),
    questionnaireTitle: asTrimmed(formData.get("questionnaireTitle")),
    questionnaireDescription: asTrimmed(formData.get("questionnaireDescription")),
    questionnaireQuestionsJson: String(formData.get("questionnaireQuestionsJson") ?? ""),
    consentText: asTrimmed(formData.get("consentText")),
    bumpQuestionnaireVersion: asBool(formData.get("bumpQuestionnaireVersion")),
  });
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Please check the form values.",
    };
  }
  const data = parsed.data;

  if (data.enabled && data.requiresProfessional) {
    return {
      success: false,
      error:
        "Services that require professional involvement cannot be enabled for automated guidance.",
    };
  }

  let templateJson: unknown;
  try {
    templateJson = JSON.parse(data.generalTemplateJson);
  } catch {
    return {
      success: false,
      error: "General guidance template must be valid JSON.",
    };
  }
  const templateParsed = generalTemplateSchema.safeParse(templateJson);
  if (!templateParsed.success) {
    return {
      success: false,
      error: `General guidance template is invalid: ${
        templateParsed.error.issues[0]?.message || "check the structure."
      }`,
    };
  }

  let questionsInput: unknown;
  try {
    questionsInput = JSON.parse(data.questionnaireQuestionsJson);
  } catch {
    return {
      success: false,
      error: "Questionnaire questions must be valid JSON.",
    };
  }
  const questionsParsed = questionsSchema.safeParse(questionsInput);
  if (!questionsParsed.success) {
    return {
      success: false,
      error: `Questionnaire questions are invalid: ${
        questionsParsed.error.issues[0]?.message || "check the structure."
      }`,
    };
  }
  const questionsJson = JSON.stringify(questionsParsed.data);

  const rawTypes = data.autoGrantItemTypes
    .split(/[,\s]+/)
    .map((token) => token.trim().toUpperCase())
    .filter(Boolean);
  if (rawTypes.some((token) => token !== "MEAL" && token !== "PRODUCT")) {
    return {
      success: false,
      error: "Auto-grant item types can only be MEAL and/or PRODUCT.",
    };
  }
  const autoGrantItemTypes = Array.from(new Set(rawTypes)).join(",");
  const generalTemplateJson = JSON.stringify(templateParsed.data);

  try {
    const questionnaireVersion = await prisma.$transaction(async (tx) => {
      await tx.aIServiceConfig.update({
        where: { id: configId },
        data: {
          enabled: data.enabled,
          requiresProfessional: data.requiresProfessional,
          safetyMode: data.safetyMode,
          deliverable: data.deliverable,
          systemInstructions: data.systemInstructions,
          promptVersion: data.promptVersion,
          safetyRestrictions: data.safetyRestrictions,
          generalTemplateJson,
          maxGenerationsPerDay: data.maxGenerationsPerDay,
          autoGrantItemTypes,
          pricePaise: Math.round(data.priceRs * 100),
          priceNote: data.priceNote,
        },
      });

      const current = existing.questionnaire;
      const contentChanged =
        !current ||
        current.questionsJson !== questionsJson ||
        current.consentText !== data.consentText;
      const nextVersion =
        (current?.version ?? 0) + (contentChanged || data.bumpQuestionnaireVersion ? 1 : 0);

      if (current) {
        await tx.aIQuestionnaire.update({
          where: { id: current.id },
          data: {
            title: data.questionnaireTitle,
            description: data.questionnaireDescription,
            questionsJson,
            consentText: data.consentText,
            version: nextVersion,
            active: true,
          },
        });
      } else {
        await tx.aIQuestionnaire.create({
          data: {
            configId,
            title: data.questionnaireTitle,
            description: data.questionnaireDescription,
            questionsJson,
            consentText: data.consentText,
            version: Math.max(nextVersion, 1),
          },
        });
      }

      const name = existing.program?.title ?? existing.service?.title ?? "Service";
      await tx.auditLog.create({
        data: {
          adminUserId: admin.id,
          adminName: admin.name,
          entityType: "AIServiceConfig",
          entityId: configId,
          action: "AI_CONFIG_UPDATED",
          summary: `Updated AI config for ${name}: enabled=${data.enabled}, requiresProfessional=${data.requiresProfessional}, safetyMode=${data.safetyMode}, promptVersion=${data.promptVersion}, price=${data.priceRs} INR, questionnaireVersion=${nextVersion}`,
        },
      });
      return Math.max(nextVersion, 1);
    });

    revalidatePath("/admin/ai");
    revalidatePath(`/admin/ai/${configId}`);
    revalidatePath("/my-account/guidance");
    return {
      success: true,
      message: `Configuration saved (questionnaire version ${questionnaireVersion}).`,
    };
  } catch (_error) {
    console.error("Failed to save AI configuration.");
    return { success: false, error: "Could not save configuration. Please try again." };
  }
}

/* -------------------------------------------------------------- Entitlements */

export async function grantAIEntitlementAction(
  formData: FormData
): Promise<AIActionResult> {
  const admin = await getCurrentContentAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  const orderId = asTrimmed(formData.get("orderId"));
  const configId = asTrimmed(formData.get("configId"));
  if (!orderId || !configId) {
    return { success: false, error: "Choose a verified order and a service." };
  }
  try {
    const result = await grantAdminEntitlement({
      orderId,
      configId,
      adminId: admin.id,
      adminName: admin.name,
    });
    revalidatePath("/admin/ai");
    revalidatePath("/my-account/guidance");
    return {
      success: true,
      message: result.created
        ? "Guidance access granted for this verified order."
        : "This order already has guidance access for that service.",
    };
  } catch (error) {
    if (error instanceof AIEngineError) {
      return { success: false, error: error.message };
    }
    console.error("Failed to grant AI entitlement.");
    return { success: false, error: "Could not grant access. Please try again." };
  }
}

export async function revokeAIEntitlementAction(
  entitlementId: string
): Promise<AIActionResult> {
  const admin = await getCurrentContentAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  try {
    await revokeAdminEntitlement({
      entitlementId,
      adminId: admin.id,
      adminName: admin.name,
    });
    revalidatePath("/admin/ai");
    revalidatePath("/my-account/guidance");
    return { success: true, message: "Guidance access revoked. The order is unchanged." };
  } catch (error) {
    if (error instanceof AIEngineError) {
      return { success: false, error: error.message };
    }
    console.error("Failed to revoke AI entitlement.");
    return { success: false, error: "Could not revoke access. Please try again." };
  }
}

/* ---------------------------------------------------------------- Generation */

export async function retryAIGenerationAction(
  generationId: string
): Promise<AIActionResult> {
  const admin = await getCurrentContentAdmin();
  if (!admin) return { success: false, error: "Unauthorized." };
  try {
    const result = await retryAdminGeneration({
      generationId,
      adminId: admin.id,
      adminName: admin.name,
    });
    revalidatePath("/admin/ai");
    if (!result.retried) {
      return {
        success: false,
        error: "Only failed, retryable, or safety-review generations can be retried.",
      };
    }
    return {
      success: true,
      message: `Retry finished with status ${result.status}.`,
    };
  } catch (error) {
    if (error instanceof AIEngineError) {
      return { success: false, error: error.message };
    }
    console.error("Failed to retry AI generation.");
    return { success: false, error: "Could not retry generation. Please try again." };
  }
}
