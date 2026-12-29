-- CreateEnum
CREATE TYPE "CalendarProvider" AS ENUM ('GOOGLE');

-- CreateEnum
CREATE TYPE "ShareStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "googleEmail" TEXT,
ADD COLUMN     "googleSubject" TEXT;

-- CreateTable
CREATE TABLE "calendar_links" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "provider" "CalendarProvider" NOT NULL DEFAULT 'GOOGLE',
    "googleEmail" TEXT NOT NULL,
    "googleSubject" TEXT NOT NULL,
    "refreshTokenSealed" BYTEA NOT NULL,
    "calendarId" TEXT,
    "syncEnabled" BOOLEAN NOT NULL DEFAULT true,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3),
    "lastSyncError" TEXT,

    CONSTRAINT "calendar_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "calendarLinkId" UUID NOT NULL,
    "externalEventId" TEXT,
    "shareId" UUID,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "child_calendar_shares" (
    "id" UUID NOT NULL,
    "childId" UUID NOT NULL,
    "invitedById" UUID NOT NULL,
    "invitedEmail" TEXT NOT NULL,
    "invitedName" TEXT,
    "status" "ShareStatus" NOT NULL DEFAULT 'PENDING',
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedById" UUID,
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "child_calendar_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "calendar_links_userId_key" ON "calendar_links"("userId");

-- CreateIndex
CREATE INDEX "calendar_events_calendarLinkId_removedAt_idx" ON "calendar_events"("calendarLinkId", "removedAt");

-- CreateIndex
CREATE INDEX "calendar_events_shareId_idx" ON "calendar_events"("shareId");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_events_appointmentId_calendarLinkId_key" ON "calendar_events"("appointmentId", "calendarLinkId");

-- CreateIndex
CREATE UNIQUE INDEX "child_calendar_shares_tokenHash_key" ON "child_calendar_shares"("tokenHash");

-- CreateIndex
CREATE INDEX "child_calendar_shares_childId_status_idx" ON "child_calendar_shares"("childId", "status");

-- CreateIndex
CREATE INDEX "child_calendar_shares_acceptedById_status_idx" ON "child_calendar_shares"("acceptedById", "status");

-- CreateIndex
CREATE INDEX "child_calendar_shares_invitedEmail_status_idx" ON "child_calendar_shares"("invitedEmail", "status");

-- CreateIndex
CREATE UNIQUE INDEX "users_googleSubject_key" ON "users"("googleSubject");

-- AddForeignKey
ALTER TABLE "calendar_links" ADD CONSTRAINT "calendar_links_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_calendarLinkId_fkey" FOREIGN KEY ("calendarLinkId") REFERENCES "calendar_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "child_calendar_shares"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_calendar_shares" ADD CONSTRAINT "child_calendar_shares_childId_fkey" FOREIGN KEY ("childId") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_calendar_shares" ADD CONSTRAINT "child_calendar_shares_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_calendar_shares" ADD CONSTRAINT "child_calendar_shares_acceptedById_fkey" FOREIGN KEY ("acceptedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

