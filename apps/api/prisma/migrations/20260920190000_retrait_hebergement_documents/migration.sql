-- AlterEnum
BEGIN;
CREATE TYPE "MessageKind_new" AS ENUM ('TEXT', 'APPOINTMENT_REQUEST', 'SLOT_PROPOSAL');
ALTER TABLE "public"."messages" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "messages" ALTER COLUMN "kind" TYPE "MessageKind_new" USING ("kind"::text::"MessageKind_new");
ALTER TYPE "MessageKind" RENAME TO "MessageKind_old";
ALTER TYPE "MessageKind_new" RENAME TO "MessageKind";
DROP TYPE "public"."MessageKind_old";
ALTER TABLE "messages" ALTER COLUMN "kind" SET DEFAULT 'TEXT';
COMMIT;

-- DropForeignKey
ALTER TABLE "document_accesses" DROP CONSTRAINT "document_accesses_documentId_fkey";

-- DropForeignKey
ALTER TABLE "document_accesses" DROP CONSTRAINT "document_accesses_userId_fkey";

-- DropForeignKey
ALTER TABLE "document_reports" DROP CONSTRAINT "document_reports_documentId_fkey";

-- DropForeignKey
ALTER TABLE "document_reports" DROP CONSTRAINT "document_reports_reporterId_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_childId_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_conversationId_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_uploaderId_fkey";

-- DropForeignKey
ALTER TABLE "messages" DROP CONSTRAINT "messages_documentId_fkey";

-- AlterTable
ALTER TABLE "messages" DROP COLUMN "documentId";

-- DropTable
DROP TABLE "document_accesses";

-- DropTable
DROP TABLE "document_reports";

-- DropTable
DROP TABLE "documents";

-- DropEnum
DROP TYPE "DocumentKind";

-- DropEnum
DROP TYPE "DocumentScanStatus";

-- DropEnum
DROP TYPE "ReportReason";

