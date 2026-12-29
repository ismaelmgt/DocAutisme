-- CreateEnum
CREATE TYPE "CredentialKind" AS ENUM ('DIPLOMA', 'REGISTRATION_CERTIFICATE', 'INSURANCE', 'OTHER');

-- AlterTable
ALTER TABLE "professional_verifications" ADD COLUMN     "specialization" "Specialization";

-- CreateTable
CREATE TABLE "verification_documents" (
    "id" UUID NOT NULL,
    "verificationId" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "kind" "CredentialKind" NOT NULL,
    "encrypted" BOOLEAN NOT NULL DEFAULT false,
    "kemCiphertext" BYTEA,
    "encryptionIv" BYTEA,
    "encryptionTag" BYTEA,
    "keyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "verification_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "verification_documents_storageKey_key" ON "verification_documents"("storageKey");

-- CreateIndex
CREATE INDEX "verification_documents_verificationId_idx" ON "verification_documents"("verificationId");

-- AddForeignKey
ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "professional_verifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
