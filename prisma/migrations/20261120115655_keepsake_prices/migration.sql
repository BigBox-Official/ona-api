-- CreateEnum
CREATE TYPE "keepsake_design" AS ENUM ('classic', 'heirloom', 'signature');

-- AlterTable
-- Kept in place (a cast, not a drop), so any purchase already made survives.
ALTER TABLE "keepsake_purchases"
  ALTER COLUMN "design" TYPE "keepsake_design" USING ("design"::text::"keepsake_design");

-- DropEnum
DROP TYPE "keepsake_tier";

-- CreateTable
CREATE TABLE "keepsake_prices" (
    "id" UUID NOT NULL,
    "design" "keepsake_design" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "amount" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "keepsake_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "keepsake_prices_design_currency_key" ON "keepsake_prices"("design", "currency");

-- Starting prices (Nigeria, in kobo), until an admin sets others: Classic free.
INSERT INTO "keepsake_prices" ("id", "design", "currency", "amount", "updated_at") VALUES
  (gen_random_uuid(), 'classic', 'NGN', 0, now()),
  (gen_random_uuid(), 'heirloom', 'NGN', 600000, now()),
  (gen_random_uuid(), 'signature', 'NGN', 1200000, now());
