-- Money moves to `transactions`; a keepsake purchase points at it, or is an admin grant.
CREATE TABLE "transactions" (
    "id" UUID NOT NULL,
    "provider" "purchase_provider" NOT NULL,
    "reference" TEXT NOT NULL,
    "provider_ref" TEXT,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "purchase_status" NOT NULL DEFAULT 'pending',
    "buyer_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paid_at" TIMESTAMPTZ(3),
    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- Everything that was a real payment (or store purchase) keeps its id.
INSERT INTO "transactions" ("id", "provider", "reference", "provider_ref", "amount", "currency", "status", "buyer_user_id", "created_at", "paid_at")
SELECT "id", "provider", "transaction_ref", "payment_provider_ref", "amount", "currency", "status", "buyer_user_id", "created_at", "paid_at"
FROM "keepsake_purchases" WHERE "provider" <> 'admin';

ALTER TABLE "keepsake_purchases" ADD COLUMN "transaction_id" UUID,
ADD COLUMN "granted_by_user_id" UUID,
ADD COLUMN "revoked_at" TIMESTAMPTZ(3);

UPDATE "keepsake_purchases" SET "transaction_id" = "id" WHERE "provider" <> 'admin';
UPDATE "keepsake_purchases"
SET "granted_by_user_id" = "buyer_user_id",
    "revoked_at" = CASE WHEN "status" = 'refunded' THEN now() END
WHERE "provider" = 'admin';

DROP INDEX "keepsake_purchases_provider_payment_provider_ref_idx";
DROP INDEX "keepsake_purchases_transaction_ref_key";
DROP INDEX IF EXISTS "keepsake_purchases_wedding_id_status_idx";
ALTER TABLE "keepsake_purchases" DROP COLUMN "buyer_user_id",
DROP COLUMN "provider",
DROP COLUMN "transaction_ref",
DROP COLUMN "payment_provider_ref",
DROP COLUMN "amount",
DROP COLUMN "currency",
DROP COLUMN "status",
DROP COLUMN "paid_at";

CREATE UNIQUE INDEX "transactions_reference_key" ON "transactions"("reference");
CREATE INDEX "transactions_provider_provider_ref_idx" ON "transactions"("provider", "provider_ref");
CREATE INDEX "transactions_status_created_at_idx" ON "transactions"("status", "created_at");
CREATE UNIQUE INDEX "keepsake_purchases_transaction_id_key" ON "keepsake_purchases"("transaction_id");
CREATE INDEX "keepsake_purchases_wedding_id_idx" ON "keepsake_purchases"("wedding_id");

ALTER TABLE "keepsake_purchases" ADD CONSTRAINT "keepsake_purchases_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A purchase was paid for or given, never both and never neither.
ALTER TABLE "keepsake_purchases" ADD CONSTRAINT "keepsake_purchases_paid_or_granted_check"
CHECK (("transaction_id" IS NULL) <> ("granted_by_user_id" IS NULL));
