-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "wedding_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_at_idx" ON "audit_logs"("actor_user_id", "at");

