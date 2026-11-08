-- Who sent a helper's invite.
ALTER TABLE "wedding_members" ADD COLUMN "invited_by_id" UUID;
ALTER TABLE "wedding_members" ADD CONSTRAINT "wedding_members_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "wedding_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
