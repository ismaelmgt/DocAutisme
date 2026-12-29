-- Une notification ouverte quitte le centre, sans disparaître de l'historique.
ALTER TABLE "notifications" ADD COLUMN "dismissedAt" TIMESTAMP(3);
CREATE INDEX "notifications_userId_dismissedAt_idx" ON "notifications" ("userId", "dismissedAt");
