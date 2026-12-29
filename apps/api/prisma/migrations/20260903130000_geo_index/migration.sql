-- Index spatial pour la recherche « autour de moi ».
--
-- L'expression indexée doit être identique à celle de la requête
-- (SpecialistsService.geoCandidates), sinon Postgres ne s'en sert pas.
-- Prisma ne sait pas décrire un index d'expression : il vit donc ici, et n'a
-- pas d'équivalent dans schema.prisma.
CREATE INDEX IF NOT EXISTS "specialists_geo_gist_idx"
  ON "specialists"
  USING GIST ((ST_MakePoint("longitude", "latitude")::geography));
