-- CreateEnum
CREATE TYPE "notice_kind" AS ENUM ('info', 'good', 'heads', 'important');

-- CreateEnum
CREATE TYPE "notice_dismiss" AS ENUM ('never', 'forever', 'snooze');

-- CreateTable
CREATE TABLE "notices" (
    "id" UUID NOT NULL,
    "kind" "notice_kind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link_label" TEXT,
    "link_to" TEXT,
    "platforms" "platform"[],
    "before_sign_in" BOOLEAN NOT NULL DEFAULT false,
    "below_version" TEXT,
    "dismiss" "notice_dismiss" NOT NULL,
    "snooze_hours" INTEGER,
    "starts_at" TIMESTAMPTZ NOT NULL,
    "ends_at" TIMESTAMPTZ,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_versions" (
    "platform" "platform" NOT NULL,
    "latest" TEXT NOT NULL,
    "required" TEXT NOT NULL,
    "notes" TEXT[],
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "app_versions_pkey" PRIMARY KEY ("platform")
);

-- CreateTable
CREATE TABLE "maintenance" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "is_on" BOOLEAN NOT NULL DEFAULT false,
    "message" TEXT,
    "until" TEXT,
    "changed_by_id" UUID,
    "changed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notices_active_starts_at_idx" ON "notices"("active", "starts_at");

-- One row only: the switch is a single setting.
ALTER TABLE "maintenance" ADD CONSTRAINT "maintenance_single_row" CHECK ("id" = 1);
