-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'APPOINTMENT_REQUEST', 'SLOT_PROPOSAL');

-- CreateEnum
CREATE TYPE "AppointmentPurpose" AS ENUM ('FIRST_ASSESSMENT', 'REGULAR_FOLLOWUP', 'SECOND_OPINION', 'PARENT_GUIDANCE');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('PENDING', 'SLOT_PROPOSED', 'CONFIRMED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AvailabilitySlot" AS ENUM ('MONDAY_AM', 'MONDAY_PM', 'TUESDAY_AM', 'TUESDAY_PM', 'WEDNESDAY_AM', 'WEDNESDAY_PM', 'THURSDAY_AM', 'THURSDAY_PM', 'FRIDAY_AM', 'FRIDAY_PM', 'SATURDAY_AM');

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "appointmentId" UUID,
ADD COLUMN     "kind" "MessageKind" NOT NULL DEFAULT 'TEXT';

-- CreateTable
CREATE TABLE "appointment_requests" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "childId" UUID,
    "purpose" "AppointmentPurpose" NOT NULL,
    "consultationType" "ConsultationType" NOT NULL,
    "availability" "AvailabilitySlot"[],
    "message" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'PENDING',
    "proposedSlot" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "proposalNote" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "appointment_requests_conversationId_createdAt_idx" ON "appointment_requests"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "appointment_requests_status_idx" ON "appointment_requests"("status");

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointment_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_requests" ADD CONSTRAINT "appointment_requests_childId_fkey" FOREIGN KEY ("childId") REFERENCES "children"("id") ON DELETE SET NULL ON UPDATE CASCADE;
