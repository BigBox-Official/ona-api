-- Phone sign-in is gone (DESIGN-SYNC item 23b). There are no users yet, so its
-- sign-in methods, codes and sessions are deleted rather than carried over.
DELETE FROM "auth_identities" WHERE "provider" = 'phone';
DELETE FROM "sessions" WHERE "method" = 'phone';
DELETE FROM "otp_challenges" WHERE "kind" = 'phone';

-- A phone number is now an unproven contact: a unique one would let anyone claim
-- someone else's.
DROP INDEX "users_phone_key";

ALTER TABLE "otp_challenges" DROP COLUMN "channel";
