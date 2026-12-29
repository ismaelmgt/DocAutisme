-- CreateTable
CREATE TABLE "health_professionals" (
    "identifier" TEXT NOT NULL,
    "nationalId" TEXT,
    "lastName" TEXT NOT NULL,
    "firstName" TEXT,
    "professionCode" TEXT NOT NULL,
    "professionLabel" TEXT NOT NULL,
    "siren" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_professionals_pkey" PRIMARY KEY ("identifier")
);

-- CreateIndex
CREATE INDEX "health_professionals_lastName_idx" ON "health_professionals"("lastName");

-- CreateIndex
CREATE INDEX "health_professionals_professionCode_idx" ON "health_professionals"("professionCode");
