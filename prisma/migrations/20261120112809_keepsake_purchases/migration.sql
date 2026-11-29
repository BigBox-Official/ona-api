-- CreateEnum
CREATE TYPE "keepsake_tier" AS ENUM ('heirloom', 'signature');

-- CreateEnum
CREATE TYPE "purchase_provider" AS ENUM ('apple', 'google', 'paystack', 'stripe', 'admin');

-- CreateEnum
CREATE TYPE "purchase_status" AS ENUM ('paid', 'refunded');

-- CreateTable
CREATE TABLE "keepsake_purchases" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "design" "keepsake_tier" NOT NULL,
    "buyer_user_id" UUID NOT NULL,
    "provider" "purchase_provider" NOT NULL,
    "provider_ref" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "purchase_status" NOT NULL DEFAULT 'paid',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "keepsake_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "keepsake_purchases_provider_ref_key" ON "keepsake_purchases"("provider_ref");

-- CreateIndex
CREATE INDEX "keepsake_purchases_wedding_id_status_idx" ON "keepsake_purchases"("wedding_id", "status");

-- AddForeignKey
ALTER TABLE "keepsake_purchases" ADD CONSTRAINT "keepsake_purchases_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
