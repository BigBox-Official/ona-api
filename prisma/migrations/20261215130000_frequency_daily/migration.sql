-- The daily digest is called daily (nothing was stored under the old name yet, apart from development data).
ALTER TYPE "notify_frequency" RENAME VALUE 'digest' TO 'daily';
