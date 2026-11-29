-- USD is the fallback currency for a wedding whose own currency has no prices
-- (placeholders, in cents, until an admin sets others).
INSERT INTO "keepsake_prices" ("id", "design", "currency", "amount", "updated_at") VALUES
  (gen_random_uuid(), 'classic', 'USD', 0, now()),
  (gen_random_uuid(), 'heirloom', 'USD', 1000, now()),
  (gen_random_uuid(), 'signature', 'USD', 2000, now())
ON CONFLICT ("design", "currency") DO NOTHING;
