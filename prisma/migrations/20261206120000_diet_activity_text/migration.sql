-- Diets and activity kinds are plain text, validated by the backend against
-- `DIETS` and `ACTIVITY_KINDS` (`src/ona-domain/guest-book.ts`): adding one needs
-- no migration. Columns are cast in place, so existing rows keep their values.

-- The partial unique index that keeps one `last_opened` row per party and
-- invitation is dropped and rebuilt around the type change (its predicate
-- compares the old enum). Same statement block, so nothing writes in between.
DROP INDEX "activities_last_opened_key";

-- AlterTable (a default has to go before the column's type can change)
ALTER TABLE "members" ALTER COLUMN "diet" DROP DEFAULT;
ALTER TABLE "members" ALTER COLUMN "diet" TYPE TEXT[] USING "diet"::text[];
ALTER TABLE "members" ALTER COLUMN "diet" SET DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "activities" ALTER COLUMN "kind" TYPE TEXT USING "kind"::text;

CREATE UNIQUE INDEX "activities_last_opened_key"
  ON "activities" ("party_id", "invitation_id")
  WHERE "kind" = 'last_opened';

-- DropEnum
DROP TYPE "diet";
DROP TYPE "activity_kind";
