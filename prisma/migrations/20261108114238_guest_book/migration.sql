-- CreateEnum
CREATE TYPE "party_side" AS ENUM ('bride', 'groom', 'both');

-- CreateEnum
CREATE TYPE "party_source" AS ENUM ('host', 'contributor', 'open_link', 'import');

-- CreateEnum
CREATE TYPE "party_approval" AS ENUM ('none', 'pending', 'approved', 'declined');

-- CreateEnum
CREATE TYPE "member_type" AS ENUM ('adult', 'child');

-- CreateEnum
CREATE TYPE "diet" AS ENUM ('vegetarian', 'vegan', 'halal', 'kosher', 'gluten_free', 'dairy_free', 'nut_allergy', 'shellfish_allergy', 'other');

-- CreateEnum
CREATE TYPE "rsvp_response" AS ENUM ('none', 'attending', 'declined');

-- CreateEnum
CREATE TYPE "activity_kind" AS ENUM ('added', 'edited', 'invited', 'uninvited', 'marked_sent', 'unmarked_sent', 'removed', 'restored');

-- CreateTable
CREATE TABLE "parties" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "side" "party_side" NOT NULL DEFAULT 'both',
    "allowance" INTEGER NOT NULL DEFAULT 0,
    "source" "party_source" NOT NULL DEFAULT 'host',
    "added_by_member_id" UUID,
    "approval" "party_approval" NOT NULL DEFAULT 'none',
    "possible_duplicate_of_id" UUID,
    "search_text" TEXT NOT NULL,
    "import_id" UUID,
    "import_row" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "members" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "type" "member_type" NOT NULL DEFAULT 'adult',
    "diet" "diet"[] DEFAULT ARRAY[]::"diet"[],
    "diet_note" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "party_invitations" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "invitation_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "response" "rsvp_response" NOT NULL DEFAULT 'none',
    "sent_at" TIMESTAMPTZ(3),
    "first_opened_at" TIMESTAMPTZ(3),
    "last_opened_at" TIMESTAMPTZ(3),
    "replied_at" TIMESTAMPTZ(3),
    "song" JSONB,
    "message" TEXT,
    "pending_approval" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "party_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendees" (
    "party_invitation_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,

    CONSTRAINT "attendees_pkey" PRIMARY KEY ("party_invitation_id","member_id")
);

-- CreateTable
CREATE TABLE "activities" (
    "id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "invitation_id" UUID,
    "kind" "activity_kind" NOT NULL,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "actor_member_id" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parties_wedding_id_deleted_at_name_idx" ON "parties"("wedding_id", "deleted_at", "name");

-- CreateIndex
CREATE INDEX "parties_wedding_id_deleted_at_created_at_idx" ON "parties"("wedding_id", "deleted_at", "created_at");

-- CreateIndex
CREATE INDEX "parties_wedding_id_phone_idx" ON "parties"("wedding_id", "phone");

-- CreateIndex
CREATE INDEX "parties_wedding_id_email_idx" ON "parties"("wedding_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "parties_wedding_id_import_id_import_row_key" ON "parties"("wedding_id", "import_id", "import_row");

-- CreateIndex
CREATE INDEX "members_party_id_position_idx" ON "members"("party_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "party_invitations_token_key" ON "party_invitations"("token");

-- CreateIndex
CREATE INDEX "party_invitations_invitation_id_idx" ON "party_invitations"("invitation_id");

-- CreateIndex
CREATE UNIQUE INDEX "party_invitations_party_id_invitation_id_key" ON "party_invitations"("party_id", "invitation_id");

-- CreateIndex
CREATE INDEX "attendees_member_id_idx" ON "attendees"("member_id");

-- CreateIndex
CREATE INDEX "activities_party_id_at_idx" ON "activities"("party_id", "at");

-- AddForeignKey
ALTER TABLE "parties" ADD CONSTRAINT "parties_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parties" ADD CONSTRAINT "parties_added_by_member_id_fkey" FOREIGN KEY ("added_by_member_id") REFERENCES "wedding_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parties" ADD CONSTRAINT "parties_possible_duplicate_of_id_fkey" FOREIGN KEY ("possible_duplicate_of_id") REFERENCES "parties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "members" ADD CONSTRAINT "members_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_invitations" ADD CONSTRAINT "party_invitations_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "party_invitations" ADD CONSTRAINT "party_invitations_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendees" ADD CONSTRAINT "attendees_party_invitation_id_fkey" FOREIGN KEY ("party_invitation_id") REFERENCES "party_invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendees" ADD CONSTRAINT "attendees_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_party_id_fkey" FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_invitation_id_fkey" FOREIGN KEY ("invitation_id") REFERENCES "invitations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_actor_member_id_fkey" FOREIGN KEY ("actor_member_id") REFERENCES "wedding_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
