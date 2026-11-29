-- AlterEnum
ALTER TYPE "audit_action" ADD VALUE 'keepsake_photo';

-- CreateTable
CREATE TABLE "keepsake_photos" (
    "id" UUID NOT NULL,
    "wedding_id" UUID NOT NULL,
    "print_key" TEXT NOT NULL,
    "thumbnail_key" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "low_res" BOOLEAN NOT NULL,
    "uploaded_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "keepsake_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "keepsake_photos_wedding_id_key" ON "keepsake_photos"("wedding_id");

-- AddForeignKey
ALTER TABLE "keepsake_photos" ADD CONSTRAINT "keepsake_photos_wedding_id_fkey" FOREIGN KEY ("wedding_id") REFERENCES "weddings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
