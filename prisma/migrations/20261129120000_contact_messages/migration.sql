-- CreateEnum
CREATE TYPE "contact_topic" AS ENUM ('wedding', 'payment', 'account', 'privacy', 'other');

-- CreateEnum
CREATE TYPE "contact_status" AS ENUM ('new', 'read', 'done');

-- CreateTable
CREATE TABLE "contact_messages" (
    "id" UUID NOT NULL,
    "topic" "contact_topic" NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "wedding_link" TEXT,
    "message" TEXT NOT NULL,
    "recaptcha_score" DOUBLE PRECISION,
    "status" "contact_status" NOT NULL DEFAULT 'new',
    "handled_by_user_id" UUID,
    "handled_at" TIMESTAMPTZ(3),
    "emailed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contact_messages_status_created_at_idx" ON "contact_messages"("status", "created_at");
