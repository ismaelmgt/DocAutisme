-- Rôle d'un tiers dans l'entourage de l'enfant.
CREATE TYPE "RelativeRole" AS ENUM (
  'SECOND_PARENT', 'GRANDPARENT', 'SIBLING', 'AUNT_UNCLE',
  'CAREGIVER', 'FAMILY_FRIEND', 'OTHER'
);

-- Fiche d'un proche. L'adresse e-mail est facultative : elle ne conditionne que
-- l'invitation au partage d'agenda, pas l'existence de la fiche.
CREATE TABLE "relatives" (
  "id" UUID NOT NULL,
  "parentId" UUID NOT NULL,
  "childId" UUID,
  "firstName" TEXT NOT NULL,
  "lastName" TEXT NOT NULL,
  "role" "RelativeRole" NOT NULL,
  "phone" TEXT,
  "email" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "relatives_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "relatives_parentId_idx" ON "relatives"("parentId");

ALTER TABLE "relatives" ADD CONSTRAINT "relatives_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "relatives" ADD CONSTRAINT "relatives_childId_fkey"
  FOREIGN KEY ("childId") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;
