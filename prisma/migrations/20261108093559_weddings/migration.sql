-- CreateEnum
CREATE TYPE "wedding_role" AS ENUM ('owner', 'cohost', 'planner', 'contributor');

-- CreateEnum
CREATE TYPE "name_style" AS ENUM ('great_vibes', 'pinyon', 'fraunces');

-- CreateEnum
CREATE TYPE "emblem" AS ENUM ('monogram', 'rings', 'chapel', 'mosque', 'chuppah', 'mandap', 'calabash', 'knot');

-- CreateEnum
CREATE TYPE "theme" AS ENUM ('woven', 'indigo');

-- CreateEnum
CREATE TYPE "palette" AS ENUM ('clay', 'forest');

-- CreateEnum
CREATE TYPE "retention" AS ENUM ('three_months', 'six_months', 'one_year', 'keep');

-- CreateEnum
CREATE TYPE "invitation_kind" AS ENUM ('traditional', 'white', 'civil', 'nikah', 'reception', 'other');

-- CreateEnum
CREATE TYPE "invitation_state" AS ENUM ('draft', 'live');

-- CreateEnum
CREATE TYPE "invitation_access" AS ENUM ('anyone', 'code');

-- CreateTable
CREATE TABLE "weddings" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name_a" TEXT NOT NULL,
    "name_b" TEXT NOT NULL,
    "name_style" "name_style" NOT NULL DEFAULT 'great_vibes',
    "emblem" "emblem" NOT NULL DEFAULT 'monogram',
    "theme" "theme" NOT NULL DEFAULT 'woven',
    "palette" "palette" NOT NULL DEFAULT 'clay',
    "music_track_id" UUID,
    "currency" CHAR(3) NOT NULL DEFAULT 'NGN',
    "retention" "retention" NOT NULL DEFAULT 'six_months',
    "timezone" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "client_draft_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "weddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "slug_aliases" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "slug_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wedding_members" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "user_id" UUID,
    "role" "wedding_role" NOT NULL,
    "display_name" TEXT,
    "phone" TEXT,
    "invited_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joined_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wedding_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "kind" "invitation_kind" NOT NULL,
    "name" TEXT,
    "date" DATE,
    "no_date_yet" BOOLEAN NOT NULL DEFAULT false,
    "timezone" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "state" "invitation_state" NOT NULL DEFAULT 'draft',
    "draft" JSONB NOT NULL,
    "published_hash" TEXT,
    "published_at" TIMESTAMPTZ,
    "published_version_id" UUID,
    "access" "invitation_access" NOT NULL DEFAULT 'anyone',
    "access_code" TEXT,
    "theme_override" "theme",
    "palette_override" "palette",
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitation_versions" (
    "id" UUID NOT NULL,
    "invitation_id" UUID NOT NULL,
    "content" JSONB NOT NULL,
    "hash" TEXT NOT NULL,
    "published_by_id" UUID,
    "published_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitation_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "music_tracks" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "version" TEXT,
    "duration_sec" INTEGER NOT NULL,
    "sample_url" TEXT NOT NULL,
    "opus_url" TEXT NOT NULL,
    "aac_url" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "music_tracks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "weddings_slug_key" ON "weddings"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "weddings_created_by_id_client_draft_id_key" ON "weddings"("created_by_id", "client_draft_id");

-- CreateIndex
CREATE UNIQUE INDEX "slug_aliases_slug_key" ON "slug_aliases"("slug");

-- CreateIndex
CREATE INDEX "slug_aliases_wedding_id_idx" ON "slug_aliases"("wedding_id");

-- CreateIndex
CREATE INDEX "wedding_members_user_id_idx" ON "wedding_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "wedding_members_wedding_id_user_id_key" ON "wedding_members"("wedding_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_published_version_id_key" ON "invitations"("published_version_id");

-- CreateIndex
CREATE INDEX "invitations_wedding_id_position_idx" ON "invitations"("wedding_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_wedding_id_slug_key" ON "invitations"("wedding_id", "slug");

-- CreateIndex
CREATE INDEX "invitation_versions_invitation_id_published_at_idx" ON "invitation_versions"("invitation_id", "published_at");

-- AddForeignKey
ALTER TABLE "weddings" ADD CONSTRAINT "weddings_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weddings" ADD CONSTRAINT "weddings_music_track_id_fkey" FOREIGN KEY ("music_track_id") REFERENCES "music_tracks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "slug_aliases" ADD CONSTRAINT "slug_aliases_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wedding_members" ADD CONSTRAINT "wedding_members_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wedding_members" ADD CONSTRAINT "wedding_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_published_version_id_fkey" FOREIGN KEY ("published_version_id") REFERENCES "invitation_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation_versions" ADD CONSTRAINT "invitation_versions_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation_versions" ADD CONSTRAINT "invitation_versions_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
