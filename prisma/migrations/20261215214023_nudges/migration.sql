-- AlterTable
ALTER TABLE "users" ADD COLUMN     "helper_signup" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nudges_off" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "nudge_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "wedding_id" UUID,
    "stage" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "holdout" BOOLEAN NOT NULL DEFAULT false,
    "skipped" BOOLEAN NOT NULL DEFAULT false,
    "answer" TEXT,
    "detail" TEXT,
    "answered_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "came_back_at" TIMESTAMPTZ,

    CONSTRAINT "nudge_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "nudge_logs_user_id_sent_at_idx" ON "nudge_logs"("user_id", "sent_at");

-- CreateIndex
CREATE UNIQUE INDEX "nudge_logs_user_id_wedding_id_stage_step_key" ON "nudge_logs"("user_id", "wedding_id", "stage", "step");

-- AddForeignKey
ALTER TABLE "nudge_logs" ADD CONSTRAINT "nudge_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nudge_logs" ADD CONSTRAINT "nudge_logs_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Stage A has no wedding, and NULLs are distinct in a unique index, so the
-- one above can't stop a second row for the same step: this one does.
CREATE UNIQUE INDEX "nudge_logs_no_wedding_key" ON "nudge_logs"("user_id", "stage", "step") WHERE "wedding_id" IS NULL;
