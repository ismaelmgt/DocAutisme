#!/bin/bash
API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"
ok=0; ko=0

# Purge des comptes laissés par les exécutions précédentes.
# Cette suite crée un compte horodaté à chaque passage ; sans ce ménage,
# la base accumule des centaines de comptes fantômes qui faussent toute
# statistique. Au démarrage plutôt qu'à la fin : une exécution
# interrompue ne doit pas léguer ses résidus à la suivante.
docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM users WHERE email ~ '^parent\.test\.[0-9]+@'" >/dev/null 2>&1
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-52s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-52s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }

EMAIL="parent.test.$(date +%s)@example.fr"
# L'identité civile est exigée à l'inscription d'un parent.
PROFIL='{"firstName":"Claire","lastName":"Bernard","birthDate":"1989-03-21","relationship":"MOTHER","addressLine":"7 rue Oberkampf","postalCode":"75011","city":"Paris"}'

echo "── 1. Inscription d'un vrai parent (l'écran manquant) ────────────────────"
REG=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' -d "{
  \"email\":\"$EMAIL\",\"password\":\"MotDePasseSolide2026\",
  \"displayName\":\"Claire Bernard\",\"role\":\"PARENT\",\"acceptedTerms\":true,\"profile\":$PROFIL}")
TOKEN=$(echo "$REG" | jq "d['tokens']['accessToken']")
check "compte créé" "PARENT" "$(echo "$REG" | jq "d['user']['role']")"
check "email en minuscules" "True" "$(echo "$REG" | jq "d['user']['email'] == d['user']['email'].lower()")"

DUP=$(curl -s -o /tmp/dup.json -w "%{http_code}" -X POST "$API/auth/register" -H 'Content-Type: application/json' -d "{
  \"email\":\"$EMAIL\",\"password\":\"MotDePasseSolide2026\",
  \"displayName\":\"Doublon\",\"role\":\"PARENT\",\"acceptedTerms\":true,\"profile\":$PROFIL}")
check "email déjà pris refusé (409)" "409" "$DUP"
check "code exploitable" "EMAIL_ALREADY_USED" "$(cat /tmp/dup.json | jq "d['code']")"

WEAK=$(curl -s -o /tmp/weak.json -w "%{http_code}" -X POST "$API/auth/register" -H 'Content-Type: application/json' -d '{
  "email":"court@example.fr","password":"court","displayName":"Test","role":"PARENT","acceptedTerms":true,"profile":'"$PROFIL"'}')
check "mot de passe trop court refusé (400)" "400" "$WEAK"
NOCGU=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/register" -H 'Content-Type: application/json' -d '{
  "email":"sanscgu@example.fr","password":"MotDePasseSolide2026","displayName":"Test","role":"PARENT","acceptedTerms":false,"profile":'"$PROFIL"'}')
check "CGU non acceptées refusées (400)" "400" "$NOCGU"

echo
echo "── 2. Profil enfant ──────────────────────────────────────────────────────"
check "aucun enfant au départ" "0" "$(curl -s "$API/me/children" -H "Authorization: Bearer $TOKEN" | jq "len(d)")"

CHILD=$(curl -s -X POST "$API/me/children" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{
  "healthConsent":true,"firstName":"Lucas","birthDate":"2021-04-12","diagnosisStatus":"DIAGNOSED",
  "needs":["COMMUNICATION","SENSORY_REGULATION"],"approachesTried":["PECS"],
  "notes":"Utilise quelques signes, très peu de mots."}')
CID=$(echo "$CHILD" | jq "d['id']")
check "enfant créé" "Lucas" "$(echo "$CHILD" | jq "d['firstName']")"
check "âge calculé par le serveur" "True" "$(echo "$CHILD" | jq "d['ageLabel'].endswith('ans')")"
check "âge cohérent (né en avril 2021)" "5 ans" "$(echo "$CHILD" | jq "d['ageLabel']")"
check "besoins conservés" "2" "$(echo "$CHILD" | jq "len(d['needs'])")"
check "approche déjà suivie" "PECS" "$(echo "$CHILD" | jq "d['approachesTried'][0]")"

BAD=$(curl -s -o /tmp/bad.json -w "%{http_code}" -X POST "$API/me/children" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{
  "healthConsent":true,"firstName":"Futur","birthDate":"2030-01-01","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"]}')
check "naissance dans le futur refusée (400)" "400" "$BAD"
NONEED=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/me/children" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{
  "healthConsent":true,"firstName":"Sans","birthDate":"2021-04-12","diagnosisStatus":"DIAGNOSED","needs":[]}')
check "aucun besoin refusé (400)" "400" "$NONEED"
NOCONSENT=$(curl -s -o /tmp/bad.json -w "%{http_code}" -X POST "$API/me/children" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{
  "firstName":"Sans accord","birthDate":"2021-04-12","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"]}')
check "sans consentement santé, refusé (400)" "400" "$NOCONSENT"
check "le motif désigne l accord" "True" "$(cat /tmp/bad.json | jq "'accord' in str(d)")"
check "la preuve du consentement est datée" "1" "$($PG "SELECT count(*) FROM children WHERE id='$CID' AND \"healthConsentAt\" IS NOT NULL" | tr -d ' \r')"
check "et porte la version du texte" "2026-09-22" "$($PG "SELECT \"healthConsentVersion\" FROM children WHERE id='$CID'" | tr -d ' \r')"

UPD=$(curl -s -X PATCH "$API/me/children/$CID" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"diagnosisStatus":"ASSESSMENT_IN_PROGRESS"}')
check "mise à jour partielle" "ASSESSMENT_IN_PROGRESS" "$(echo "$UPD" | jq "d['diagnosisStatus']")"
check "les autres champs survivent" "Lucas" "$(echo "$UPD" | jq "d['firstName']")"

echo
echo "── 3. Cloisonnement : l'enfant d'un autre parent ─────────────────────────"
OTHER=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' -d '{
  "email":"marie.dupont@example.fr","password":"PapsDev2026!"}' | jq "d['tokens']['accessToken']")
# Marie a ses propres enfants au fil des suites : on vérifie l'absence de CET
# enfant, pas une liste vide, sinon le test dépend de l'ordre d'exécution.
check "un autre parent ne le voit pas" "0" "$(curl -s "$API/me/children" -H "Authorization: Bearer $OTHER" | jq "len([c for c in d if c['id']=='$CID'])")"
STEAL=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$API/me/children/$CID" -H "Authorization: Bearer $OTHER" -H 'Content-Type: application/json' -d '{"firstName":"Volé"}')
check "ne peut pas le modifier (404)" "404" "$STEAL"
NOAUTH=$(curl -s -o /dev/null -w "%{http_code}" "$API/me/children")
check "sans jeton (401)" "401" "$NOAUTH"

echo
echo "── 4. Suppression ────────────────────────────────────────────────────────"
DEL=$(curl -s -o /dev/null -w "%{http_code}" -X DELETE "$API/me/children/$CID" -H "Authorization: Bearer $TOKEN")
check "suppression (204)" "204" "$DEL"
check "disparu de la liste" "0" "$(curl -s "$API/me/children" -H "Authorization: Bearer $TOKEN" | jq "len(d)")"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
