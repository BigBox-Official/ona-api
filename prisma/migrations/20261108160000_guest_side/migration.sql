-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "activity_kind" ADD VALUE 'opened';
ALTER TYPE "activity_kind" ADD VALUE 'last_opened';
ALTER TYPE "activity_kind" ADD VALUE 'replied';

-- AlterTable
ALTER TABLE "party_invitations" ADD COLUMN     "edit_token_hash" TEXT,
ADD COLUMN     "source_open_link_id" UUID;

-- CreateTable
CREATE TABLE "open_links" (
    "id" UUID NOT NULL,
    "invitation_id" UUID NOT NULL,
    "default_for" UUID,
    "label" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "plus_ones" INTEGER,
    "cap" INTEGER,
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "close_on_reply_by" BOOLEAN NOT NULL DEFAULT false,
    "accepting" BOOLEAN NOT NULL DEFAULT true,
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "open_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "open_links_default_for_key" ON "open_links"("default_for");

-- CreateIndex
CREATE UNIQUE INDEX "open_links_code_key" ON "open_links"("code");

-- CreateIndex
CREATE INDEX "open_links_invitation_id_idx" ON "open_links"("invitation_id");

-- CreateIndex
CREATE UNIQUE INDEX "party_invitations_edit_token_hash_key" ON "party_invitations"("edit_token_hash");

-- CreateIndex
CREATE INDEX "party_invitations_source_open_link_id_idx" ON "party_invitations"("source_open_link_id");

-- AddForeignKey
ALTER TABLE "party_invitations" ADD CONSTRAINT "party_invitations_source_open_link_id_fkey" FOREIGN KEY ("source_open_link_id") REFERENCES "open_links"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_links" ADD CONSTRAINT "open_links_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

