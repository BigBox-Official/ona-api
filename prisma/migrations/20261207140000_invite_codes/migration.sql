-- The short code a helper can type instead of opening their link.
ALTER TABLE "wedding_members" ADD COLUMN "invite_code_hash" TEXT;
CREATE UNIQUE INDEX "wedding_members_invite_code_hash_key" ON "wedding_members"("invite_code_hash");
