-- Accès aux coordonnées et à la réservation : un parent inscrit voit
-- l'annuaire entier, mais ces deux actions demandent un déblocage.

CREATE TYPE "UnlockScope" AS ENUM ('SPECIALIST', 'ALL');

CREATE TABLE "contact_unlocks" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "scope" "UnlockScope" NOT NULL,
  "specialistId" UUID,
  "expiresAt" TIMESTAMP(3),
  "source" TEXT NOT NULL DEFAULT 'staff',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_unlocks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "contact_unlocks_userId_scope_idx" ON "contact_unlocks" ("userId", "scope");
CREATE INDEX "contact_unlocks_userId_specialistId_idx" ON "contact_unlocks" ("userId", "specialistId");

ALTER TABLE "contact_unlocks"
  ADD CONSTRAINT "contact_unlocks_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "contact_unlocks"
  ADD CONSTRAINT "contact_unlocks_specialistId_fkey"
  FOREIGN KEY ("specialistId") REFERENCES "specialists" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Un achat unique ne se duplique pas pour un même praticien.
CREATE UNIQUE INDEX "contact_unlocks_user_specialist_unique"
  ON "contact_unlocks" ("userId", "specialistId")
  WHERE "specialistId" IS NOT NULL;
