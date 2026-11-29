-- Our reference is `transaction_ref`; the provider's own id for the payment is new.
ALTER TABLE "keepsake_purchases" RENAME COLUMN "provider_ref" TO "transaction_ref";
ALTER INDEX "keepsake_purchases_provider_ref_key" RENAME TO "keepsake_purchases_transaction_ref_key";
ALTER TABLE "keepsake_purchases" ADD COLUMN "payment_provider_ref" TEXT;
CREATE INDEX "keepsake_purchases_provider_payment_provider_ref_idx" ON "keepsake_purchases"("provider", "payment_provider_ref");
