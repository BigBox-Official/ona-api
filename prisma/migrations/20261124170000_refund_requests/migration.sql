CREATE TABLE "transaction_refund_requests" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "requested_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),
    "resolution" TEXT,
    CONSTRAINT "transaction_refund_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "transaction_refund_requests_transaction_id_resolved_at_idx" ON "transaction_refund_requests"("transaction_id", "resolved_at");

ALTER TABLE "transaction_refund_requests" ADD CONSTRAINT "transaction_refund_requests_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
