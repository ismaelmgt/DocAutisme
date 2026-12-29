#!/usr/bin/env bash
# Importe le référentiel national des professionnels de santé (ANS, libre accès).
#
#   ./scripts/import-annuaire-sante.sh
#
# L'extraction pèse ~780 Mo. On la lit en flux, on ne garde que les colonnes
# utiles et les professions présentes dans l'annuaire PAP's, puis on charge en
# base par COPY. À relancer périodiquement : l'ANS republie chaque jour.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf "\n\033[1;36m▸ %s\033[0m\n" "$*"; }

step "Localisation de l'extraction publiée"
URL=$(curl -s -m 30 "https://www.data.gouv.fr/api/1/datasets/?q=Annuaire%20Sante%20Extractions%20libre%20acces&page_size=4" \
  | python3 -c "
import json,sys
d=json.load(sys.stdin)
for ds in d.get('data',[]):
    for r in (ds.get('resources') or []):
        if 'personne-activite' in (r.get('title') or ''):
            print(r.get('url')); raise SystemExit
")
[ -n "$URL" ] || { echo "Extraction introuvable sur data.gouv.fr"; exit 1; }
echo "  $URL"

step "Téléchargement et filtrage en flux"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

# Le script de filtrage part dans un fichier : un heredoc et un tube ne peuvent
# pas alimenter la même entrée standard — le heredoc gagne, et le tube est perdu.
cat > "$TMP/filtre.py" <<'PYEOF'
import csv, sys, io

out_path = sys.argv[1]
# Professions couvertes par l'annuaire PAP's et présentes au RPPS.
# L'éducateur spécialisé relève du travail social : il n'y figure pas.
WANTED = (
    'orthophoniste', 'psychomotricien', 'ergotherapeute',
    'psychologue', 'medecin', 'infirmier',
)

def norm(value):
    return (value or '').strip().lower().replace('é', 'e').replace('è', 'e').replace('ê', 'e')

csv.field_size_limit(10_000_000)
reader = csv.reader(
    io.TextIOWrapper(sys.stdin.buffer, encoding='utf-8', errors='replace'),
    delimiter='|',
)
next(reader, None)
seen, kept, total = set(), 0, 0

with open(out_path, 'w', newline='', encoding='utf-8') as fh:
    writer = csv.writer(fh, delimiter='\t')
    for row in reader:
        total += 1
        if len(row) < 12:
            continue
        identifier = row[1].strip()
        if not identifier or identifier in seen:
            continue
        label = row[10].strip()
        if not any(word in norm(label) for word in WANTED):
            continue
        seen.add(identifier)
        writer.writerow([
            identifier, row[2].strip(), row[7].strip(), row[8].strip(),
            row[9].strip(), label, row[20].strip() if len(row) > 20 else '',
        ])
        kept += 1
        if kept % 100000 == 0:
            print(f"    {kept} retenus sur {total} lus", file=sys.stderr)

print(f"  {kept} professionnels retenus sur {total} lignes lues", file=sys.stderr)
PYEOF

curl -sL --max-time 1800 "$URL" | python3 "$TMP/filtre.py" "$TMP/ps.csv"

step "Chargement en base"
# `\copy` est une méta-commande de psql : elle n'existe pas via `-c`. On passe
# donc le fichier sur l'entrée standard, ce qui évite aussi d'avoir à le
# recopier dans le conteneur et à gérer les droits de lecture serveur.
docker exec -i paps-postgres psql -U paps -d paps -q -c "
  DROP TABLE IF EXISTS ps_staging;
  CREATE TABLE ps_staging (identifier text, national text, last text, first text, code text, label text, siren text);
"
docker exec -i paps-postgres psql -U paps -d paps -q \
  -c "COPY ps_staging FROM STDIN WITH (FORMAT csv, DELIMITER E'\t')" < "$TMP/ps.csv"

docker exec -i paps-postgres psql -U paps -d paps -q -c "
  INSERT INTO health_professionals
    (identifier, \"nationalId\", \"lastName\", \"firstName\", \"professionCode\", \"professionLabel\", siren, \"importedAt\")
  SELECT identifier, nullif(national,''), last, nullif(first,''), code, label, nullif(siren,''), now()
  FROM ps_staging
  ON CONFLICT (identifier) DO UPDATE SET
    \"lastName\" = EXCLUDED.\"lastName\", \"firstName\" = EXCLUDED.\"firstName\",
    \"professionLabel\" = EXCLUDED.\"professionLabel\", \"importedAt\" = now();
  DROP TABLE ps_staging;
"

step "Terminé"
docker exec paps-postgres psql -U paps -d paps -t -c "
  SELECT '  ' || rpad(\"professionLabel\", 34) || lpad(count(*)::text, 8)
  FROM health_professionals GROUP BY \"professionLabel\" ORDER BY count(*) DESC LIMIT 12;"
docker exec paps-postgres psql -U paps -d paps -t -c "SELECT '  TOTAL : ' || count(*) FROM health_professionals;"
