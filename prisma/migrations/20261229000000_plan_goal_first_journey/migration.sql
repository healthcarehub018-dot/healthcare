-- Goal-first plan journey: purely additive columns. No row is deleted and no
-- existing column is altered or dropped.

-- Admin-controlled goal catalogue pricing (paise; 0 = included, no payment).
ALTER TABLE "AIServiceConfig" ADD COLUMN "pricePaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "AIServiceConfig" ADD COLUMN "priceNote" TEXT NOT NULL DEFAULT '';

-- Plan lifecycle on the customer's plan record (AIEntitlement doubles as the
-- plan record for the goal-first journey).
ALTER TABLE "AIEntitlement" ADD COLUMN "answersJson" TEXT;
ALTER TABLE "AIEntitlement" ADD COLUMN "consentAt" TIMESTAMP(3);
ALTER TABLE "AIEntitlement" ADD COLUMN "unlockedAt" TIMESTAMP(3);

-- Backfill: every row that exists before this migration was granted only
-- after an admin-verified payment (or an explicit admin grant), so it is
-- already paid for and must stay visible. Plan records created from now on
-- start with unlockedAt = NULL until their own payment is verified.
UPDATE "AIEntitlement" SET "unlockedAt" = "grantedAt" WHERE "unlockedAt" IS NULL;

CREATE INDEX "AIEntitlement_customerId_unlockedAt_idx" ON "AIEntitlement"("customerId", "unlockedAt");
