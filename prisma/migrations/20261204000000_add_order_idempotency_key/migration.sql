-- Add Order.idempotencyKey: a client-generated checkout key that lets a
-- repeated submission resolve to the same order instead of creating a
-- duplicate. Nullable so existing orders are untouched; the unique index
-- backstops concurrent duplicate submissions (multiple NULLs are allowed).
ALTER TABLE "Order" ADD COLUMN "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Order_idempotencyKey_key" ON "Order"("idempotencyKey");
