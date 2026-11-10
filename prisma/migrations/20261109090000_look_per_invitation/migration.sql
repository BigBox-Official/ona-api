-- The look moves from the wedding to each invitation (DESIGN §19.13).

-- AlterTable
ALTER TABLE "invitations"
    ADD COLUMN "name_style" "name_style" NOT NULL DEFAULT 'great_vibes',
    ADD COLUMN "emblem" "emblem" NOT NULL DEFAULT 'monogram',
    ADD COLUMN "theme" "theme" NOT NULL DEFAULT 'woven',
    ADD COLUMN "palette" "palette" NOT NULL DEFAULT 'clay',
    ADD COLUMN "music_track_id" UUID;

-- Every invitation takes its wedding's look, with its own theme or palette override if it had one.
UPDATE "invitations" i
SET "name_style"     = w."name_style",
    "emblem"         = w."emblem",
    "theme"          = COALESCE(i."theme_override", w."theme"),
    "palette"        = COALESCE(i."palette_override", w."palette"),
    "music_track_id" = w."music_track_id"
FROM "weddings" w
WHERE w."id" = i."wedding_id";

-- AlterTable
ALTER TABLE "invitations" DROP COLUMN "theme_override",
    DROP COLUMN "palette_override";

-- DropForeignKey
ALTER TABLE "weddings" DROP CONSTRAINT "weddings_music_track_id_fkey";

-- AlterTable
ALTER TABLE "weddings" DROP COLUMN "name_style",
    DROP COLUMN "emblem",
    DROP COLUMN "theme",
    DROP COLUMN "palette",
    DROP COLUMN "music_track_id";

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_music_track_id_fkey" FOREIGN KEY ("music_track_id") REFERENCES "music_tracks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
