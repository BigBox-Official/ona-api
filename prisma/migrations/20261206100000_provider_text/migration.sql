-- The payment provider is plain text, validated by the backend
-- (`PAYMENT_PROVIDERS`): a Postgres enum can't drop a value, and every payment
-- keeps its provider for good. Existing rows keep their values.

-- AlterTable
ALTER TABLE "transactions" ALTER COLUMN "provider" TYPE TEXT USING "provider"::text;

-- AlterTable
ALTER TABLE "payment_currencies" ALTER COLUMN "provider" TYPE TEXT USING "provider"::text;

-- DropEnum
DROP TYPE "purchase_provider";
