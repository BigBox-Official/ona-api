-- AlterEnum
ALTER TYPE "purchase_status" ADD VALUE 'pending';

-- AlterTable
ALTER TABLE "keepsake_purchases" ADD COLUMN     "paid_at" TIMESTAMPTZ(3);
