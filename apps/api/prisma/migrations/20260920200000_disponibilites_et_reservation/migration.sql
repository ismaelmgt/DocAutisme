-- L'ordre généré par `migrate diff` plaçait la refonte de l'énumération avant
-- la création de la table qui la porte. Réordonné à la main : on démonte
-- l'ancien modèle, on refait les types, puis on crée les nouvelles tables.

-- DropForeignKey
ALTER TABLE "appointment_requests" DROP CONSTRAINT "appointment_requests_childId_fkey";
ALTER TABLE "appointment_requests" DROP CONSTRAINT "appointment_requests_conversationId_fkey";
ALTER TABLE "messages" DROP CONSTRAINT "messages_appointmentId_fkey";

-- DropTable
DROP TABLE "appointment_requests";

-- AlterEnum : plus aucune table ne porte le type, on le refait à neuf.
DROP TYPE "AppointmentStatus";
CREATE TYPE "AppointmentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED_BY_PARENT', 'CANCELLED_BY_PRO', 'HONORED', 'NO_SHOW');

-- AlterEnum : la messagerie ne transporte plus la négociation du rendez-vous.
BEGIN;
CREATE TYPE "MessageKind_new" AS ENUM ('TEXT', 'APPOINTMENT');
ALTER TABLE "public"."messages" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "messages" ALTER COLUMN "kind" TYPE "MessageKind_new" USING ("kind"::text::"MessageKind_new");
ALTER TYPE "MessageKind" RENAME TO "MessageKind_old";
ALTER TYPE "MessageKind_new" RENAME TO "MessageKind";
DROP TYPE "public"."MessageKind_old";
ALTER TABLE "messages" ALTER COLUMN "kind" SET DEFAULT 'TEXT';
COMMIT;

-- DropEnum : les demi-journées étaient un vœu, pas un créneau.
DROP TYPE "AvailabilitySlot";

-- AlterTable
ALTER TABLE "specialists" ADD COLUMN     "autoConfirmBookings" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "availability_rules" (
    "id" UUID NOT NULL,
    "specialistId" UUID NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "startMinute" SMALLINT NOT NULL,
    "endMinute" SMALLINT NOT NULL,
    "consultationType" "ConsultationType" NOT NULL,
    "slotMinutes" SMALLINT NOT NULL,
    "breakMinutes" SMALLINT NOT NULL DEFAULT 0,
    "validFrom" DATE,
    "validUntil" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "availability_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_exceptions" (
    "id" UUID NOT NULL,
    "specialistId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "startMinute" SMALLINT,
    "endMinute" SMALLINT,
    "isOpening" BOOLEAN NOT NULL DEFAULT false,
    "consultationType" "ConsultationType",
    "slotMinutes" SMALLINT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "availability_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "specialistId" UUID NOT NULL,
    "parentId" UUID NOT NULL,
    "childId" UUID,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "consultationType" "ConsultationType" NOT NULL,
    "purpose" "AppointmentPurpose" NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'PENDING',
    "parentNote" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "availability_rules_specialistId_weekday_idx" ON "availability_rules"("specialistId", "weekday");

-- CreateIndex
CREATE INDEX "availability_exceptions_specialistId_date_idx" ON "availability_exceptions"("specialistId", "date");

-- CreateIndex
CREATE INDEX "appointments_specialistId_startsAt_idx" ON "appointments"("specialistId", "startsAt");

-- CreateIndex
CREATE INDEX "appointments_parentId_startsAt_idx" ON "appointments"("parentId", "startsAt");

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_specialistId_fkey" FOREIGN KEY ("specialistId") REFERENCES "specialists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_specialistId_fkey" FOREIGN KEY ("specialistId") REFERENCES "specialists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_specialistId_fkey" FOREIGN KEY ("specialistId") REFERENCES "specialists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_childId_fkey" FOREIGN KEY ("childId") REFERENCES "children"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un créneau ne peut être tenu que par un rendez-vous vivant : l'unicité
-- partielle laisse réserver à nouveau après une annulation ou un refus.
CREATE UNIQUE INDEX "appointments_slot_unique"
  ON "appointments" ("specialistId", "startsAt")
  WHERE "status" IN ('PENDING', 'CONFIRMED');
