-- Notifications : chaque interaction laisse une trace chez l'autre partie.

CREATE TYPE "NotificationKind" AS ENUM (
  'APPOINTMENT_REQUESTED',
  'APPOINTMENT_CONFIRMED',
  'APPOINTMENT_DECLINED',
  'APPOINTMENT_CANCELLED',
  'APPOINTMENT_RESCHEDULED',
  'APPOINTMENT_COMPLETED',
  'APPOINTMENT_REMINDER',
  'MESSAGE_RECEIVED',
  'REVIEW_RECEIVED',
  'FAVORITE_ADDED',
  'PATHWAY_UPDATED',
  'VERIFICATION_APPROVED',
  'VERIFICATION_REJECTED'
);

CREATE TYPE "NotificationTarget" AS ENUM (
  'APPOINTMENT',
  'CONVERSATION',
  'PATHWAY',
  'SPECIALIST'
);

CREATE TABLE "notifications" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "kind" "NotificationKind" NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "targetType" "NotificationTarget",
  "targetId" UUID,
  "readAt" TIMESTAMP(3),
  "emailedAt" TIMESTAMP(3),
  "emailError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notifications_userId_readAt_idx" ON "notifications" ("userId", "readAt");
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications" ("userId", "createdAt");

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
