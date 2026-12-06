-- Catalogue values are plain text, validated by the backend against the lists in
-- `src/ona-domain` (`AUTH_PROVIDERS`, `SESSION_METHODS`, `OTP_PURPOSES`,
-- `OTP_CHANNELS`, `NAME_STYLES`, `EMBLEMS`, `THEMES`, `PALETTES`,
-- `INVITATION_KINDS`, `KEEPSAKE_DESIGNS`, `AUDIT_ACTIONS`): adding a value needs
-- no migration, and a retired one stays valid for the rows that hold it.
-- Every column is cast in place, so existing rows keep their values (and the
-- stored OTP purposes keep their hyphens: 'change-phone', 'find-rsvp').

-- AlterTable
ALTER TABLE "auth_identities" ALTER COLUMN "provider" TYPE TEXT USING "provider"::text;

-- AlterTable
ALTER TABLE "sessions" ALTER COLUMN "method" TYPE TEXT USING "method"::text;

-- AlterTable
ALTER TABLE "otp_challenges"
  ALTER COLUMN "purpose" TYPE TEXT USING "purpose"::text,
  ALTER COLUMN "channel" TYPE TEXT USING "channel"::text;

-- AlterTable (a default has to go before the column's type can change)
ALTER TABLE "invitations"
  ALTER COLUMN "name_style" DROP DEFAULT,
  ALTER COLUMN "emblem" DROP DEFAULT,
  ALTER COLUMN "theme" DROP DEFAULT,
  ALTER COLUMN "palette" DROP DEFAULT;

ALTER TABLE "invitations"
  ALTER COLUMN "kind" TYPE TEXT USING "kind"::text,
  ALTER COLUMN "name_style" TYPE TEXT USING "name_style"::text,
  ALTER COLUMN "emblem" TYPE TEXT USING "emblem"::text,
  ALTER COLUMN "theme" TYPE TEXT USING "theme"::text,
  ALTER COLUMN "palette" TYPE TEXT USING "palette"::text;

ALTER TABLE "invitations"
  ALTER COLUMN "name_style" SET DEFAULT 'great_vibes',
  ALTER COLUMN "emblem" SET DEFAULT 'monogram',
  ALTER COLUMN "theme" SET DEFAULT 'woven',
  ALTER COLUMN "palette" SET DEFAULT 'clay';

-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "action" TYPE TEXT USING "action"::text;

-- AlterTable
ALTER TABLE "keepsake_purchases" ALTER COLUMN "design" TYPE TEXT USING "design"::text;

-- AlterTable
ALTER TABLE "keepsake_prices" ALTER COLUMN "design" TYPE TEXT USING "design"::text;

-- DropEnum
DROP TYPE "auth_provider";
DROP TYPE "session_method";
DROP TYPE "otp_purpose";
DROP TYPE "otp_channel";
DROP TYPE "name_style";
DROP TYPE "emblem";
DROP TYPE "theme";
DROP TYPE "palette";
DROP TYPE "invitation_kind";
DROP TYPE "audit_action";
DROP TYPE "keepsake_design";
