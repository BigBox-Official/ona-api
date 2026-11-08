-- One "last opened" activity row per party per invitation: later opens update
-- it instead of adding rows. Prisma can't declare a partial index, so it lives
-- here; keep it when generating later migrations (a schema diff will offer to
-- drop it). Separate from the migration that adds the enum value, because
-- Postgres can't use a new enum value in the transaction that adds it.
CREATE UNIQUE INDEX "activities_last_opened_key"
  ON "activities" ("party_id", "invitation_id")
  WHERE "kind" = 'last_opened';
