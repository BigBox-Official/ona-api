CREATE TABLE "transaction_refunds" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "provider_refund_id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transaction_refunds_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "transaction_refunds_transaction_id_provider_refund_id_key" ON "transaction_refunds"("transaction_id", "provider_refund_id");

ALTER TABLE "transaction_refunds" ADD CONSTRAINT "transaction_refunds_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
