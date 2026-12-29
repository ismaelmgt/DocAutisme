-- Un praticien peut n'avoir qu'un fixe, qu'un portable, ou les deux.
ALTER TABLE "specialists" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "specialists" ADD COLUMN "mobile" TEXT;

-- Les numéros déjà saisis commençant par 06 ou 07 sont des portables : on les
-- déplace dans la bonne colonne plutôt que de les laisser passer pour des fixes.
UPDATE "specialists"
   SET "mobile" = "phone", "phone" = NULL
 WHERE "phone" ~ '^(?:\+33\s*|0)\s*[67]';
