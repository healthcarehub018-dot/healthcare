-- Reversal for 20261213000000_customer_auth_sessions_tokens.
--
-- Safe to run at any time: it only drops the two NEW tables and the three NEW
-- columns. Existing customer rows keep their id/name/email/passwordHash/phone/
-- active/timestamps exactly as before. "passwordHash" returns to NOT NULL —
-- if any Google-only account (passwordHash IS NULL) exists at that point, it
-- must be removed or given a password first, otherwise this statement fails
-- (which is the desired guard: no silent data loss).

DROP TABLE IF EXISTS "AuthToken";
DROP TABLE IF EXISTS "CustomerSession";

ALTER TABLE "Customer" DROP COLUMN IF EXISTS "emailVerified";
ALTER TABLE "Customer" DROP COLUMN IF EXISTS "provider";
ALTER TABLE "Customer" DROP COLUMN IF EXISTS "providerAccountId";
ALTER TABLE "Customer" ALTER COLUMN "passwordHash" SET NOT NULL;
