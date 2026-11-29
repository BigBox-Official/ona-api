-- AlterTable
ALTER TABLE "keepsakes" ADD COLUMN "share_code" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "keepsakes_share_code_key" ON "keepsakes"("share_code");
