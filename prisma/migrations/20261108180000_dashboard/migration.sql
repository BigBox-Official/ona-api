-- CreateEnum
CREATE TYPE "audit_action" AS ENUM ('export', 'parties_merged');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "activity_kind" ADD VALUE 'merged';
ALTER TYPE "activity_kind" ADD VALUE 'duplicate_kept';

-- AlterTable
ALTER TABLE "invitations" ADD COLUMN     "capacity" INTEGER;

-- CreateTable
CREATE TABLE "duplicate_dismissals" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "party_a_id" UUID NOT NULL,
    "party_b_id" UUID NOT NULL,
    "by_member_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "duplicate_dismissals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" "audit_action" NOT NULL,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "duplicate_dismissals_party_b_id_idx" ON "duplicate_dismissals"("party_b_id");

-- CreateIndex
CREATE INDEX "duplicate_dismissals_wedding_id_idx" ON "duplicate_dismissals"("wedding_id");

-- CreateIndex
CREATE UNIQUE INDEX "duplicate_dismissals_party_a_id_party_b_id_key" ON "duplicate_dismissals"("party_a_id", "party_b_id");

-- CreateIndex
CREATE INDEX "audit_logs_wedding_id_at_idx" ON "audit_logs"("wedding_id", "at");

-- AddForeignKey
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_party_a_id_fkey" FOREIGN KEY ("party_a_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duplicate_dismissals" ADD CONSTRAINT "duplicate_dismissals_party_b_id_fkey" FOREIGN KEY ("party_b_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

