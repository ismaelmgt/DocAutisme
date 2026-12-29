#!/bin/bash
# Vérification des règles métier de bout en bout sur l'API réelle.
API="http://localhost:4800/api"
PWD_DEV='PapsDev2026!'
ok=0; ko=0
check() { # check <libellé> <attendu> <obtenu>
  if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
  else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi
}
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }

# Cette suite décrit ce que voit un parent qui n'a rien débloqué : on le remet
# donc dans cet état plutôt que d'hériter de celui d'une autre suite.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM contact_unlocks WHERE \"userId\" IN (
    SELECT id FROM users WHERE email = 'marie.dupont@example.fr');
" >/dev/null 2>&1

# La suite pose des favoris : on remet le parent témoin dans son état initial
# pour que le script soit rejouable à l'identique.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM favorites WHERE \"userId\" IN
    (SELECT id FROM users WHERE email = 'marie.dupont@example.fr');
" >/dev/null 2>&1

echo "── 1. Annuaire public (sans compte) ──────────────────────────────────────"
PUBLIC=$(curl -s "$API/specialists")
check "praticiens retournés" "6" "$(echo "$PUBLIC" | jq "d['total']")"
check "aucun téléphone dans la réponse publique" "0" "$(echo "$PUBLIC" | grep -o '"phone"' | wc -l | tr -d ' ')"
check "aucune adresse dans la réponse publique" "0" "$(echo "$PUBLIC" | grep -o '"addressLine"' | wc -l | tr -d ' ')"
check "1er résultat est Premium (tri par défaut annoncé)" "True" "$(echo "$PUBLIC" | jq "d['items'][0]['isPremium']")"

echo
echo "── 2. Filtres ────────────────────────────────────────────────────────────"
check "recherche « PECS » (approche)" "2" "$(curl -s "$API/specialists?q=PECS" | jq "d['total']")"
check "filtre spécialité ORTHOPHONISTE" "1" "$(curl -s "$API/specialists?specialization=ORTHOPHONISTE" | jq "d['total']")"
check "filtre « prend de nouveaux patients »" "5" "$(curl -s "$API/specialists?acceptingOnly=true" | jq "d['total']")"
check "filtre Premium uniquement" "4" "$(curl -s "$API/specialists?onlyPremium=true" | jq "d['total']")"
check "localisation « Lyon »" "1" "$(curl -s "$API/specialists?location=Lyon" | jq "d['total']")"
check "tri par prix : le moins cher d'abord" "5000" "$(curl -s "$API/specialists?sortBy=PRICE_ASC" | jq "d['items'][0]['hourlyRateCents']")"

echo
echo "── 3. Géolocalisation PostGIS ────────────────────────────────────────────"
GEO=$(curl -s "$API/specialists?lat=45.7578&lng=4.8320&radiusKm=300&sortBy=DISTANCE")
check "Lyon, rayon 300 km : 2 praticiens" "2" "$(echo "$GEO" | jq "d['total']")"
check "le plus proche est à moins de 5 km" "True" "$(echo "$GEO" | jq "d['items'][0]['distanceKm'] < 5")"
check "distance Lyon→Marseille plausible (270-290 km)" "True" "$(echo "$GEO" | jq "270 < d['items'][1]['distanceKm'] < 290")"
check "tri par distance croissante" "True" "$(echo "$GEO" | jq "d['items'][0]['distanceKm'] <= d['items'][1]['distanceKm']")"
PARIS=$(curl -s "$API/specialists?lat=48.8566&lng=2.3522&radiusKm=50&sortBy=DISTANCE")
check "Paris, rayon 50 km : 1 praticien" "1" "$(echo "$PARIS" | jq "d['total']")"
OVER=$(curl -s -o /tmp/over.json -w "%{http_code}" "$API/specialists?lat=45.7&lng=4.8&radiusKm=900")
check "rayon > 300 km refusé (validation)" "400" "$OVER"

echo
echo "── 4. Les coordonnées, gratuites et connectées ───────────────────────────"
# Deux fiches de référence, reprises de l'annuaire public.
ID1=$(echo "$PUBLIC" | jq "d['items'][0]['id']")
ID2=$(echo "$PUBLIC" | jq "d['items'][1]['id']")
LOGIN=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"marie.dupont@example.fr\",\"password\":\"$PWD_DEV\"}")
TOKEN=$(echo "$LOGIN" | jq "d['tokens']['accessToken']")
check "connexion" "Marie Dupont" "$(echo "$LOGIN" | jq "d['user']['displayName']")"
check "rien à acheter : aucun crédit dans le compte" "True" "$(echo "$LOGIN" | jq "'credits' not in d['user']")"

FICHE=$(curl -s "$API/specialists/$ID1" -H "Authorization: Bearer $TOKEN")
check "coordonnées fermées tant que rien n'est débloqué" "True" "$(echo "$FICHE" | jq "d['contact'] is None")"
check "et la fiche l'annonce" "True" "$(echo "$FICHE" | jq "d['contactLocked']")"
check "le reste de la fiche est servi malgré tout" "True" "$(echo "$FICHE" | jq "len(d['bio'])>20 and len(d['approaches'])>0 and len(d['reviews'])>=0")"
check "sans compte, la fiche reste consultable" "200" "$(curl -s -o /dev/null -w "%{http_code}" "$API/specialists/$ID1")"
check "une liste ne porte aucune coordonnée" "True" "$(curl -s "$API/specialists?perPage=20" | jq "all('contact' not in s for s in d['items'])")"

echo
echo "── 5. L'ancien paywall a bien disparu ────────────────────────────────────"
check "route de déblocage (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/specialists/$ID1/unlock" -H "Authorization: Bearer $TOKEN")"
check "état des droits (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/entitlements" -H "Authorization: Bearer $TOKEN")"

echo
echo "── 7. Modération : mot proscrit au dépôt d'annonce ───────────────────────"
PRO=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"elodie.martin@ortho-autisme.fr\",\"password\":\"$PWD_DEV\"}")
PTOKEN=$(echo "$PRO" | jq "d['tokens']['accessToken']")
BODY='{"displayName":"Test Praticien","title":"Orthophoniste spécialisée TSA enfant","specialization":"ORTHOPHONISTE","bio":"Je propose une methode revolutionnaire qui garantit une guérison totale de tous les enfants autistes en quelques semaines seulement, sans aucune exception possible.","experienceYears":5,"hourlyRateCents":6000,"consultationTypes":["CABINET"],"approaches":["ABA"],"addressLine":"1 rue de Test","city":"Paris","postalCode":"75011","phone":"01 43 28 90 13","contactEmail":"test@example.fr"}'
BAN=$(curl -s -o /tmp/ban.json -w "%{http_code}" -X POST "$API/specialists" \
  -H "Authorization: Bearer $PTOKEN" -H 'Content-Type: application/json' -d "$BODY")
check "annonce refusée (HTTP 422)" "422" "$BAN"
check "code d'erreur" "BANNED_WORD" "$(cat /tmp/ban.json | jq "d['code']")"
check "mot proscrit identifié" "True" "$(cat /tmp/ban.json | jq "'guérison totale' in d['message']")"

echo
echo "── 8. Cloisonnement des rôles ────────────────────────────────────────────"
FORB=$(curl -s -o /dev/null -w "%{http_code}" "$API/admin/moderation/queue" -H "Authorization: Bearer $TOKEN")
check "un parent ne voit pas la console admin (403)" "403" "$FORB"
ADM=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"admin@paps.fr\",\"password\":\"$PWD_DEV\"}")
ATOKEN=$(echo "$ADM" | jq "d['tokens']['accessToken']")
ADMOK=$(curl -s -o /dev/null -w "%{http_code}" "$API/admin/moderation/queue" -H "Authorization: Bearer $ATOKEN")
check "l'admin y accède (200)" "200" "$ADMOK"
NOAUTH=$(curl -s -o /dev/null -w "%{http_code}" "$API/me/agenda")
check "route protégée sans jeton (401)" "401" "$NOAUTH"

echo
echo "── 9. Favoris ────────────────────────────────────────────────────────────"
curl -s -o /dev/null -X PUT "$API/me/favorites/$ID1" -H "Authorization: Bearer $TOKEN"
check "favori ajouté" "1" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $TOKEN" | jq "len(d)")"
curl -s -o /dev/null -X PUT "$API/me/favorites/$ID1" -H "Authorization: Bearer $TOKEN"
check "ajout idempotent (pas de doublon)" "1" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $TOKEN" | jq "len(d)")"
check "isFavorite reflété dans l'annuaire" "True" "$(curl -s "$API/specialists/$ID1" -H "Authorization: Bearer $TOKEN" | jq "d['isFavorite']")"
curl -s -o /dev/null -X DELETE "$API/me/favorites/$ID1" -H "Authorization: Bearer $TOKEN"
check "favori retiré" "0" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $TOKEN" | jq "len(d)")"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
