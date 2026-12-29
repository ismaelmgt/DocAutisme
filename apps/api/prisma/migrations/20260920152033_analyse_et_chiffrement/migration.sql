-- CreateEnum
CREATE TYPE "DocumentScanStatus" AS ENUM ('PENDING', 'CLEAN', 'FLAGGED', 'UNSCANNABLE', 'REPORTED');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('INAPPROPRIATE_CONTENT', 'NOT_RELATED', 'PERSONAL_DATA_LEAK', 'SUSPECTED_ILLEGAL', 'OTHER');

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "encrypted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "encryptionIv" BYTEA,
ADD COLUMN     "encryptionTag" BYTEA,
ADD COLUMN     "kemCiphertext" BYTEA,
ADD COLUMN     "keyId" TEXT,
ADD COLUMN     "scanMatches" TEXT[],
ADD COLUMN     "scanNote" TEXT,
ADD COLUMN     "scanStatus" "DocumentScanStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "scannedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "document_reports" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "note" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_reports_resolvedAt_idx" ON "document_reports"("resolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "document_reports_documentId_reporterId_key" ON "document_reports"("documentId", "reporterId");

-- AddForeignKey
ALTER TABLE "document_reports" ADD CONSTRAINT "document_reports_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_reports" ADD CONSTRAINT "document_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
