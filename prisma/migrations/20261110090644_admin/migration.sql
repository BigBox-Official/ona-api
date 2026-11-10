-- AlterEnum
ALTER TYPE "audit_action" ADD VALUE 'admin';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "suspended_at" TIMESTAMPTZ,
ADD COLUMN     "suspended_reason" TEXT;

-- AlterTable
ALTER TABLE "weddings" ADD COLUMN     "suspended_at" TIMESTAMPTZ,
ADD COLUMN     "suspended_reason" TEXT;
