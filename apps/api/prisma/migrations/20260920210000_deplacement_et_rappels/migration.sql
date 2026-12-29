-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('TWO_DAYS', 'ONE_DAY');

-- AlterEnum
ALTER TYPE "AppointmentStatus" ADD VALUE 'RESCHEDULED';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "outcomeAt" TIMESTAMP(3),
ADD COLUMN     "rescheduledFromId" UUID;

-- CreateTable
CREATE TABLE "reminders" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reminders_dueAt_deliveredAt_idx" ON "reminders"("dueAt", "deliveredAt");

-- CreateIndex
CREATE UNIQUE INDEX "reminders_appointmentId_kind_key" ON "reminders"("appointmentId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_rescheduledFromId_key" ON "appointments"("rescheduledFromId");

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_rescheduledFromId_fkey" FOREIGN KEY ("rescheduledFromId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

