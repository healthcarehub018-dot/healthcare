import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { defaultProgramConfig, defaultServiceConfig } from "./templates";
import type { Question } from "./schemas";
import { parseQuestions } from "./schemas";

/**
 * Catalogue bridge: maps existing Suzzmed Services and Programs to AI configs.
 * Creating a config never creates a new service, program, product or price —
 * it only attaches delivery settings to rows that already exist.
 */

/**
 * True when the row an upsert targeted disappeared mid-sync (a Service or
 * Program deleted by someone else between our read and our write). That is a
 * legitimate concurrent-admin outcome, not a failure: the config for a deleted
 * row should not exist anyway, so we skip it instead of aborting the whole
 * sync. P2003 = foreign key violation, P2025 = parent row already deleted.
 */
function isRowGone(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2003" || error.code === "P2025")
  );
}

/**
 * True when two syncs raced to create the same row (unique `scopeKey` /
 * `configId`). Prisma's upsert is read-then-write, so concurrent callers —
 * two admins opening AI Management, or payment verification overlapping an
 * admin page load — can both find nothing and both insert.
 */
function isDuplicateRow(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
  );
}

export async function ensureAIConfigs(): Promise<void> {
  const [services, allPrograms] = await Promise.all([
    prisma.service.findMany({
      orderBy: { sortOrder: "asc" },
    }),
    prisma.program.findMany({
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        features: true,
        serviceId: true,
        service: { select: { id: true, slug: true, title: true } },
      },
    }),
  ]);

  const mappedProgramIds = new Set<string>();

  const ensureQuestionnaire = async (
    configId: string,
    questionnaire: {
      title: string;
      description: string;
      questionsJson: string;
      consentText: string;
    }
  ) => {
    try {
      await prisma.aIQuestionnaire.upsert({
        where: { configId },
        update: {},
        create: {
          configId,
          title: questionnaire.title,
          description: questionnaire.description,
          questionsJson: questionnaire.questionsJson,
          consentText: questionnaire.consentText,
        },
      });
    } catch (error) {
      // Lost a create race with a concurrent sync. `update: {}` means we would
      // not have changed the winner's row anyway, so the outcome is identical.
      if (!isDuplicateRow(error)) throw error;
    }
  };

  /**
   * Sync one config + its questionnaire.
   *
   * Both writes tolerate concurrent activity: a Service/Program deleted
   * mid-sync is skipped (its config should not exist), and losing a
   * create-race to another sync is harmless because `update: {}` never
   * overwrites anything — the winner wrote the same defaults. Neither case
   * may abort the rest of the catalogue sync.
   */
  const syncConfig = async (
    configData: Prisma.AIServiceConfigUncheckedCreateInput,
    questionnaire: Parameters<typeof ensureQuestionnaire>[1]
  ): Promise<void> => {
    let configId: string;
    try {
      const config = await prisma.aIServiceConfig.upsert({
        where: { scopeKey: configData.scopeKey },
        update: {},
        create: configData,
        select: { id: true },
      });
      configId = config.id;
    } catch (error) {
      if (isRowGone(error)) return;
      if (!isDuplicateRow(error)) throw error;
      // The concurrent sync already created it; reuse its row so the
      // questionnaire below is still ensured.
      const existing = await prisma.aIServiceConfig.findUnique({
        where: { scopeKey: configData.scopeKey },
        select: { id: true },
      });
      if (!existing) return;
      configId = existing.id;
    }
    await ensureQuestionnaire(configId, questionnaire);
  };

  for (const service of services) {
    const defaults = defaultServiceConfig(service);
    const { questionnaire, ...configData } = defaults;
    await syncConfig(configData, questionnaire);

    for (const program of allPrograms.filter((p) => p.serviceId === service.id)) {
      mappedProgramIds.add(program.id);
      const programDefaults = defaultProgramConfig(program, service.slug);
      const { questionnaire: programQuestionnaire, ...programConfigData } = programDefaults;
      await syncConfig(programConfigData, programQuestionnaire);
    }
  }

  // Programs not attached to a service (legacy/orphan rows) are still mapped
  // so admins can see and configure every existing Program in the database.
  for (const program of allPrograms) {
    if (mappedProgramIds.has(program.id)) continue;
    const programDefaults = defaultProgramConfig(program, program.service?.slug ?? null);
    const { questionnaire: programQuestionnaire, ...programConfigData } = programDefaults;
    await syncConfig(programConfigData, programQuestionnaire);
  }
}

export const AI_CONFIG_INCLUDE = {
  service: { select: { id: true, slug: true, title: true, summary: true, description: true, benefits: true } },
  program: {
    select: { id: true, slug: true, title: true, description: true, features: true, priceDisplay: true },
  },
  questionnaire: true,
} as const;

export type AIConfigWithRelations = Awaited<
  ReturnType<typeof getAIConfigs>
>[number];

export async function getAIConfigs() {
  await ensureAIConfigs();
  return prisma.aIServiceConfig.findMany({
    include: AI_CONFIG_INCLUDE,
    orderBy: [{ createdAt: "asc" }],
  });
}

export async function getAIConfigById(configId: string) {
  return prisma.aIServiceConfig.findUnique({
    where: { id: configId },
    include: AI_CONFIG_INCLUDE,
  });
}

export function configDisplayName(config: {
  service?: { title: string } | null;
  program?: { title: string } | null;
}): string {
  if (config.program) return config.program.title;
  return config.service?.title ?? "Service";
}

export function parseAutoGrantTypes(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s === "MEAL" || s === "PRODUCT");
}

export function getConfigQuestions(questionsJson: string): Question[] {
  return parseQuestions(questionsJson) ?? [];
}

export function getConfigTemplateJson(raw: string): string {
  return raw;
}
