-- CreateTable
CREATE TABLE "payment_currencies" (
    "currency" CHAR(3) NOT NULL,
    "provider" "purchase_provider" NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_currencies_pkey" PRIMARY KEY ("currency")
);
