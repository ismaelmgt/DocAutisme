#!/bin/bash
# Vérification des praticiens : contrôles automatiques, statut provisoire,
# décision humaine, et repasse périodique de l'annuaire.
API="http://localhost:4800/api"
PWD_DEV='PapsDev2026!'
ok=0; ko=0
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-56s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-56s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"$PWD_DEV\"}" | jq "d['tokens']['accessToken']"; }

docker exec paps-postgres psql -U paps -d paps -q -c "DELETE FROM professional_verifications;" >/dev/null 2>&1

# Un praticien réellement inscrit au répertoire national.
REAL=$(docker exec paps-postgres psql -U paps -d paps -t -A -F'|' -c "
SELECT identifier, \"firstName\", \"lastName\" FROM health_professionals
WHERE \"professionLabel\"='Orthophoniste' AND \"firstName\" IS NOT NULL LIMIT 1;" 2>/dev/null | tr -d '\r')
RPPS=$(echo "$REAL" | cut -d'|' -f1)
RNAME="$(echo "$REAL" | cut -d'|' -f2) $(echo "$REAL" | cut -d'|' -f3)"

PRO=$(login "elodie.martin@ortho-autisme.fr")
ADMIN=$(login "admin@paps.fr")

echo "── 1. Contrôles de forme ─────────────────────────────────────────────────"
BAD=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" \
  -H 'Content-Type: application/json' \
  -d '{"legalForm":"INDEPENDENT_PRACTITIONER","specialization":"ORTHOPHONISTE","declaredName":"Test","contactEmail":"t@x.fr","phone":"0143289012","rppsNumber":"10000000000"}')
check "RPPS à clé de Luhn invalide refusé (400)" "400" "$BAD"
NOID=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" \
  -H 'Content-Type: application/json' \
  -d '{"legalForm":"COMPANY","specialization":"ORTHOPHONISTE","declaredName":"Cabinet Test","contactEmail":"t@x.fr","phone":"0143289012"}')
check "structure sans SIREN refusée (400)" "400" "$NOID"
SIREN_KO=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" \
  -H 'Content-Type: application/json' \
  -d '{"legalForm":"COMPANY","specialization":"ORTHOPHONISTE","declaredName":"Cabinet Test","contactEmail":"t@x.fr","phone":"0143289012","siren":"123456789"}')
check "SIREN à clé invalide refusé (400)" "400" "$SIREN_KO"

echo
echo "── 2. Praticien réellement inscrit au répertoire ─────────────────────────"
OK=$(curl -s -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' \
  -d "{\"legalForm\":\"INDEPENDENT_PRACTITIONER\",\"specialization\":\"ORTHOPHONISTE\",\"declaredName\":\"$RNAME\",\"contactEmail\":\"elodie.martin@ortho-autisme.fr\",\"phone\":\"01 43 28 90 12\",\"rppsNumber\":\"$RPPS\"}")
check "validé provisoirement par l'automate" "PROVISIONAL" "$(echo "$OK" | jq "d['status']")"
check "trouvé au répertoire national" "PASS" "$(echo "$OK" | jq "[c for c in d['checks'] if c['code']=='HEALTH_REGISTER'][0]['outcome']")"
check "profession confirmée par le registre" "True" "$(echo "$OK" | jq "'Orthophoniste' in [c for c in d['checks'] if c['code']=='HEALTH_REGISTER'][0]['detail']")"
check "noms concordants" "PASS" "$(echo "$OK" | jq "[c for c in d['checks'] if c['code']=='HEALTH_NAME'][0]['outcome']")"
check "peut construire sa fiche" "True" "$(echo "$OK" | jq "d['canEditProfile']")"
check "mais pas encore publiable" "False" "$(echo "$OK" | jq "d['canBePublished']")"

echo
echo "── 3. Numéro inexistant et usurpation de nom ─────────────────────────────"
FAKE=$(curl -s -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' \
  -d '{"legalForm":"INDEPENDENT_PRACTITIONER","specialization":"ORTHOPHONISTE","declaredName":"Jean Imposteur","contactEmail":"x@y.fr","phone":"0143289012","rppsNumber":"10999999997"}')
check "numéro absent du répertoire : refusé" "REJECTED" "$(echo "$FAKE" | jq "d['status']")"
check "motif explicite" "True" "$(echo "$FAKE" | jq "'ne figure pas au répertoire national' in d['rejectionReason']")"
USURP=$(curl -s -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' \
  -d "{\"legalForm\":\"INDEPENDENT_PRACTITIONER\",\"specialization\":\"ORTHOPHONISTE\",\"declaredName\":\"Kevin Dupont\",\"contactEmail\":\"x@y.fr\",\"phone\":\"0143289012\",\"rppsNumber\":\"$RPPS\"}")
check "numéro réel mais nom qui ne colle pas : refusé" "REJECTED" "$(echo "$USURP" | jq "d['status']")"
check "l'inscrit réel est rappelé dans le motif" "True" "$(echo "$USURP" | jq "'$(echo $RNAME | cut -d' ' -f1)' in d['rejectionReason']")"

echo
echo "── 4. Structure immatriculée, contrôlée en direct ────────────────────────"
COMP=$(curl -s -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' \
  -d '{"legalForm":"COMPANY","specialization":"ORTHOPHONISTE","declaredName":"ELECTRICITE DE FRANCE","contactEmail":"x@y.fr","phone":"0143289012","siren":"552081317"}')
check "immatriculation retrouvée au registre" "PASS" "$(echo "$COMP" | jq "[c for c in d['checks'] if c['code']=='REGISTRY_NAME'][0]['outcome']")"
check "état administratif actif" "PASS" "$(echo "$COMP" | jq "[c for c in d['checks'] if c['code']=='REGISTRY_STATE'][0]['outcome']")"
check "secteur hors santé signalé" "WARN" "$(echo "$COMP" | jq "[c for c in d['checks'] if c['code']=='ACTIVITY_CODE'][0]['outcome']")"
check "une alerte ne vaut pas refus" "PROVISIONAL" "$(echo "$COMP" | jq "d['status']")"
MISMATCH=$(curl -s -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' \
  -d '{"legalForm":"COMPANY","specialization":"ORTHOPHONISTE","declaredName":"Cabinet Sans Rapport","contactEmail":"x@y.fr","phone":"0143289012","siren":"552081317"}')
check "dénomination discordante : refusé" "REJECTED" "$(echo "$MISMATCH" | jq "d['status']")"

echo
echo "── 5. La décision reste humaine ──────────────────────────────────────────"
curl -s -o /dev/null -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' \
  -d "{\"legalForm\":\"INDEPENDENT_PRACTITIONER\",\"specialization\":\"ORTHOPHONISTE\",\"declaredName\":\"$RNAME\",\"contactEmail\":\"elodie.martin@ortho-autisme.fr\",\"phone\":\"01 43 28 90 12\",\"rppsNumber\":\"$RPPS\"}"
PROID=$(docker exec paps-postgres psql -U paps -d paps -t -A -c "SELECT id FROM users WHERE email='elodie.martin@ortho-autisme.fr'" 2>/dev/null | tr -d ' \r')
check "le dossier apparaît dans la file du modérateur" "True" "$(curl -s "$API/admin/verifications" -H "Authorization: Bearer $ADMIN" | jq "len(d) >= 1")"
check "un praticien ne voit pas cette file (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/admin/verifications" -H "Authorization: Bearer $PRO")"
check "un praticien ne se valide pas lui-même (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/admin/verifications/$PROID/decide" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' -d '{"approve":true}')"
APPR=$(curl -s -X POST "$API/admin/verifications/$PROID/decide" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"approve":true}')
check "le modérateur valide" "APPROVED" "$(echo "$APPR" | jq "d['status']")"
check "la fiche devient publiable" "True" "$(echo "$APPR" | jq "d['canBePublished']")"

echo
echo "── 6. Repasse périodique de l'annuaire ───────────────────────────────────"
REV=$(curl -s -X POST "$API/admin/verifications/revalidate" -H "Authorization: Bearer $ADMIN")
check "le praticien valide passe la repasse" "1" "$(echo "$REV" | jq "d['stillValid']")"
check "aucun retrait injustifié" "0" "$(echo "$REV" | jq "len(d['revoked'])")"
# On simule une radiation : le numéro disparaît du répertoire.
docker exec paps-postgres psql -U paps -d paps -q -c "DELETE FROM health_professionals WHERE identifier='$RPPS';" >/dev/null 2>&1
REV2=$(curl -s -X POST "$API/admin/verifications/revalidate" -H "Authorization: Bearer $ADMIN")
check "radiation détectée à la repasse" "1" "$(echo "$REV2" | jq "len(d['revoked'])")"
check "motif du retrait" "True" "$(echo "$REV2" | jq "'ne figure plus au répertoire' in d['revoked'][0]['reason']")"
check "les fiches sortent de l'annuaire" "0" "$(curl -s "$API/specialists?specialization=ORTHOPHONISTE" | jq "d['total']")"
check "mais le compte reste, régularisable" "REJECTED" "$(curl -s "$API/me/verification" -H "Authorization: Bearer $PRO" | jq "d['status']")"

echo
echo "── 7. Profession hors répertoire : examen sur pièces ─────────────────────"
docker exec paps-postgres psql -U paps -d paps -q -c "DELETE FROM professional_verifications;" >/dev/null 2>&1
EDU=$(curl -s -X POST "$API/me/verification" -H "Authorization: Bearer $PRO" -H 'Content-Type: application/json' \
  -d '{"legalForm":"INDEPENDENT_PRACTITIONER","specialization":"EDUCATEUR_SPECIALISE","declaredName":"Sarah Benali","contactEmail":"s@x.fr","phone":"0612345678"}')
check "aucun numéro RPPS exigé" "SKIPPED" "$(echo "$EDU" | jq "[c for c in d['checks'] if c['code']=='HEALTH_REGISTER'][0]['outcome']")"
check "sans pièce, le dossier est refusé" "REJECTED" "$(echo "$EDU" | jq "d['status']")"
check "le motif réclame le diplôme" "True" "$(echo "$EDU" | jq "'diplôme' in d['rejectionReason']")"

TMPD=$(mktemp -d)
python3 - "$TMPD" <<'PYEOF'
import sys
from reportlab.pdfgen import canvas
c = canvas.Canvas(f"{sys.argv[1]}/dees.pdf")
c.drawString(70, 780, "Diplome d Etat d Educateur Specialise")
c.drawString(70, 750, "Delivre a Sarah Benali, session 2014.")
c.save()
PYEOF
DSIZE=$(wc -c < "$TMPD/dees.pdf" | tr -d ' ')
CT=$(curl -s -X POST "$API/me/verification/credentials/upload-url" -H "Authorization: Bearer $PRO" \
  -H 'Content-Type: application/json' -d "{\"filename\":\"dees.pdf\",\"contentType\":\"application/pdf\",\"sizeBytes\":$DSIZE}")
CKEY=$(echo "$CT" | jq "d['storageKey']")
curl -s -o /dev/null -X PUT "$(echo "$CT" | jq "d['uploadUrl']")" -H 'Content-Type: application/pdf' --data-binary "@$TMPD/dees.pdf"
AFTER=$(curl -s -X POST "$API/me/verification/credentials" -H "Authorization: Bearer $PRO" \
  -H 'Content-Type: application/json' \
  -d "{\"storageKey\":\"$CKEY\",\"filename\":\"dees.pdf\",\"contentType\":\"application/pdf\",\"sizeBytes\":$DSIZE,\"kind\":\"DIPLOMA\"}")
check "la pièce déposée débloque le dossier" "PROVISIONAL" "$(echo "$AFTER" | jq "d['status']")"
check "il peut construire sa fiche" "True" "$(echo "$AFTER" | jq "d['canEditProfile']")"
check "mais rien n'est publié sans modérateur" "False" "$(echo "$AFTER" | jq "d['canBePublished']")"
CID=$(docker exec paps-postgres psql -U paps -d paps -t -A -c "SELECT id FROM verification_documents ORDER BY \"createdAt\" DESC LIMIT 1" 2>/dev/null | tr -d ' \r')
check "le modérateur ouvre la pièce" "200" "$(curl -s -o "$TMPD/recu.pdf" -w "%{http_code}" "$API/admin/verifications/credentials/$CID/content" -H "Authorization: Bearer $ADMIN")"
check "contenu intact après déchiffrement" "True" "$(python3 -c "
import hashlib
h=lambda p: hashlib.sha256(open(p,'rb').read()).hexdigest()
print(h('$TMPD/dees.pdf')==h('$TMPD/recu.pdf'))")"
check "un praticien ne lit pas les pièces d'autrui (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/admin/verifications/credentials/$CID/content" -H "Authorization: Bearer $PRO")"
rm -rf "$TMPD"

# Le scénario de refus suspend la fiche d'Élodie Martin, qui appartient au jeu
# de données commun : sans cette remise en état, les autres suites comptent un
# praticien de moins et échouent pour une raison qui ne les concerne pas.
docker exec paps-postgres psql -U paps -d paps -c \
  "UPDATE specialists SET status='ACTIVE' WHERE \"ownerId\" = (SELECT id FROM users WHERE email='elodie.martin@ortho-autisme.fr')" >/dev/null 2>&1
docker exec paps-postgres psql -U paps -d paps -c \
  "DELETE FROM professional_verifications WHERE \"userId\" = (SELECT id FROM users WHERE email='elodie.martin@ortho-autisme.fr')" >/dev/null 2>&1

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
