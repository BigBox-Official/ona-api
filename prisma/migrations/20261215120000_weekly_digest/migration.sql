-- A weekly digest next to the daily one; a new member's default becomes the daily digest.
ALTER TYPE "notify_frequency" ADD VALUE 'weekly';
ALTER TABLE "notification_settings" ALTER COLUMN "frequency" SET DEFAULT 'digest';
