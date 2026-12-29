-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('NOT_SUBMITTED', 'CHECKING', 'PROVISIONAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LegalForm" AS ENUM ('COMPANY', 'INDEPENDENT_PRACTITIONER');

-- CreateTable
CREATE TABLE "professional_verifications" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "legalForm" "LegalForm" NOT NULL,
    "declaredName" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "siren" TEXT,
    "rppsNumber" TEXT,
    "adeliNumber" TEXT,
    "status" "VerificationStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
    "checks" JSONB,
    "checkedAt" TIMESTAMP(3),
    "registryName" TEXT,
    "registryState" TEXT,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "professional_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "professional_verifications_userId_key" ON "professional_verifications"("userId");

-- CreateIndex
CREATE INDEX "professional_verifications_status_idx" ON "professional_verifications"("status");

-- AddForeignKey
ALTER TABLE "professional_verifications" ADD CONSTRAINT "professional_verifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
