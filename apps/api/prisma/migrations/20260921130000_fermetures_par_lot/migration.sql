-- AlterTable
ALTER TABLE "availability_exceptions" ADD COLUMN     "groupId" UUID;

-- CreateIndex
CREATE INDEX "availability_exceptions_groupId_idx" ON "availability_exceptions"("groupId");

