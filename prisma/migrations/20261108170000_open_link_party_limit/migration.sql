-- Clearer name: it limits parties coming through the link, not guests.
ALTER TABLE "open_links" RENAME COLUMN "cap" TO "party_limit";
