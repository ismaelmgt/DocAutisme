-- CreateEnum
CREATE TYPE "ParentRelationship" AS ENUM ('MOTHER', 'FATHER', 'LEGAL_GUARDIAN', 'FAMILY_MEMBER', 'OTHER');

-- CreateTable
CREATE TABLE "parent_profiles" (
    "userId" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "birthDate" DATE NOT NULL,
    "relationship" "ParentRelationship" NOT NULL,
    "addressLine" TEXT NOT NULL,
    "postalCode" VARCHAR(5) NOT NULL,
    "city" TEXT NOT NULL,
    "department" VARCHAR(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parent_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "parent_profiles_department_idx" ON "parent_profiles"("department");

-- AddForeignKey
ALTER TABLE "parent_profiles" ADD CONSTRAINT "parent_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
