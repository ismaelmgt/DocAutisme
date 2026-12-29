-- CreateEnum
CREATE TYPE "CarePathwayStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'INTERRUPTED');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "carePathwayId" UUID;

-- CreateTable
CREATE TABLE "care_pathways" (
    "id" UUID NOT NULL,
    "childId" UUID NOT NULL,
    "specialistId" UUID NOT NULL,
    "parentId" UUID NOT NULL,
    "purpose" "AppointmentPurpose" NOT NULL,
    "status" "CarePathwayStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "care_pathways_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "care_pathways_parentId_status_idx" ON "care_pathways"("parentId", "status");

-- CreateIndex
CREATE INDEX "care_pathways_specialistId_status_idx" ON "care_pathways"("specialistId", "status");

-- CreateIndex
CREATE INDEX "care_pathways_childId_idx" ON "care_pathways"("childId");

-- CreateIndex
CREATE INDEX "appointments_carePathwayId_startsAt_idx" ON "appointments"("carePathwayId", "startsAt");

-- AddForeignKey
ALTER TABLE "care_pathways" ADD CONSTRAINT "care_pathways_childId_fkey" FOREIGN KEY ("childId") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_pathways" ADD CONSTRAINT "care_pathways_specialistId_fkey" FOREIGN KEY ("specialistId") REFERENCES "specialists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_pathways" ADD CONSTRAINT "care_pathways_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_carePathwayId_fkey" FOREIGN KEY ("carePathwayId") REFERENCES "care_pathways"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un seul suivi en cours par enfant et par praticien : deux prises en charge
-- actives en parallèle n'auraient aucun sens, et l'unicité partielle laisse
-- rouvrir un suivi après clôture.
CREATE UNIQUE INDEX "care_pathways_active_unique"
  ON "care_pathways" ("childId", "specialistId")
  WHERE "status" = 'ACTIVE';
