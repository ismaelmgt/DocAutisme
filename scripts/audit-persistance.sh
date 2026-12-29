#!/bin/bash
# Audit de persistance : ce que l'API répond correspond-il à ce qui est en base,
# et le changement survit-il ?
#
# Chaque cas fait le tour complet — écrire, relire par l'API, vérifier en base,
# modifier, vérifier à nouveau, supprimer, vérifier la disparition. Une API qui
# renvoie 200 sans rien écrire passerait tous les tests de surface ; ici non.
set +B
API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"
ok=0; ko=0

docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM users WHERE email ~ '^audit\.[0-9]+@'" >/dev/null 2>&1

check() { if [ "$2" = "$3" ]; then printf "  ✅ %-56s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-56s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
body() { cat /tmp/audit.json | jq "$1"; }
call() {
  if [ -n "$4" ]; then
    curl -s -o /tmp/audit.json -w "%{http_code}" -X "$1" "$3" \
      -H "Authorization: Bearer $2" -H 'Content-Type: application/json' -d "$4"
  else
    curl -s -o /tmp/audit.json -w "%{http_code}" -X "$1" "$3" \
      -H "Authorization: Bearer $2"
  fi
}

STAMP=$(date +%s)
MAIL="audit.$STAMP@example.fr"
MDP="MotDePasseSolide2026"
PROFIL='{"firstName":"Nora","lastName":"Benhamou","birthDate":"1987-02-14","relationship":"MOTHER","addressLine":"3 rue Neuve","postalCode":"69001","city":"Lyon"}'

call POST "" "$API/auth/register" "{\"email\":\"$MAIL\",\"password\":\"$MDP\",\"displayName\":\"Nora Benhamou\",\"acceptedTerms\":true,\"profile\":$PROFIL}" >/dev/null
T=$(body "d['tokens']['accessToken']")
UID_=$($PG "SELECT id FROM users WHERE email='$MAIL'" | tr -d ' \r')

echo "── Compte : ce que l'API dit, ce que la base contient ────────────────────"
check "le compte existe en base" "1" "$($PG "SELECT count(*) FROM users WHERE id='$UID_'" | tr -d ' \r')"
check "le mot de passe n'est pas en clair" "0" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND \"passwordHash\" LIKE '%$MDP%'" | tr -d ' \r')"
check "la version acceptée est consignée" "2026-09-22" "$($PG "SELECT \"acceptedTermsVersion\" FROM users WHERE id='$UID_'" | tr -d ' \r')"
call PATCH "$T" "$API/auth/me" '{"displayName":"Nora B."}' >/dev/null
check "le nom modifié est en base" "Nora B." "$($PG "SELECT \"displayName\" FROM users WHERE id='$UID_'" | tr -d '\r')"
check "et l'API le relit pareil" "Nora B." "$(call GET "$T" "$API/auth/me" >/dev/null; body "d['displayName']")"

echo
echo "── Identité civile : écriture, relecture, modification ───────────────────"
check "le profil est né avec le compte" "1" "$($PG "SELECT count(*) FROM parent_profiles WHERE \"userId\"='$UID_'" | tr -d ' \r')"
P2='{"firstName":"Nora","lastName":"Benhamou","birthDate":"1987-02-14","relationship":"LEGAL_GUARDIAN","addressLine":"8 quai Perrache","postalCode":"69002","city":"Lyon"}'
check "modification acceptée (200)" "200" "$(call PUT "$T" "$API/me/profile" "$P2")"
check "l'adresse a changé en base" "8 quai Perrache" "$($PG "SELECT \"addressLine\" FROM parent_profiles WHERE \"userId\"='$UID_'" | tr -d '\r')"
check "le lien de parenté aussi" "LEGAL_GUARDIAN" "$($PG "SELECT relationship FROM parent_profiles WHERE \"userId\"='$UID_'" | tr -d ' \r')"
check "le département est recalculé" "69" "$($PG "SELECT department FROM parent_profiles WHERE \"userId\"='$UID_'" | tr -d ' \r')"

echo
echo "── Fiche enfant : le tour complet ────────────────────────────────────────"
call POST "$T" "$API/me/children" '{"healthConsent":true,"firstName":"Ilan","birthDate":"2019-07-03","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"],"approachesTried":["PECS"],"notes":"Quelques signes."}' >/dev/null
CID=$(body "d['id']")
check "créée en base" "Ilan" "$($PG "SELECT \"firstName\" FROM children WHERE id='$CID'" | tr -d '\r')"
check "les besoins sont un tableau persistant" "1" "$($PG "SELECT array_length(needs,1) FROM children WHERE id='$CID'" | tr -d ' \r')"
check "les approches aussi" "PECS" "$($PG "SELECT \"approachesTried\"[1] FROM children WHERE id='$CID'" | tr -d ' \r')"
check "le consentement santé est daté" "1" "$($PG "SELECT count(*) FROM children WHERE id='$CID' AND \"healthConsentAt\" IS NOT NULL" | tr -d ' \r')"
call PATCH "$T" "$API/me/children/$CID" '{"notes":"Progrès nets.","needs":["COMMUNICATION","SCHOOLING"]}' >/dev/null
check "la note modifiée est en base" "Progrès nets." "$($PG "SELECT notes FROM children WHERE id='$CID'" | tr -d '\r')"
check "le tableau modifié compte 2" "2" "$($PG "SELECT array_length(needs,1) FROM children WHERE id='$CID'" | tr -d ' \r')"
check "la modification n'efface pas le reste" "Ilan" "$($PG "SELECT \"firstName\" FROM children WHERE id='$CID'" | tr -d '\r')"
check "suppression (204)" "204" "$(call DELETE "$T" "$API/me/children/$CID")"
# La ligne survit pour l'historique du praticien, mais vidée de son contenu
# sensible : supprimer la fiche retire le consentement de l'article 9.
check "la fiche est marquée supprimée" "1" "$($PG "SELECT count(*) FROM children WHERE id='$CID' AND \"deletedAt\" IS NOT NULL" | tr -d ' \r')"
check "les notes sont effacées" "0" "$($PG "SELECT count(*) FROM children WHERE id='$CID' AND notes IS NOT NULL" | tr -d ' \r')"
check "les besoins sont effacés" "0" "$($PG "SELECT coalesce(array_length(needs,1),0) FROM children WHERE id='$CID'" | tr -d ' \r')"
check "les approches aussi" "0" "$($PG "SELECT coalesce(array_length(\"approachesTried\",1),0) FROM children WHERE id='$CID'" | tr -d ' \r')"
check "le prénom reste pour l'historique" "Ilan" "$($PG "SELECT \"firstName\" FROM children WHERE id='$CID'" | tr -d '\r')"
check "et l'API ne la liste plus" "0" "$(call GET "$T" "$API/me/children" >/dev/null; body "len([c for c in d if c['id']=='$CID'])")"

echo
echo "── Favoris : un droit qui doit survivre au rechargement ──────────────────"
SPEC=$($PG "SELECT id FROM specialists WHERE status='ACTIVE' LIMIT 1" | tr -d ' \r')
check "mise en favori (204)" "204" "$(call PUT "$T" "$API/me/favorites/$SPEC")"
check "présent en base" "1" "$($PG "SELECT count(*) FROM favorites WHERE \"userId\"='$UID_' AND \"specialistId\"='$SPEC'" | tr -d ' \r')"
check "l'annuaire le reflète" "True" "$(curl -s "$API/specialists/$SPEC" -H "Authorization: Bearer $T" | jq "d['isFavorite']")"
check "deux fois ne duplique pas" "1" "$(call PUT "$T" "$API/me/favorites/$SPEC" >/dev/null; $PG "SELECT count(*) FROM favorites WHERE \"userId\"='$UID_' AND \"specialistId\"='$SPEC'" | tr -d ' \r')"
call DELETE "$T" "$API/me/favorites/$SPEC" >/dev/null
check "retiré de la base" "0" "$($PG "SELECT count(*) FROM favorites WHERE \"userId\"='$UID_' AND \"specialistId\"='$SPEC'" | tr -d ' \r')"

echo
echo "── Intégrité référentielle : aucun orphelin ──────────────────────────────"
check "profils sans compte" "0" "$($PG "SELECT count(*) FROM parent_profiles p LEFT JOIN users u ON u.id=p.\"userId\" WHERE u.id IS NULL" | tr -d ' \r')"
check "enfants sans parent" "0" "$($PG "SELECT count(*) FROM children c LEFT JOIN users u ON u.id=c.\"parentId\" WHERE u.id IS NULL" | tr -d ' \r')"
check "rendez-vous sans praticien" "0" "$($PG "SELECT count(*) FROM appointments a LEFT JOIN specialists s ON s.id=a.\"specialistId\" WHERE s.id IS NULL" | tr -d ' \r')"
check "messages sans conversation" "0" "$($PG "SELECT count(*) FROM messages m LEFT JOIN conversations c ON c.id=m.\"conversationId\" WHERE c.id IS NULL" | tr -d ' \r')"
check "plages sans praticien" "0" "$($PG "SELECT count(*) FROM availability_rules r LEFT JOIN specialists s ON s.id=r.\"specialistId\" WHERE s.id IS NULL" | tr -d ' \r')"
check "fiches sans propriétaire" "0" "$($PG "SELECT count(*) FROM specialists s LEFT JOIN users u ON u.id=s.\"ownerId\" WHERE u.id IS NULL" | tr -d ' \r')"
check "avis sans auteur" "0" "$($PG "SELECT count(*) FROM reviews r LEFT JOIN users u ON u.id=r.\"authorId\" WHERE u.id IS NULL" | tr -d ' \r')"

echo
echo "── Cohérence des agrégats ────────────────────────────────────────────────"
check "reviewCount correspond au nombre d'avis" "0" "$($PG "SELECT count(*) FROM specialists s WHERE s.\"reviewCount\" <> (SELECT count(*) FROM reviews r WHERE r.\"specialistId\"=s.id)" | tr -d ' \r')"
check "ratingAvg nul quand aucun avis" "0" "$($PG "SELECT count(*) FROM specialists s WHERE s.\"reviewCount\"=0 AND s.\"ratingAvg\" <> 0" | tr -d ' \r')"
check "aucun créneau sans durée" "0" "$($PG "SELECT count(*) FROM availability_rules WHERE \"slotMinutes\" IS NULL OR \"slotMinutes\" <= 0" | tr -d ' \r')"

echo
echo "── Après suppression du compte : ce qui doit partir, ce qui doit rester ──"
call POST "$T" "$API/me/children" '{"healthConsent":true,"firstName":"Temoin","birthDate":"2020-01-15","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"]}' >/dev/null
call DELETE "$T" "$API/auth/account" "{\"confirmEmail\":\"$MAIL\",\"password\":\"$MDP\"}" >/dev/null
$PG "UPDATE users SET \"purgeAfter\" = now() - interval '1 day' WHERE id='$UID_'" >/dev/null
ADMIN=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' -d '{"email":"admin@paps.fr","password":"PapsDev2026!"}' | jq "d['tokens']['accessToken']")
call POST "$ADMIN" "$API/auth/account/purge-due" "{}" >/dev/null
check "les enfants sont détruits" "0" "$($PG "SELECT count(*) FROM children WHERE \"parentId\"='$UID_'" | tr -d ' \r')"
check "l'identité civile est détruite" "0" "$($PG "SELECT count(*) FROM parent_profiles WHERE \"userId\"='$UID_'" | tr -d ' \r')"
check "la coquille de compte demeure" "1" "$($PG "SELECT count(*) FROM users WHERE id='$UID_'" | tr -d ' \r')"
check "sans aucune donnée nominative" "0" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND (phone IS NOT NULL OR \"passwordHash\" IS NOT NULL)" | tr -d ' \r')"
$PG "DELETE FROM users WHERE id='$UID_'" >/dev/null

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
