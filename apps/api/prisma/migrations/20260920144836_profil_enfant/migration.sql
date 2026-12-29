-- CreateEnum
CREATE TYPE "DiagnosisStatus" AS ENUM ('DIAGNOSED', 'ASSESSMENT_IN_PROGRESS', 'SUSPECTED');

-- CreateEnum
CREATE TYPE "ChildNeed" AS ENUM ('COMMUNICATION', 'SENSORY_REGULATION', 'MOTOR_SKILLS', 'DAILY_AUTONOMY', 'SOCIAL_SKILLS', 'SCHOOLING');

-- CreateTable
CREATE TABLE "children" (
    "id" UUID NOT NULL,
    "parentId" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "birthDate" DATE NOT NULL,
    "diagnosisStatus" "DiagnosisStatus" NOT NULL,
    "needs" "ChildNeed"[],
    "approachesTried" "Approach"[],
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "children_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "children_parentId_idx" ON "children"("parentId");

-- AddForeignKey
ALTER TABLE "children" ADD CONSTRAINT "children_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
