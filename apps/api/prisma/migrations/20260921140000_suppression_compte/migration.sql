-- Délai de rétractation avant effacement réel.
ALTER TABLE "users" ADD COLUMN "purgeAfter" TIMESTAMP(3);

-- Droits payés mis de côté le temps qu'une personne revienne.
CREATE TABLE "entitlement_claims" (
  "id" UUID NOT NULL,
  "emailHash" BYTEA NOT NULL,
  "payload" JSONB NOT NULL,
  "claimableUntil" TIMESTAMP(3) NOT NULL,
  "claimedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "entitlement_claims_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "entitlement_claims_emailHash_key" ON "entitlement_claims"("emailHash");
CREATE INDEX "entitlement_claims_claimableUntil_idx" ON "entitlement_claims"("claimableUntil");
