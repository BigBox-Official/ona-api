-- AlterTable
ALTER TABLE "contact_messages" ALTER COLUMN "topic" TYPE TEXT USING "topic"::text;

-- DropEnum
DROP TYPE "contact_topic";
