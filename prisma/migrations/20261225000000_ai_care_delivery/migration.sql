-- AI Care Delivery: additive tables only. No existing table or row is modified.

-- CreateTable
CREATE TABLE "AIServiceConfig" (
    "id" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "serviceId" TEXT,
    "programId" TEXT,
    "deliverable" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "requiresProfessional" BOOLEAN NOT NULL DEFAULT false,
    "safetyMode" TEXT NOT NULL DEFAULT 'STANDARD',
    "safetyRestrictions" TEXT NOT NULL DEFAULT '',
    "systemInstructions" TEXT NOT NULL DEFAULT '',
    "promptVersion" TEXT NOT NULL DEFAULT 'v1',
    "generalTemplateJson" TEXT NOT NULL DEFAULT '{}',
    "maxGenerationsPerDay" INTEGER NOT NULL DEFAULT 3,
    "autoGrantItemTypes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIServiceConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIQuestionnaire" (
    "id" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "questionsJson" TEXT NOT NULL DEFAULT '[]',
    "consentText" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIQuestionnaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIEntitlement" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT,
    "configId" TEXT,
    "serviceTitle" TEXT NOT NULL,
    "programTitle" TEXT,
    "deliverable" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'PAYMENT_VERIFIED',
    "idempotencyKey" TEXT NOT NULL,
    "grantedByAdminId" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "AIEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIConsent" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "entitlementId" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'AI_GUIDANCE',
    "consentText" TEXT NOT NULL,
    "questionnaireVersion" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "AIConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIGeneration" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT,
    "entitlementId" TEXT,
    "configId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "mode" TEXT,
    "serviceTitle" TEXT NOT NULL,
    "programTitle" TEXT,
    "promptVersion" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "questionnaireVersion" INTEGER,
    "consentId" TEXT,
    "answersJson" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "safetyFlagsJson" TEXT,
    "referralReason" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "estimatedCostMicros" INTEGER,
    "latencyMs" INTEGER,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIGeneration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIResult" (
    "id" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'General Guidance',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "contentJson" TEXT NOT NULL,
    "disclaimer" TEXT NOT NULL,
    "provider" TEXT,
    "model" TEXT,
    "promptVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIUsageLog" (
    "id" TEXT NOT NULL,
    "generationId" TEXT,
    "customerId" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "promptVersion" TEXT,
    "status" TEXT NOT NULL,
    "errorCode" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "latencyMs" INTEGER,
    "estimatedCostMicros" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIUsageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AIServiceConfig_scopeKey_key" ON "AIServiceConfig"("scopeKey");
CREATE INDEX "AIServiceConfig_serviceId_idx" ON "AIServiceConfig"("serviceId");
CREATE INDEX "AIServiceConfig_programId_idx" ON "AIServiceConfig"("programId");
CREATE INDEX "AIServiceConfig_enabled_idx" ON "AIServiceConfig"("enabled");

-- CreateIndex
CREATE UNIQUE INDEX "AIQuestionnaire_configId_key" ON "AIQuestionnaire"("configId");

-- CreateIndex
CREATE UNIQUE INDEX "AIEntitlement_idempotencyKey_key" ON "AIEntitlement"("idempotencyKey");
CREATE INDEX "AIEntitlement_customerId_grantedAt_idx" ON "AIEntitlement"("customerId", "grantedAt");
CREATE INDEX "AIEntitlement_orderId_idx" ON "AIEntitlement"("orderId");
CREATE INDEX "AIEntitlement_configId_idx" ON "AIEntitlement"("configId");

-- CreateIndex
CREATE INDEX "AIConsent_customerId_idx" ON "AIConsent"("customerId");
CREATE INDEX "AIConsent_entitlementId_idx" ON "AIConsent"("entitlementId");

-- CreateIndex
CREATE UNIQUE INDEX "AIGeneration_idempotencyKey_key" ON "AIGeneration"("idempotencyKey");
CREATE INDEX "AIGeneration_customerId_createdAt_idx" ON "AIGeneration"("customerId", "createdAt");
CREATE INDEX "AIGeneration_entitlementId_idx" ON "AIGeneration"("entitlementId");
CREATE INDEX "AIGeneration_status_createdAt_idx" ON "AIGeneration"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AIResult_generationId_version_key" ON "AIResult"("generationId", "version");
CREATE INDEX "AIResult_customerId_createdAt_idx" ON "AIResult"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "AIUsageLog_createdAt_idx" ON "AIUsageLog"("createdAt");
CREATE INDEX "AIUsageLog_generationId_idx" ON "AIUsageLog"("generationId");
CREATE INDEX "AIUsageLog_status_createdAt_idx" ON "AIUsageLog"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "AIServiceConfig" ADD CONSTRAINT "AIServiceConfig_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIServiceConfig" ADD CONSTRAINT "AIServiceConfig_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIQuestionnaire" ADD CONSTRAINT "AIQuestionnaire_configId_fkey" FOREIGN KEY ("configId") REFERENCES "AIServiceConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIEntitlement" ADD CONSTRAINT "AIEntitlement_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIEntitlement" ADD CONSTRAINT "AIEntitlement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AIEntitlement" ADD CONSTRAINT "AIEntitlement_configId_fkey" FOREIGN KEY ("configId") REFERENCES "AIServiceConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AIConsent" ADD CONSTRAINT "AIConsent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIConsent" ADD CONSTRAINT "AIConsent_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "AIEntitlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AIGeneration" ADD CONSTRAINT "AIGeneration_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIGeneration" ADD CONSTRAINT "AIGeneration_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "AIEntitlement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIGeneration" ADD CONSTRAINT "AIGeneration_configId_fkey" FOREIGN KEY ("configId") REFERENCES "AIServiceConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AIResult" ADD CONSTRAINT "AIResult_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "AIGeneration"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIResult" ADD CONSTRAINT "AIResult_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIUsageLog" ADD CONSTRAINT "AIUsageLog_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "AIGeneration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
