-- CreateEnum
CREATE TYPE "SpecialistPlan" AS ENUM ('FREE', 'PREMIUM');

-- DropForeignKey
ALTER TABLE "entitlements" DROP CONSTRAINT "entitlements_specialistId_fkey";

-- DropForeignKey
ALTER TABLE "entitlements" DROP CONSTRAINT "entitlements_userId_fkey";

-- DropForeignKey
ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_userId_fkey";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "credits";

-- DropTable
DROP TABLE "entitlements";

-- DropTable
DROP TABLE "subscriptions";

-- DropEnum
DROP TYPE "EntitlementKind";

-- DropEnum
DROP TYPE "EntitlementSource";

-- DropEnum
DROP TYPE "PlanId";

-- CreateTable
CREATE TABLE "specialist_subscriptions" (
    "id" UUID NOT NULL,
    "specialistId" UUID NOT NULL,
    "plan" "SpecialistPlan" NOT NULL DEFAULT 'FREE',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "externalReference" TEXT,
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "specialist_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "specialist_subscriptions_specialistId_key" ON "specialist_subscriptions"("specialistId");

-- CreateIndex
CREATE UNIQUE INDEX "specialist_subscriptions_externalReference_key" ON "specialist_subscriptions"("externalReference");

-- CreateIndex
CREATE INDEX "specialist_subscriptions_status_idx" ON "specialist_subscriptions"("status");

-- AddForeignKey
ALTER TABLE "specialist_subscriptions" ADD CONSTRAINT "specialist_subscriptions_specialistId_fkey" FOREIGN KEY ("specialistId") REFERENCES "specialists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

