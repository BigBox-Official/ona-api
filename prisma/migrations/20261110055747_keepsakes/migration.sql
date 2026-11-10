-- CreateEnum
CREATE TYPE "keepsake_status" AS ENUM ('queued', 'making', 'ready', 'failed', 'expired');

-- AlterEnum
ALTER TYPE "audit_action" ADD VALUE 'keepsake';

-- CreateTable
CREATE TABLE "keepsakes" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "requested_by_user_id" UUID NOT NULL,
    "status" "keepsake_status" NOT NULL DEFAULT 'queued',
    "options" JSONB NOT NULL,
    "pages" INTEGER,
    "bytes" INTEGER,
    "file_key" TEXT,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "keepsakes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "keepsakes_wedding_id_created_at_idx" ON "keepsakes"("wedding_id", "created_at");

-- CreateIndex
CREATE INDEX "keepsakes_status_expires_at_idx" ON "keepsakes"("status", "expires_at");

-- AddForeignKey
ALTER TABLE "keepsakes" ADD CONSTRAINT "keepsakes_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
