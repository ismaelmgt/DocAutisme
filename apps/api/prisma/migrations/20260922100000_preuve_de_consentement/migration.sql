-- Version du document acceptée : une date seule ne permet pas de démontrer à
-- quoi la personne a consenti dès lors que le texte évolue (RGPD art. 7.1).
ALTER TABLE "users" ADD COLUMN "acceptedTermsVersion" TEXT;

-- Consentement explicite au traitement des données de santé de l'enfant
-- (RGPD art. 9.2.a), recueilli là où la donnée sensible arrive réellement.
ALTER TABLE "children" ADD COLUMN "healthConsentAt" TIMESTAMP(3);
ALTER TABLE "children" ADD COLUMN "healthConsentVersion" TEXT;
