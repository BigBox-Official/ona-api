-- Codes go to a phone or an email now: the column holds either, and `kind` says which.
ALTER TABLE "otp_challenges" RENAME COLUMN "phone" TO "target";
ALTER TABLE "otp_challenges" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'phone';
ALTER TABLE "otp_challenges" ALTER COLUMN "kind" DROP DEFAULT;
ALTER INDEX "otp_challenges_phone_purpose_created_at_idx" RENAME TO "otp_challenges_target_purpose_created_at_idx";
