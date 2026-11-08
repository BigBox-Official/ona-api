ALTER TYPE "activity_kind" ADD VALUE 'approved';
ALTER TYPE "activity_kind" ADD VALUE 'approval_declined';
ALTER TABLE "wedding_members" ADD COLUMN     "allowed_invitation_ids" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "invite_token_hash" TEXT,
ADD COLUMN     "plus_one_cap" INTEGER,
ADD COLUMN     "quota" INTEGER,
ADD COLUMN     "removed_at" TIMESTAMPTZ,
ADD COLUMN     "requires_approval" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "wedding_members_invite_token_hash_key" ON "wedding_members"("invite_token_hash");
